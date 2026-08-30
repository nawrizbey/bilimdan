/**
 * The school administration panel's API (docs/admin-panel-spec.md §3).
 *
 * A school signs in with a single `administrator` account and from there
 * registers its own teachers, groups and students. Public self-signup is gone,
 * so this router is the ONLY way a student account comes into existence.
 */
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { getClassRoster } from '../lib/rosterQuery';
import { uzDateKey } from '../lib/quests';
import { hashPassword } from '../lib/auth';
import { requireRole } from '../lib/requireRole';
import { rateLimit } from '../middleware/rateLimit';
import { isGrade, parseGroupIdentity } from '../lib/groupIdentity';
import { normalizeFullName, parseBulkNames } from '../lib/studentNames';
import { allocateStudentUsernames, generateStudentPassword, schoolSlug } from '../lib/studentCredentials';
import { deleteUserAccount } from '../lib/deleteAccount';

export const schoolRouter = Router();

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const SPARKLINE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
// Stricter than the 6 self-signup used to accept — these accounts are
// long-lived and handed out by someone other than the person who'll type the
// password daily, so a slightly higher floor is worth the extra two characters.
const ADMIN_CREATED_PASSWORD_MIN = 8;
// A school with a real roster to enter needs more than a login-sized limit,
// but this is still a bound against a leaked admin token minting unlimited
// accounts — see TASK.md's audit note.
const REGISTRATION_RATE_LIMIT = rateLimit(30, 60_000);
// Two administrators enrolling students at the same instant can allocate the
// same username sequence; the @unique constraint stops the duplicate and a
// re-read of the taken set resolves it. A persistent conflict surfaces rather
// than retrying forever.
const USERNAME_ALLOCATION_MAX_ATTEMPTS = 3;
const STUDENTS_DEFAULT_LIMIT = 50;
const STUDENTS_MAX_LIMIT = 200;

schoolRouter.use(requireAuth);

/** Every query below is scoped to the requesting administrator's own school
 * — `schoolId` never comes from the client, only from the authenticated
 * user's own row, so an administrator can't see or write another school's
 * data by crafting a class/school/user id directly. */
function requireAdministrator(userId: number) {
  return requireRole(userId, 'administrator', 'Bul bólim tek administratorlar ushın', 'ADMINISTRATOR_ONLY');
}

const GROUP_SELECT = { id: true, grade: true, letter: true, groupNumber: true } as const;

async function loadSchoolGroup(schoolId: number, groupId: number) {
  const group = await prisma.class.findUnique({ where: { id: groupId } });
  if (!group) throw notFound('Guruh tabılmadı', 'GROUP_NOT_FOUND');
  if (group.schoolId !== schoolId) throw forbidden('Bul guruh sizdiń mektebińizge tiyisli emes', 'GROUP_NOT_IN_SCHOOL');
  return group;
}

/** Loads a user of the given role, refusing anything outside the caller's
 * school — the same scoping rule as `loadSchoolGroup`, applied to the
 * `:id` in every teacher/student route. */
async function loadSchoolUser(schoolId: number, userId: number, role: 'teacher' | 'student') {
  const notFoundError = role === 'teacher' ? notFound('Oqıtıwshı tabılmadı', 'TEACHER_NOT_FOUND') : notFound('Oqıwshı tabılmadı', 'STUDENT_NOT_FOUND');
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.role !== role) throw notFoundError;
  if (user.schoolId !== schoolId) throw forbidden('Bul paydalanıwshı sizdiń mektebińizge tiyisli emes', 'USER_NOT_IN_SCHOOL');
  return user;
}

function parseId(value: unknown, code: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Identifikator qáte', code);
  return id;
}

function parseAdminPassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < ADMIN_CREATED_PASSWORD_MIN) {
    throw badRequest(`Parol kamida ${ADMIN_CREATED_PASSWORD_MIN} belgi bolsın`, 'INVALID_PASSWORD');
  }
  return value;
}

/** Teacher usernames are typed by the administrator (unlike students', which
 * are generated), so the charset is pinned here: a username with a space or a
 * non-ASCII letter in it is one the teacher will fail to type back at login. */
