import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { getClassRoster } from '../lib/rosterQuery';
import { uzDateKey } from '../lib/quests';
import { hashPassword } from '../lib/auth';
import { generateJoinCode, nextGroupNumber } from '../lib/classCode';
import { requireRole } from '../lib/requireRole';
import { rateLimit } from '../middleware/rateLimit';

export const schoolRouter = Router();

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const SPARKLINE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
// Same two grades self-signup accepts (auth.ts) — the content this platform
// has is Grade 5/6 only.
const GRADES = ['5', '6'];
// Stricter than self-signup's 6 — these accounts are long-lived and handed
// out by someone other than the person who'll type the password daily, so a
// slightly higher floor is worth the extra two characters.
const ADMIN_CREATED_PASSWORD_MIN = 8;
// A school with a real roster to enter needs more than self-signup's 5/min
// (rateLimitByIp on auth.ts), but this is still a bound against a leaked
// admin token minting unlimited accounts — see TASK.md's audit note.
const REGISTRATION_RATE_LIMIT = rateLimit(30, 60_000);
const GROUP_NUMBER_MAX_ATTEMPTS = 3;

schoolRouter.use(requireAuth);

/** Every query below is scoped to the requesting administrator's own school
 * — `schoolId` never comes from the client, only from the authenticated
 * user's own row, so an administrator can't see or write another school's
 * data by crafting a class/school/user id directly. */
function requireAdministrator(userId: number) {
  return requireRole(userId, 'administrator', 'Bul bólim tek administratorlar ushın', 'ADMINISTRATOR_ONLY');
}

async function loadSchoolClass(schoolId: number, classId: number) {
  const cls = await prisma.class.findUnique({ where: { id: classId } });
  if (!cls) throw notFound('Klass tabılmadı', 'CLASS_NOT_FOUND');
  if (cls.schoolId !== schoolId) throw forbidden('Bul klass sizdiń mektebińizge tiyisli emes', 'CLASS_NOT_IN_SCHOOL');
  return cls;
}

schoolRouter.get('/overview', async (req, res, next) => {
  try {
    const userId = req.userId!;
    const { schoolId } = await requireAdministrator(userId);

    const students = await prisma.user.findMany({
      where: { schoolId, role: 'student' },
      select: { id: true, wordsKnownCount: true, streak: true },
    });
    const studentIds = students.map((s) => s.id);

    const weekStart = new Date(Date.now() - WEEK_MS);
    const activeThisWeekCount =
      studentIds.length === 0
        ? 0
        : (
            await prisma.activityDay.groupBy({
              by: ['userId'],
              where: { userId: { in: studentIds }, dateKey: { gte: uzDateKey(weekStart) } },
            })
          ).length;

    const wordsLearnedSchoolWide = students.reduce((sum, s) => sum + s.wordsKnownCount, 0);
    const averageStreak = students.length === 0 ? 0 : students.reduce((sum, s) => sum + s.streak, 0) / students.length;

    // 30-day activity sparkline — one point per day, zero-filled so a quiet
    // day still shows up as a real 0 rather than a gap in the series.
    const todayKey = uzDateKey(new Date());
    const sparklineStartKey = uzDateKey(new Date(Date.now() - (SPARKLINE_DAYS - 1) * DAY_MS));
    const dayCounts =
      studentIds.length === 0
        ? []
        : await prisma.activityDay.groupBy({
            by: ['dateKey'],
            where: { userId: { in: studentIds }, dateKey: { gte: sparklineStartKey } },
            _count: { _all: true },
          });
    const countByDay = new Map(dayCounts.map((d) => [d.dateKey, d._count._all]));
    const sparkline: { dateKey: string; activeCount: number }[] = [];
    for (let i = SPARKLINE_DAYS - 1; i >= 0; i--) {
      const dateKey = uzDateKey(new Date(new Date(todayKey).getTime() - i * DAY_MS));
      sparkline.push({ dateKey, activeCount: countByDay.get(dateKey) ?? 0 });
    }

    res.json({
      totals: {
        studentsRegistered: students.length,
        activeThisWeek: activeThisWeekCount,
        wordsLearnedSchoolWide,
        averageStreak: Math.round(averageStreak * 10) / 10,
      },
      sparkline,
    });
  } catch (err) {
    next(err);
  }
});

