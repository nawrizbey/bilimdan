import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { badRequest, forbidden, notFound } from '../lib/errors';
import { getClassRoster } from '../lib/rosterQuery';
import { uzDateKey } from '../lib/quests';

export const schoolRouter = Router();

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const SPARKLINE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

schoolRouter.use(requireAuth);

/** Every query below is scoped to the requesting director's own school —
 * `schoolId` never comes from the client, only from the authenticated
 * user's own row, so a director can't see another school's data by
 * crafting a class/school id directly. */
async function requireDirector(userId: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, schoolId: true } });
  if (!user || user.role !== 'director') throw forbidden('Bul bólim tek direktorlar ushın', 'DIRECTOR_ONLY');
  return user;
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
    const { schoolId } = await requireDirector(userId);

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
    const { schoolId } = await requireDirector(userId);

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
          teacherName: c.teacher.fullName,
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
    const { schoolId } = await requireDirector(userId);
    const classId = Number(req.params.id);
    if (!classId) throw badRequest('Klass identifikatori qáte');
    await loadSchoolClass(schoolId, classId);

    const roster = await getClassRoster(classId);
    res.json({ roster });
  } catch (err) {
    next(err);
  }
});