function parseUsername(value: unknown): string {
  const username = typeof value === 'string' ? value.trim() : '';
  if (username.length < 3) throw badRequest('Paydalanıwshı atı kamida 3 belgi bolsın', 'INVALID_USERNAME');
  if (!/^[A-Za-z0-9_.-]+$/.test(username)) {
    throw badRequest('Paydalanıwshı atında tek latın háribi, san hám _ . - bolsın', 'INVALID_USERNAME');
  }
  return username;
}

/** A teacher the caller may assign a group to: must exist, be a teacher, and
 * be in the caller's own school. */
async function loadAssignableTeacher(schoolId: number, value: unknown) {
  const teacherId = parseId(value, 'TEACHER_REQUIRED');
  const teacher = await prisma.user.findUnique({ where: { id: teacherId }, select: { id: true, role: true, schoolId: true } });
  if (!teacher || teacher.role !== 'teacher' || teacher.schoolId !== schoolId) {
    throw badRequest('Bunday oqıtıwshı bul mektepte tabılmadı', 'TEACHER_NOT_IN_SCHOOL');
  }
  return teacher;
}

// ---------------------------------------------------------------------------
// §3.1 Statistics
// ---------------------------------------------------------------------------

schoolRouter.get('/overview', async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);

    const [school, students, teacherCount, groups] = await Promise.all([
      prisma.school.findUniqueOrThrow({
        where: { id: schoolId },
        select: { name: true, district: { select: { name: true, region: { select: { name: true } } } } },
      }),
      prisma.user.findMany({ where: { schoolId, role: 'student' }, select: { id: true } }),
      prisma.user.count({ where: { schoolId, role: 'teacher' } }),
      prisma.class.findMany({
        where: { schoolId },
        orderBy: [{ grade: 'asc' }, { letter: 'asc' }, { groupNumber: 'asc' }],
        include: { teacher: { select: { fullName: true } }, _count: { select: { members: true } } },
      }),
    ]);
    const studentIds = students.map((s) => s.id);

    const todayKey = uzDateKey(new Date());
    const weekStartKey = uzDateKey(new Date(Date.now() - WEEK_MS));
    const sparklineStartKey = uzDateKey(new Date(Date.now() - (SPARKLINE_DAYS - 1) * DAY_MS));

    const [activeWeekRows, activeTodayRows, dayCounts, members] = await Promise.all([
      studentIds.length === 0
        ? []
        : prisma.activityDay.groupBy({ by: ['userId'], where: { userId: { in: studentIds }, dateKey: { gte: weekStartKey } } }),
      studentIds.length === 0 ? [] : prisma.activityDay.groupBy({ by: ['userId'], where: { userId: { in: studentIds }, dateKey: todayKey } }),
      studentIds.length === 0
        ? []
        : prisma.activityDay.groupBy({
            by: ['dateKey'],
            where: { userId: { in: studentIds }, dateKey: { gte: sparklineStartKey } },
            _count: { _all: true },
          }),
      groups.length === 0
        ? []
        : prisma.classMember.findMany({
            where: { classId: { in: groups.map((g) => g.id) } },
            select: { classId: true, userId: true, user: { select: { xp: true } } },
          }),
    ]);

    // 30-day activity sparkline — one point per day, zero-filled so a quiet
    // day still shows up as a real 0 rather than a gap in the series.
    const countByDay = new Map(dayCounts.map((d) => [d.dateKey, d._count._all]));
    const sparkline: { dateKey: string; activeCount: number }[] = [];
    for (let i = SPARKLINE_DAYS - 1; i >= 0; i--) {
      const dateKey = uzDateKey(new Date(new Date(todayKey).getTime() - i * DAY_MS));
      sparkline.push({ dateKey, activeCount: countByDay.get(dateKey) ?? 0 });
    }

    const activeWeekIds = new Set(activeWeekRows.map((a) => a.userId));
    const membersByGroup = new Map<number, typeof members>();
    for (const member of members) {
      const bucket = membersByGroup.get(member.classId) ?? [];
      bucket.push(member);
      membersByGroup.set(member.classId, bucket);
    }

    res.json({
      school: { name: school.name, district: school.district.name, region: school.district.region.name },
      totals: {
        teachers: teacherCount,
        groups: groups.length,
        students: students.length,
        activeToday: activeTodayRows.length,
        activeWeek: activeWeekIds.size,
      },
      sparkline,
      groups: groups.map((group) => {
        const groupMembers = membersByGroup.get(group.id) ?? [];
        const avgXp = groupMembers.length === 0 ? 0 : groupMembers.reduce((sum, m) => sum + m.user.xp, 0) / groupMembers.length;
        return {
          id: group.id,
          grade: group.grade,
          letter: group.letter,
          groupNumber: group.groupNumber,
          teacherName: group.teacher.fullName,
          studentCount: group._count.members,
          avgXp: Math.round(avgXp * 10) / 10,
          activeWeek: groupMembers.filter((m) => activeWeekIds.has(m.userId)).length,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// §3.2 Teachers
// ---------------------------------------------------------------------------

const TEACHER_SELECT = {
  id: true,
  fullName: true,
  username: true,
  createdAt: true,
  _count: { select: { teacherClasses: true } },
} as const;

type TeacherRow = { id: number; fullName: string; username: string; createdAt: Date; _count: { teacherClasses: number } };

const serializeTeacher = (teacher: TeacherRow) => ({
  id: teacher.id,
  fullName: teacher.fullName,
  username: teacher.username,
  groupCount: teacher._count.teacherClasses,
  createdAt: teacher.createdAt,
});

schoolRouter.get('/teachers', async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const teachers = await prisma.user.findMany({
      where: { schoolId, role: 'teacher' },
      select: TEACHER_SELECT,
      orderBy: { fullName: 'asc' },
    });
    res.json({ teachers: teachers.map(serializeTeacher) });
  } catch (err) {
    next(err);
  }
});

schoolRouter.post('/teachers', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const admin = await requireAdministrator(req.userId!);
    const { fullName, username, password } = req.body ?? {};

    const name = normalizeFullName(fullName);
    const login = parseUsername(username);
    const passwordHash = await hashPassword(parseAdminPassword(password));

    let teacher;
    try {
      teacher = await prisma.user.create({
        data: {
          username: login,
          passwordHash,
          fullName: name,
          // Grade is meaningless for a teacher account — the field is NOT NULL
          // on User (shared with students), so it needs *some* value. '5' is an
          // arbitrary, harmless placeholder.
          grade: '5',
          role: 'teacher',
          regionId: admin.regionId,
          districtId: admin.districtId,
          schoolId: admin.schoolId,
        },
        select: TEACHER_SELECT,
      });
    } catch (err) {
      // The read-then-write "is this username free" check is deliberately
      // absent: the @unique constraint is what actually decides, and P2002 is
      // how the loser of a same-instant race finds out.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw conflict('Bul paydalanıwshı atı band', 'USERNAME_TAKEN');
      }
      throw err;
    }

    res.status(201).json(serializeTeacher(teacher));
  } catch (err) {
    next(err);
  }
});