schoolRouter.get('/classes', async (req, res, next) => {
  try {
    const userId = req.userId!;
    const { schoolId } = await requireAdministrator(userId);

    const classes = await prisma.class.findMany({
      where: { schoolId },
      orderBy: { createdAt: 'desc' },
      include: {
        teacher: { select: { fullName: true } },
        _count: { select: { members: true } },
      },
    });
    if (classes.length === 0) {
      res.json({ classes: [] });
      return;
    }

    const classIds = classes.map((c) => c.id);
    const members = await prisma.classMember.findMany({
      where: { classId: { in: classIds } },
      select: { classId: true, userId: true, user: { select: { wordsKnownCount: true } } },
    });
    const memberIds = members.map((m) => m.userId);

    const weekStart = new Date(Date.now() - WEEK_MS);
    const activeRows =
      memberIds.length === 0
        ? []
        : await prisma.activityDay.groupBy({
            by: ['userId'],
            where: { userId: { in: memberIds }, dateKey: { gte: uzDateKey(weekStart) } },
          });
    const activeUserIds = new Set(activeRows.map((a) => a.userId));

    const membersByClass = new Map<number, typeof members>();
    for (const m of members) {
      const bucket = membersByClass.get(m.classId) ?? [];
      bucket.push(m);
      membersByClass.set(m.classId, bucket);
    }

    res.json({
      classes: classes.map((c) => {
        const classMembers = membersByClass.get(c.id) ?? [];
        const memberCount = c._count.members;
        const avgWordsKnown =
          classMembers.length === 0 ? 0 : classMembers.reduce((sum, m) => sum + m.user.wordsKnownCount, 0) / classMembers.length;
        const activeCount = classMembers.filter((m) => activeUserIds.has(m.userId)).length;
        return {
          id: c.id,
          name: c.name,
          groupNumber: c.groupNumber,
          teacherName: c.teacher.fullName,
          teacherId: c.teacherId,
          memberCount,
          averageWordsKnown: Math.round(avgWordsKnown * 10) / 10,
          activeThisWeekShare: memberCount === 0 ? 0 : Math.round((activeCount / memberCount) * 100) / 100,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

schoolRouter.get('/classes/:id/roster', async (req, res, next) => {
  try {
    const userId = req.userId!;
    const { schoolId } = await requireAdministrator(userId);
    const classId = Number(req.params.id);
    if (!classId) throw badRequest('Klass identifikatori qáte');
    await loadSchoolClass(schoolId, classId);

    const roster = await getClassRoster(classId);
    res.json({ roster });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Teacher/student registration on the school's behalf, and per-teacher stats.
// ---------------------------------------------------------------------------

schoolRouter.get('/teachers', async (req, res, next) => {
  try {
    const userId = req.userId!;
    const { schoolId } = await requireAdministrator(userId);

    const teachers = await prisma.user.findMany({
      where: { schoolId, role: 'teacher' },
      select: { id: true, fullName: true, username: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    if (teachers.length === 0) {
      res.json({ teachers: [] });
      return;
    }

    const classes = await prisma.class.findMany({
      where: { schoolId, teacherId: { in: teachers.map((t) => t.id) } },
      include: { _count: { select: { members: true } } },
    });
    const classIds = classes.map((c) => c.id);
    const members =
      classIds.length === 0
        ? []
        : await prisma.classMember.findMany({
            where: { classId: { in: classIds } },
            select: { classId: true, user: { select: { wordsKnownCount: true } } },
          });
    const membersByClass = new Map<number, typeof members>();
    for (const m of members) {
      const bucket = membersByClass.get(m.classId) ?? [];
      bucket.push(m);
      membersByClass.set(m.classId, bucket);
    }
    const classesByTeacher = new Map<number, typeof classes>();
    for (const c of classes) {
      const bucket = classesByTeacher.get(c.teacherId) ?? [];
      bucket.push(c);
      classesByTeacher.set(c.teacherId, bucket);
    }

    res.json({
      teachers: teachers.map((t) => {
        const teacherClasses = classesByTeacher.get(t.id) ?? [];
        const studentCount = teacherClasses.reduce((sum, c) => sum + c._count.members, 0);
        const allMembers = teacherClasses.flatMap((c) => membersByClass.get(c.id) ?? []);
        const avgWordsKnown =
          allMembers.length === 0 ? 0 : allMembers.reduce((sum, m) => sum + m.user.wordsKnownCount, 0) / allMembers.length;
        return {
          id: t.id,
          fullName: t.fullName,
          username: t.username,
          classCount: teacherClasses.length,
          studentCount,
          averageWordsKnown: Math.round(avgWordsKnown * 10) / 10,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

async function createUserOrConflict(data: Prisma.UserCreateInput) {
  try {
    return await prisma.user.create({ data });
  } catch (err) {
    // Same P2002-as-409 pattern as auth.ts's self-signup — the loser of a
    // duplicate-username race hits the unique constraint here.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('Bu foydalanuvchi nomi band');
    }
    throw err;
  }
}

schoolRouter.post('/register-teacher', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const userId = req.userId!;
    const admin = await requireAdministrator(userId);
    const { fullName, username, password } = req.body ?? {};

    if (typeof fullName !== 'string' || fullName.trim().split(/\s+/).length < 2) {
      throw badRequest("Ism va familiyasin toliq kiritiń", 'INVALID_FULL_NAME');
    }
    if (typeof username !== 'string' || username.trim().length < 3) {
      throw badRequest("Paydalanıwshı atı kamida 3 belgi bolsın", 'INVALID_USERNAME');
    }
    if (typeof password !== 'string' || password.length < ADMIN_CREATED_PASSWORD_MIN) {
      throw badRequest(`Parol kamida ${ADMIN_CREATED_PASSWORD_MIN} belgi bolsın`, 'INVALID_PASSWORD');
    }

    const passwordHash = await hashPassword(password);
    const teacher = await createUserOrConflict({
      username: username.trim(),
      passwordHash,
      fullName: fullName.trim(),
      // Grade is meaningless for a teacher account — the field is
      // NOT NULL on User (shared with students), so it needs *some* value.
      // '5' is an arbitrary, harmless placeholder, same as any other
      // non-student role would need.
      grade: '5',
      role: 'teacher',
      region: { connect: { id: admin.regionId } },
      district: { connect: { id: admin.districtId } },
      school: { connect: { id: admin.schoolId } },
    });

    res.status(201).json({ id: teacher.id, fullName: teacher.fullName, username: teacher.username });
  } catch (err) {
    next(err);
  }
});

schoolRouter.post('/groups', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const userId = req.userId!;
    const admin = await requireAdministrator(userId);
    const { name, teacherId } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim()) throw badRequest('Guruh atı kiritilmegen', 'GROUP_NAME_REQUIRED');
    const teacherIdNum = Number(teacherId);
    if (!teacherIdNum) throw badRequest('Oqıtıwshı tańlanbadı', 'TEACHER_REQUIRED');

    const teacher = await prisma.user.findUnique({ where: { id: teacherIdNum }, select: { role: true, schoolId: true } });
    if (!teacher || teacher.role !== 'teacher' || teacher.schoolId !== admin.schoolId) {
      throw badRequest('Bunday oqıtıwshı bul mektepte tabılmadı', 'TEACHER_NOT_IN_SCHOOL');
    }

    const joinCode = await generateJoinCode();

    // Two administrators (or two tabs) creating a group at the same instant
    // can both read the same "current max" and race for the same
    // groupNumber — the @@unique constraint stops the second one from
    // silently duplicating a number, but used to surface as a raw 409 the
    // admin had to notice and retry themselves. A few automatic retries with
    // a freshly-read number resolves the ordinary race invisibly; a real,
    // persistent conflict (should not happen — `nextGroupNumber` reads
    // inside the same request that writes) still surfaces after 3 tries
    // rather than retrying forever.
    let cls;
    for (let attempt = 1; ; attempt++) {
      const groupNumber = await nextGroupNumber(admin.schoolId);
      try {
        cls = await prisma.class.create({
          data: { name: name.trim(), teacherId: teacherIdNum, schoolId: admin.schoolId, joinCode, groupNumber },
        });
        break;
      } catch (err) {
        const isGroupNumberConflict = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
        if (!isGroupNumberConflict || attempt >= GROUP_NUMBER_MAX_ATTEMPTS) {
          if (isGroupNumberConflict) throw conflict('Bul nomerdegi guruh sol movdan islengen, qayta urınıń', 'GROUP_NUMBER_TAKEN');
          throw err;
        }
      }
    }

    res.status(201).json({ id: cls.id, name: cls.name, groupNumber: cls.groupNumber, joinCode: cls.joinCode });
  } catch (err) {
    next(err);
  }
});

schoolRouter.post('/register-student', REGISTRATION_RATE_LIMIT, async (req, res, next) => {
  try {
    const userId = req.userId!;
    const admin = await requireAdministrator(userId);
    const { fullName, username, password, grade, groupId } = req.body ?? {};

    if (typeof fullName !== 'string' || fullName.trim().split(/\s+/).length < 2) {
      throw badRequest("Ism va familiyasin toliq kiritiń", 'INVALID_FULL_NAME');
    }
    if (typeof username !== 'string' || username.trim().length < 3) {
      throw badRequest("Paydalanıwshı atı kamida 3 belgi bolsın", 'INVALID_USERNAME');
    }
    if (typeof password !== 'string' || password.length < ADMIN_CREATED_PASSWORD_MIN) {
      throw badRequest(`Parol kamida ${ADMIN_CREATED_PASSWORD_MIN} belgi bolsın`, 'INVALID_PASSWORD');
    }
    if (typeof grade !== 'string' || !GRADES.includes(grade)) {
      throw badRequest('Sinftı tańlań', 'INVALID_GRADE');
    }
    const groupIdNum = Number(groupId);
    if (!groupIdNum) throw badRequest('Guruh tańlanbadı', 'GROUP_REQUIRED');

    const group = await loadSchoolClass(admin.schoolId, groupIdNum);
    const passwordHash = await hashPassword(password);

    // User creation and group enrollment used to be two separate requests —
    // if the ClassMember insert failed (a transient DB error, say) after the
    // User insert had already committed, the student was left registered
    // but in no group at all, invisible to the teacher/administrator roster
    // that's the whole point of registering them. Wrapped in one transaction
    // so either both happen or neither does.
    const student = await prisma.$transaction(async (tx) => {
      let s;
      try {
        s = await tx.user.create({
          data: {
            username: username.trim(),
            passwordHash,
            fullName: fullName.trim(),
            grade,
            role: 'student',
            region: { connect: { id: admin.regionId } },
            district: { connect: { id: admin.districtId } },
            school: { connect: { id: admin.schoolId } },
          },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw conflict('Bu foydalanuvchi nomi band');
        }
        throw err;
      }
      // Enrolled directly into the chosen group — no join code needed since
      // the administrator is registering the student, not the student
      // self-joining (POST /api/classes/join stays available too, e.g. for a
      // student who signed up on their own before the school had an
      // administrator).
      await tx.classMember.create({ data: { classId: group.id, userId: s.id } });
      return s;
    });

    res.status(201).json({ id: student.id, fullName: student.fullName, username: student.username, groupId: group.id });
  } catch (err) {
    next(err);
  }
});
