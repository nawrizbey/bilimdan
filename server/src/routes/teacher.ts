import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { badRequest, forbidden, notFound } from '../lib/errors';
import { generateJoinCode, nextGroupNumber } from '../lib/classCode';
import { parseWordLang, resolveWordText } from '../lib/wordText';
import { getClassRoster } from '../lib/rosterQuery';
import { requireRole } from '../lib/requireRole';

export const teacherRouter = Router();

const HARD_WORDS_LIMIT = 10;

teacherRouter.use(requireAuth);

function requireTeacher(userId: number) {
  return requireRole(userId, 'teacher', 'Bul bólim tek muǵallimler ushın', 'TEACHER_ONLY');
}

/** Loads a class and verifies it belongs to the requesting teacher. */
async function loadOwnedClass(userId: number, classId: number) {
  const cls = await prisma.class.findUnique({ where: { id: classId } });
  if (!cls) throw notFound('Klass tabılmadı', 'CLASS_NOT_FOUND');
  if (cls.teacherId !== userId) throw forbidden('Bul klass sizge tiyisli emes', 'CLASS_NOT_YOURS');
  return cls;
}

teacherRouter.get('/classes', async (req, res, next) => {
  try {
    const userId = req.userId!;
    await requireTeacher(userId);
    const classes = await prisma.class.findMany({
      where: { teacherId: userId },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { members: true } } },
    });
    res.json({
      classes: classes.map((c) => ({
        id: c.id,
        name: c.name,
        groupNumber: c.groupNumber,
        joinCode: c.joinCode,
        memberCount: c._count.members,
        createdAt: c.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

teacherRouter.post('/classes', async (req, res, next) => {
  try {
    const userId = req.userId!;
    const teacher = await requireTeacher(userId);
    const { name } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) throw badRequest('Klass atı kiritilmegen', 'CLASS_NAME_REQUIRED');

    const [joinCode, groupNumber] = await Promise.all([generateJoinCode(), nextGroupNumber(teacher.schoolId)]);
    const cls = await prisma.class.create({
      data: { name: name.trim(), teacherId: userId, schoolId: teacher.schoolId, joinCode, groupNumber },
    });
    res.json({ class: { id: cls.id, name: cls.name, groupNumber: cls.groupNumber, joinCode: cls.joinCode, memberCount: 0, createdAt: cls.createdAt } });
  } catch (err) {
    next(err);
  }
});

teacherRouter.get('/classes/:id/roster', async (req, res, next) => {
  try {
    const userId = req.userId!;
    await requireTeacher(userId);
    const classId = Number(req.params.id);
    if (!classId) throw badRequest('Klass identifikatori qáte');
    await loadOwnedClass(userId, classId);

    const roster = await getClassRoster(classId);
    res.json({ roster });
  } catch (err) {
    next(err);
  }
});

teacherRouter.get('/classes/:id/hard-words', async (req, res, next) => {
  try {
    const lang = parseWordLang(req.query.lang);
    const userId = req.userId!;
    await requireTeacher(userId);
    const classId = Number(req.params.id);
    if (!classId) throw badRequest('Klass identifikatori qáte');
    await loadOwnedClass(userId, classId);

    const memberIds = (await prisma.classMember.findMany({ where: { classId }, select: { userId: true } })).map((m) => m.userId);
    if (memberIds.length === 0) {
      res.json({ hardWords: [] });
      return;
    }

    const lapseSums = await prisma.userWordProgress.groupBy({
      by: ['wordId'],
      where: { userId: { in: memberIds }, lapses: { gt: 0 } },
      _sum: { lapses: true },
      orderBy: { _sum: { lapses: 'desc' } },
      take: HARD_WORDS_LIMIT,
    });

    const words = await prisma.word.findMany({ where: { id: { in: lapseSums.map((l) => l.wordId) } }, select: { id: true, en: true, kaa: true, uz: true } });
    const wordById = new Map(words.map((w) => [w.id, w]));

    res.json({
      hardWords: lapseSums
        .map((l) => {
          const word = wordById.get(l.wordId);
          if (!word) return null;
          return { wordId: word.id, en: word.en, kaa: resolveWordText(word, lang), totalLapses: l._sum.lapses ?? 0 };
        })
        .filter((w): w is NonNullable<typeof w> => w !== null),
    });
  } catch (err) {
    next(err);
  }
});