schoolRouter.patch('/teachers/:id', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const teacherId = parseId(req.params.id, 'INVALID_TEACHER_ID');
    await loadSchoolUser(schoolId, teacherId, 'teacher');

    const { fullName, password } = req.body ?? {};
    const data: Prisma.UserUpdateInput = {};
    if (fullName !== undefined) data.fullName = normalizeFullName(fullName);
    if (password !== undefined) data.passwordHash = await hashPassword(parseAdminPassword(password));
    if (Object.keys(data).length === 0) throw badRequest('Ózgeris kiritilmegen', 'NOTHING_TO_UPDATE');

    const teacher = await prisma.user.update({ where: { id: teacherId }, data, select: TEACHER_SELECT });
    res.json(serializeTeacher(teacher));
  } catch (err) {
    next(err);
  }
});

schoolRouter.delete('/teachers/:id', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const teacherId = parseId(req.params.id, 'INVALID_TEACHER_ID');
    await loadSchoolUser(schoolId, teacherId, 'teacher');

    // 409 if the teacher still owns a group — the group would be left without
    // the one teacher §0 decision #3 says it must have. Enforced inside
    // deleteUserAccount's transaction so a group assigned mid-request can't
    // slip through a check that ran a moment earlier.
    await deleteUserAccount(teacherId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// §3.3 Groups
// ---------------------------------------------------------------------------

type GroupRow = {
  id: number;
  grade: string;
  letter: string;
  groupNumber: number;
  teacher: { id: number; fullName: string };
  _count: { members: number };
};

const serializeGroup = (group: GroupRow) => ({
  id: group.id,
  grade: group.grade,
  letter: group.letter,
  groupNumber: group.groupNumber,
  teacher: group.teacher,
  studentCount: group._count.members,
});

const GROUP_INCLUDE = {
  teacher: { select: { id: true, fullName: true } },
  _count: { select: { members: true } },
} as const;

schoolRouter.get('/groups', async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const groups = await prisma.class.findMany({
      where: { schoolId },
      orderBy: [{ grade: 'asc' }, { letter: 'asc' }, { groupNumber: 'asc' }],
      include: GROUP_INCLUDE,
    });
    res.json({ groups: groups.map(serializeGroup) });
  } catch (err) {
    next(err);
  }
});

