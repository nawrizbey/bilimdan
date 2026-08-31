import { Router, Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'node:crypto';
// The platform admin edits content whatever review state it is in — including
// words a school has not approved yet — so this route uses the unfiltered
// client. Every student-facing route uses the filtered `prisma`.
import { prismaUnfiltered as prisma } from '../db';
import { badRequest, notFound } from '../lib/errors';
import { computeAdminMetrics, resolveRange } from '../lib/metrics';
import { rateLimitByIp } from '../middleware/rateLimit';

export const adminRouter = Router();

// ---------------------------------------------------------------------------
// Admin auth middleware
// ---------------------------------------------------------------------------

/** Constant-time compare of two secrets. A plain `!==` leaks the length of the
 * matching prefix through timing, which — behind the rate limit below — is the
 * only remaining way to learn anything about ADMIN_SECRET from the outside.
 * `timingSafeEqual` requires equal-length buffers, so the length check is done
 * first and deliberately short-circuits: the length of the secret is not the
 * part worth protecting. */
function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const secret = process.env.ADMIN_SECRET;
  if (!secret) {
    res.status(401).json({ error: 'Admin not configured' });
    return;
  }
  const auth = req.headers.authorization ?? '';
  const prefix = 'Bearer ';
  if (!auth.startsWith(prefix) || !secretMatches(auth.slice(prefix.length), secret)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

// This whole router sits behind ONE shared static secret with no per-actor
// identity, expiry or audit trail, and it fronts privilege escalation
// (PATCH /users/:id/role) plus a full user dump. Until that design is
// revisited (TASK.md, "Reliability & security"), an IP rate limit is what
// stops the secret from being brute-forceable at request speed. Keyed by IP
// rather than by user because there is no authenticated user here yet, and
// deliberately ahead of requireAdmin so failed guesses are what gets counted.
adminRouter.use(rateLimitByIp(30, 60_000));
adminRouter.use(requireAdmin);

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

adminRouter.get('/stats', async (_req, res, next) => {
  try {
    const [userCount, wordCount, unitCount] = await Promise.all([
      prisma.user.count(),
      prisma.word.count(),
      prisma.unit.count(),
    ]);
    res.json({ userCount, wordCount, unitCount });
  } catch (err) {
    next(err);
  }
});

/**
 * TASK.md C1 — real usage metrics for the PTA 2026 application (§8 DAU/avg
 * session/words-learned, §9's weekly-retention >= 40% KPI). Reads exclusively
 * from `ActivityDay` (upserted inline at the learn/battle
 * chokepoints — see server/src/lib/activity.ts) plus exact `LearnSession`/
 * `BattleMatch` timestamps for session duration. Demo/seed accounts
 * (`demo_` username prefix) are excluded from every figure below — see
 * server/src/lib/metrics.ts's module docstring and working agreement #6 in
 * TASK.md. `ActivityDay` history predating the C1 migration (2026-08-20) is
 * a backfilled APPROXIMATION, not a real-time measurement — see
 * `meta.historicalDataCaveat` in the response and
 * server/src/backfillActivityDay.ts.
 */
adminRouter.get('/metrics', async (req, res, next) => {
  try {
    const range = resolveRange(req.query.from, req.query.to);
    const metrics = await computeAdminMetrics(range);
    res.json(metrics);
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

adminRouter.get('/units', async (_req, res, next) => {
  try {
    const raw = await prisma.unit.findMany({
      orderBy: { order: 'asc' },
      include: { words: { select: { id: true } } },
    });
    const units = raw.map((u) => ({
      id: u.id,
      title: u.title,
      order: u.order,
      emoji: u.emoji,
      wordCount: u.words.length,
    }));
    res.json({ units });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/units', async (req, res, next) => {
  try {
    const { title, order, emoji } = req.body ?? {};
    const unit = await prisma.unit.create({ data: { title, order: Number(order), emoji } });
    res.json({ unit });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/units/:id', async (req, res, next) => {
  try {
    const unitId = Number(req.params.id);
    // Delete child word progress records first, then words, then the unit
    const words = await prisma.word.findMany({ where: { unitId }, select: { id: true } });
    const wordIds = words.map((w) => w.id);
    if (wordIds.length > 0) {
      await prisma.userWordProgress.deleteMany({ where: { wordId: { in: wordIds } } });
      // D1's AI-example cache (server/src/lib/aiExamples.ts) has no
      // onDelete: Cascade on its wordId FK — without this, deleting a unit
      // that has any cached example left a dangling foreign key and the
      // delete below failed with an uncaught P2003.
      await prisma.wordExample.deleteMany({ where: { wordId: { in: wordIds } } });
      await prisma.word.deleteMany({ where: { unitId } });
    }
    await prisma.unit.delete({ where: { id: unitId } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

adminRouter.get('/units/:id/words', async (req, res, next) => {
  try {
    const unitId = Number(req.params.id);
    // `state` narrows to one side of the review gate. The review screen asks
    // for `pending` and would otherwise page through thousands of finished
    // words to find the handful still waiting.
    const state = req.query.state;
    const reviewed = state === 'pending' ? false : state === 'reviewed' ? true : undefined;
    const words = await prisma.word.findMany({
      where: { unitId, ...(reviewed === undefined ? {} : { reviewed }) },
      orderBy: { order: 'asc' },
      select: { id: true, en: true, ipa: true, kaa: true, uz: true, ru: true, example: true, emoji: true, order: true, reviewed: true },
    });
    res.json({ words });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/units/:id/words', async (req, res, next) => {
  try {
    const unitId = Number(req.params.id);
    const { en, ipa, kaa, uz, ru, example, emoji } = req.body ?? {};
    const agg = await prisma.word.aggregate({ where: { unitId }, _max: { order: true } });
    const nextOrder = (agg._max.order ?? 0) + 1;
    const word = await prisma.word.create({
      data: { unitId, en, ipa, kaa, uz: uz ?? null, ru: ru ?? null, example, emoji, order: nextOrder },
    });
    res.json({ word });
  } catch (err) {
    next(err);
  }
});

const WORD_FIELDS = ['en', 'ipa', 'kaa', 'example', 'emoji'] as const;

/** Bulk word import — same row shape as server/content/units.json's `words`
 * arrays, so content can be prepared as a JSON file and pasted in wholesale
 * instead of one admin form submission per word. Appends after the unit's
 * existing words in array order, with sequential `order`; all-or-nothing
 * (a single invalid row fails the whole batch, nothing is created). */
adminRouter.post('/units/:id/words/bulk', async (req, res, next) => {
  try {
    const unitId = Number(req.params.id);
    const unit = await prisma.unit.findUnique({ where: { id: unitId } });
    if (!unit) throw notFound('Tema tabılmadı');

    const words = req.body?.words;
    if (!Array.isArray(words) || words.length === 0) {
      throw badRequest("So'zler massivi bos bolmawı kerek", 'INVALID_WORDS');
    }

    const validated = words.map((w, i) => {
      for (const field of WORD_FIELDS) {
        if (typeof w?.[field] !== 'string' || w[field].trim() === '') {
          throw badRequest(`So'z #${i + 1}: '${field}' maydanı júdá kerek`, 'INVALID_WORDS');
        }
      }
      return { en: w.en, ipa: w.ipa, kaa: w.kaa, uz: typeof w.uz === 'string' ? w.uz : null, ru: typeof w.ru === 'string' ? w.ru : null, example: w.example, emoji: w.emoji };
    });

    const agg = await prisma.word.aggregate({ where: { unitId }, _max: { order: true } });
    const startOrder = (agg._max.order ?? -1) + 1;

    const created = await prisma.$transaction(
      validated.map((w, i) => prisma.word.create({ data: { unitId, ...w, order: startOrder + i } })),
    );

    res.json({ words: created });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Translation review
//
// Imported vocabulary lands with `reviewed: false` and empty translations, and
// stays invisible to students until a person fills them in and approves. These
// two routes are that person's tools.
// ---------------------------------------------------------------------------

/** Units that still have unapproved words, worst first, so a reviewer opens
 * the panel and sees where the work is instead of hunting for it. */
adminRouter.get('/review/units', async (_req, res, next) => {
  try {
    const [units, pending, approved] = await Promise.all([
      prisma.unit.findMany({ orderBy: { order: 'asc' }, select: { id: true, title: true, titleEn: true, titleUz: true, emoji: true, order: true } }),
      prisma.word.groupBy({ by: ['unitId'], where: { reviewed: false }, _count: { _all: true } }),
      prisma.word.groupBy({ by: ['unitId'], where: { reviewed: true }, _count: { _all: true } }),
    ]);
    const pendingBy = new Map(pending.map((r) => [r.unitId, r._count._all]));
    const approvedBy = new Map(approved.map((r) => [r.unitId, r._count._all]));

    res.json({
      units: units.map((u) => ({
        ...u,
        pending: pendingBy.get(u.id) ?? 0,
        reviewed: approvedBy.get(u.id) ?? 0,
      })),
    });
  } catch (err) {
    next(err);
  }
});

/** Edits one word's translation fields, and optionally flips the review flag.
 *
 * Approving with an empty Karakalpak gloss is refused. That is the one field
 * the gate exists to protect — a blank one would put a card in front of a
 * student with nothing on the back, and an approval nobody can distinguish
 * from a real one. Everything else may be filled in later. */
adminRouter.patch('/words/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const current = await prisma.word.findUnique({ where: { id } });
    if (!current) throw notFound('Sóz tabılmadı');

    const body = req.body ?? {};
    const text = (key: 'ipa' | 'kaa' | 'example' | 'emoji') =>
      typeof body[key] === 'string' ? body[key].trim() : undefined;

    const data: {
      ipa?: string; kaa?: string; uz?: string | null; example?: string; emoji?: string; reviewed?: boolean;
    } = {
      ipa: text('ipa'),
      kaa: text('kaa'),
      example: text('example'),
      emoji: text('emoji'),
    };
    if (typeof body.uz === 'string') data.uz = body.uz.trim() || null;
    if (typeof body.reviewed === 'boolean') data.reviewed = body.reviewed;

    const kaaAfter = data.kaa ?? current.kaa;
    if (data.reviewed === true && kaaAfter.trim() === '') {
      throw badRequest('Qaraqalpaqsha awdarma bos bolsa tastıyıqlaw múmkin emes', 'TRANSLATION_REQUIRED');
    }

    const word = await prisma.word.update({ where: { id }, data });
    res.json({ word });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/words/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await prisma.userWordProgress.deleteMany({ where: { wordId: id } });
    // Same dangling-FK issue as the unit-delete route above — a cached AI
    // example for this word would otherwise turn this into an uncaught P2003.
    await prisma.wordExample.deleteMany({ where: { wordId: id } });
    await prisma.word.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

adminRouter.get('/users', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const [total, raw] = await Promise.all([
      prisma.user.count(),
      prisma.user.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          username: true,
          fullName: true,
          role: true,
          xp: true,
          streak: true,
          createdAt: true,
          region: { select: { name: true } },
          district: { select: { name: true } },
          school: { select: { name: true } },
        },
      }),
    ]);

    const users = raw.map((u) => ({
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      xp: u.xp,
      streak: u.streak,
      createdAt: u.createdAt,
      region: u.region.name,
      district: u.district.name,
      school: u.school.name,
    }));

    res.json({ users, total });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/users/:id/role', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { role } = req.body ?? {};
    if (!id) throw badRequest('User id qáte');
    if (role !== 'student' && role !== 'teacher' && role !== 'administrator') {
      throw badRequest("role 'student', 'teacher' yamasa 'administrator' bolıwı kerek");
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw notFound('Paydalanıwshı tabılmadı');

    const updated = await prisma.user.update({ where: { id }, data: { role } });
    res.json({ id: updated.id, role: updated.role });
  } catch (err) {
    next(err);
  }
});