schoolRouter.post('/groups', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const admin = await requireAdministrator(req.userId!);
    const identity = parseGroupIdentity(req.body ?? {});
    const teacher = await loadAssignableTeacher(admin.schoolId, req.body?.teacherId);

    let group;
    try {
      group = await prisma.class.create({
        data: { ...identity, schoolId: admin.schoolId, teacherId: teacher.id },
        include: GROUP_INCLUDE,
      });
    } catch (err) {
      // @@unique([schoolId, grade, letter, groupNumber]) — the same group
      // created twice is an ordinary mistake with a name, not a 500.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw conflict('Bunday guruh ámeldegi bar', 'GROUP_EXISTS');
      }
      throw err;
    }

    res.status(201).json(serializeGroup(group));
  } catch (err) {
    next(err);
  }
});

schoolRouter.patch('/groups/:id', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const admin = await requireAdministrator(req.userId!);
    const groupId = parseId(req.params.id, 'INVALID_GROUP_ID');
    await loadSchoolGroup(admin.schoolId, groupId);

    // Reassignment only. Identity (grade/letter/number) is immutable: a group
    // renamed in place would silently rewrite the history of every student in
    // it — to change it, delete and recreate.
    const teacher = await loadAssignableTeacher(admin.schoolId, req.body?.teacherId);
    const group = await prisma.class.update({ where: { id: groupId }, data: { teacherId: teacher.id }, include: GROUP_INCLUDE });
    res.json(serializeGroup(group));
  } catch (err) {
    next(err);
  }
});

schoolRouter.delete('/groups/:id', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const groupId = parseId(req.params.id, 'INVALID_GROUP_ID');
    await loadSchoolGroup(schoolId, groupId);

    // Conditional delete rather than count-then-delete: a student moved into
    // this group between the two would otherwise lose their ClassMember row to
    // a delete that was authorised when the group was still empty. The
    // `members: { none: {} }` predicate is evaluated by the database in the
    // same statement, so only a genuinely empty group is removed.
    const deleted = await prisma.class.deleteMany({ where: { id: groupId, schoolId, members: { none: {} } } });
    if (deleted.count === 0) {
      // Zero rows means either "it has members" or "another admin deleted it
      // first"; reporting the members message for the second case would send
      // someone hunting for students who were never there.
      const stillExists = await prisma.class.count({ where: { id: groupId, schoolId } });
      if (stillExists > 0) throw conflict('Guruhta oqıwshılar bar, aldın olardı basqa guruhqa kóshiriń', 'GROUP_HAS_MEMBERS');
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

schoolRouter.get('/groups/:id/roster', async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const groupId = parseId(req.params.id, 'INVALID_GROUP_ID');
    await loadSchoolGroup(schoolId, groupId);

    const roster = await getClassRoster(groupId);
    res.json({ roster });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// §3.4 Students
// ---------------------------------------------------------------------------

type StudentRow = {
  id: number;
  fullName: string;
  username: string;
  grade: string;
  xp: number;
  wordsKnownCount: number;
  lastActiveDate: Date | null;
  classMemberships: { class: { id: number; grade: string; letter: string; groupNumber: number } }[];
};

const serializeStudent = (student: StudentRow) => ({
  id: student.id,
  fullName: student.fullName,
  username: student.username,
  grade: student.grade,
  group: student.classMemberships[0]?.class ?? null,
  xp: student.xp,
  wordsKnownCount: student.wordsKnownCount,
  lastActiveDate: student.lastActiveDate,
});

const studentSelect = (schoolId: number) =>
  ({
    id: true,
    fullName: true,
    username: true,
    grade: true,
    xp: true,
    wordsKnownCount: true,
    lastActiveDate: true,
    // `take: 1` because a student belongs to one group in practice — the
    // schema permits more, so the newest membership is what gets reported
    // rather than an arbitrary row. Scoped to this school for the same reason
    // every other query here is.
    classMemberships: {
      where: { class: { schoolId } },
      orderBy: { joinedAt: 'desc' },
      take: 1,
      select: { class: { select: GROUP_SELECT } },
    },
  }) satisfies Prisma.UserSelect;

schoolRouter.get('/students', async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const { groupId, grade, q, limit, offset } = req.query;

    const where: Prisma.UserWhereInput = { schoolId, role: 'student' };
    if (groupId !== undefined && groupId !== '') {
      const group = await loadSchoolGroup(schoolId, parseId(groupId, 'INVALID_GROUP_ID'));
      where.classMemberships = { some: { classId: group.id } };
    }
    if (grade !== undefined && grade !== '') {
      if (!isGrade(grade)) throw badRequest('Sinftı tańlań', 'INVALID_GRADE');
      where.grade = grade;
    }
    if (typeof q === 'string' && q.trim() !== '') {
      const term = q.trim();
      where.OR = [{ fullName: { contains: term, mode: 'insensitive' } }, { username: { contains: term, mode: 'insensitive' } }];
    }

    const take = Math.min(Math.max(Number(limit) || STUDENTS_DEFAULT_LIMIT, 1), STUDENTS_MAX_LIMIT);
    const skip = Math.max(Number(offset) || 0, 0);

    const [students, total] = await Promise.all([
      prisma.user.findMany({ where, select: studentSelect(schoolId), orderBy: { fullName: 'asc' }, take, skip }),
      prisma.user.count({ where }),
    ]);

    res.json({ students: students.map(serializeStudent), total });
  } catch (err) {
    next(err);
  }
});

/**
 * Creates one or more students in a group and returns their generated
 * credentials — the only moment those passwords are ever readable.
 *
 * Password hashing happens BEFORE the transaction on purpose: bcrypt at cost
 * 10 is ~60ms per name, and hashing 30 of them inside an interactive
 * transaction would spend the whole 5s budget holding a connection open with
 * nothing for the database to do.
 *
 * All-or-nothing: a bulk paste that half-succeeds leaves the administrator
 * with no way to tell which names landed, since the response is also the only
 * record of the passwords.
 */
async function createStudentsInGroup(
  admin: { schoolId: number; regionId: number; districtId: number },
  group: { id: number; grade: string },
  fullNames: string[],
) {
  const school = await prisma.school.findUniqueOrThrow({ where: { id: admin.schoolId }, select: { name: true } });
  const slug = schoolSlug(school.name, admin.schoolId);

  const passwords = fullNames.map(() => generateStudentPassword());
  const passwordHashes: string[] = [];
  for (const password of passwords) passwordHashes.push(await hashPassword(password));

  for (let attempt = 1; ; attempt++) {
    const taken = await prisma.user.findMany({ where: { username: { startsWith: `${slug}_` } }, select: { username: true } });
    const usernames = allocateStudentUsernames(
      slug,
      taken.map((u) => u.username),
      fullNames.length,
    );

    try {
      return await prisma.$transaction(async (tx) => {
        const created: { id: number; fullName: string; username: string; password: string }[] = [];
        for (const [index, fullName] of fullNames.entries()) {
          const student = await tx.user.create({
            data: {
              username: usernames[index],
              passwordHash: passwordHashes[index],
              fullName,
              // Taken from the group, never from the request — the group is
              // what says which year a student is in.
              grade: group.grade,
              role: 'student',
              regionId: admin.regionId,
              districtId: admin.districtId,
              schoolId: admin.schoolId,
            },
            select: { id: true, fullName: true, username: true },
          });
          await tx.classMember.create({ data: { classId: group.id, userId: student.id } });
          created.push({ ...student, password: passwords[index] });
        }
        return created;
      });
    } catch (err) {
      const isUsernameRace = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
      if (!isUsernameRace) throw err;
      // The whole transaction is retried, not the single insert: Postgres
      // aborts a transaction on the first error, so there is nothing left to
      // continue. The re-read above then sees the winner's usernames.
      if (attempt >= USERNAME_ALLOCATION_MAX_ATTEMPTS) {
        throw conflict('Paydalanıwshı atı band, qayta urınıń', 'USERNAME_TAKEN');
      }
    }
  }
}

schoolRouter.post('/students', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const admin = await requireAdministrator(req.userId!);
    const { fullName, groupId } = req.body ?? {};
    const name = normalizeFullName(fullName);
    const group = await loadSchoolGroup(admin.schoolId, parseId(groupId, 'GROUP_REQUIRED'));

    const [student] = await createStudentsInGroup(admin, group, [name]);
    res.status(201).json({
      ...student,
      group: { id: group.id, grade: group.grade, letter: group.letter, groupNumber: group.groupNumber },
    });
  } catch (err) {
    next(err);
  }
});

schoolRouter.post('/students/bulk', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const admin = await requireAdministrator(req.userId!);
    const { groupId, fullNames } = req.body ?? {};
    const names = parseBulkNames(fullNames);
    const group = await loadSchoolGroup(admin.schoolId, parseId(groupId, 'GROUP_REQUIRED'));

    const created = await createStudentsInGroup(admin, group, names);
    res.status(201).json({ created });
  } catch (err) {
    next(err);
  }
});

schoolRouter.patch('/students/:id', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const studentId = parseId(req.params.id, 'INVALID_STUDENT_ID');
    await loadSchoolUser(schoolId, studentId, 'student');

    const { fullName, password, groupId } = req.body ?? {};
    const data: Prisma.UserUpdateInput = {};
    if (fullName !== undefined) data.fullName = normalizeFullName(fullName);
    if (password !== undefined) data.passwordHash = await hashPassword(parseAdminPassword(password));

    const group = groupId === undefined ? null : await loadSchoolGroup(schoolId, parseId(groupId, 'INVALID_GROUP_ID'));
    if (group) data.grade = group.grade;
    if (Object.keys(data).length === 0) throw badRequest('Ózgeris kiritilmegen', 'NOTHING_TO_UPDATE');

    const student = await prisma.$transaction(async (tx) => {
      if (group) {
        // Membership and User.grade move together: a student left in 6-B with
        // grade '5' gets Grade 5 content while their teacher sees them on a
        // Grade 6 roster. Old memberships are cleared rather than added to —
        // one student, one group.
        await tx.classMember.deleteMany({ where: { userId: studentId } });
        await tx.classMember.create({ data: { classId: group.id, userId: studentId } });
      }
      return tx.user.update({ where: { id: studentId }, data, select: studentSelect(schoolId) });
    });

    res.json(serializeStudent(student));
  } catch (err) {
    next(err);
  }
});

schoolRouter.delete('/students/:id', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const { schoolId } = await requireAdministrator(req.userId!);
    const studentId = parseId(req.params.id, 'INVALID_STUDENT_ID');
    await loadSchoolUser(schoolId, studentId, 'student');

    await deleteUserAccount(studentId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// §3.5 Settings — the administrator's own account only
// ---------------------------------------------------------------------------

async function loadSettings(adminId: number, schoolId: number) {
  const [school, admin] = await Promise.all([
    prisma.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { name: true, district: { select: { name: true, region: { select: { name: true } } } } },
    }),
    prisma.user.findUniqueOrThrow({ where: { id: adminId }, select: { username: true, fullName: true } }),
  ]);
  // School/district/region are platform-owned: they are set when the operator
  // creates the school's admin account and are read-only here.
  return { school: { name: school.name, district: school.district.name, region: school.district.region.name }, admin };
}

schoolRouter.get('/settings', async (req, res, next) => {
  try {
    const userId = req.userId!;
    const { schoolId } = await requireAdministrator(userId);
    res.json(await loadSettings(userId, schoolId));
  } catch (err) {
    next(err);
  }
});

schoolRouter.patch('/settings', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const userId = req.userId!;
    const { schoolId } = await requireAdministrator(userId);

    const { fullName, password } = req.body ?? {};
    const data: Prisma.UserUpdateInput = {};
    if (fullName !== undefined) data.fullName = normalizeFullName(fullName);
    if (password !== undefined) data.passwordHash = await hashPassword(parseAdminPassword(password));
    if (Object.keys(data).length === 0) throw badRequest('Ózgeris kiritilmegen', 'NOTHING_TO_UPDATE');

    // `where: { id: userId }` — the caller's own row, so there is no id in the
    // request body that could point this at another account.
    await prisma.user.update({ where: { id: userId }, data });
    res.json(await loadSettings(userId, schoolId));
  } catch (err) {
    next(err);
  }
});
