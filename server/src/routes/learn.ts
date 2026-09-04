import { Router } from 'express';
import type { LearnSession, Prisma } from '@prisma/client';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { awardProgress } from '../lib/progress';
import { serializeUser } from '../lib/serialize';
import { badRequest, notFound } from '../lib/errors';
import { nextWordProgress } from '../lib/srs';
import { gradeTypedAnswer } from '../lib/typing';
import { recordBlockCompleted, recordCorrectAnswer, recordNewWordLearned } from '../lib/quests';
import { recordActivity } from '../lib/activity';
import { recordSkillAnswer } from '../lib/skills';
import { parseWordLang, resolveWordText, type WordLang } from '../lib/wordText';
import { getUiLang, resolveUnitTitle, type UiLang } from '../lib/unitTitle';
import {
  blockProgressMapKey,
  buildBlockQueue,
  buildOptions,
  buildReviewQueue,
  computeUnitsStatus,
  isBlockKey,
  isBlockStartable,
  type BlockKey,
  type ProgressLite,
  type QueueItem,
  type UnitInput,
  KNOWN_AT_LEVEL,
} from '../lib/learnQueue';

export const learnRouter = Router();

const REVIEW_BATCH_SIZE = 15;
const SESSION_MINUTES_CAP = 20;

const XP_TABLE: Record<string, number> = {
  intro: 0,
  mcq_en2kaa: 2,
  mcq_kaa2en: 2,
  listen_pick: 2,
  fill_blank: 2,
  letter_tiles: 3,
  type_en: 3,
  dictation: 3,
  speak: 3,
};

type WordRow = { id: number; unitId: number; en: string; ipa: string; kaa: string; uz: string | null; example: string; emoji: string };
type AnsweredEntry = { wordId: number; exercise: string; correct: boolean; responseMs: number; newlyKnown: boolean };

/** What actually gets persisted in `LearnSession.items` — includes the
 * server's private answer key (`options`/`correctIndex`) for MCQ-family
 * items, computed once at session-start so it stays stable for the whole
 * session (resume, grading, idempotent replay all read the same values). */
type StoredItem = QueueItem & { options?: string[]; correctIndex?: number };

const MCQ_EXERCISES = new Set(['mcq_en2kaa', 'mcq_kaa2en', 'listen_pick', 'fill_blank']);
// letter_tiles is exact-match only — the tile set is the exact right letters
// plus a few decoys, so there's no keyboard-typo concept to tolerate there.
const TYPO_TOLERANT_EXERCISES = new Set(['type_en', 'dictation']);
const EXACT_TYPING_EXERCISES = new Set(['letter_tiles']);

// The response key stays `kaa` regardless of `lang` — B1 (TASK.md) is what
// eventually gives the client a language-neutral field name plus a
// persisted per-user preference; until then this is the minimal-diff shape
// that keeps every existing (no `?lang=`) caller byte-identical while still
// letting `?lang=uz` swap in the Uzbek text underneath the same key.
function publicWord(w: WordRow, lang: WordLang) {
  return { id: w.id, en: w.en, ipa: w.ipa, kaa: resolveWordText(w, lang), example: w.example, emoji: w.emoji };
}

/** Computes options + the correct answer index for MCQ-family items. This is
 * the answer key — it must never be sent to the client before grading. */
function buildStoredItems(items: QueueItem[], allWords: WordRow[], lang: WordLang): StoredItem[] {
  const byId = new Map(allWords.map((w) => [w.id, w]));
  return items.map((item) => {
    const word = byId.get(item.wordId)!;
    const unitWords = allWords.filter((w) => w.unitId === word.unitId);
    switch (item.exercise) {
      case 'mcq_en2kaa': {
        const { options, correctIndex } = buildOptions(word, unitWords, allWords, (w) => resolveWordText(w, lang));
        return { wordId: item.wordId, exercise: item.exercise, options, correctIndex };
      }
      case 'mcq_kaa2en':
      case 'listen_pick':
      case 'fill_blank': {
        const { options, correctIndex } = buildOptions(word, unitWords, allWords, (w) => w.en);
        return { wordId: item.wordId, exercise: item.exercise, options, correctIndex };
      }
      default:
        return { wordId: item.wordId, exercise: item.exercise };
    }
  });
}

/** Formats stored items for the client: attaches the word payload and keeps
 * `options` (needed to render the choices), but strips `correctIndex` — the
 * server alone knows the answer key until `/answer` grades an attempt. */
function toPublicItems(storedItems: StoredItem[], allWords: WordRow[], lang: WordLang) {
  const byId = new Map(allWords.map((w) => [w.id, w]));
  return storedItems.map((item) => {
    const word = byId.get(item.wordId)!;
    return { wordId: item.wordId, exercise: item.exercise, word: publicWord(word, lang), options: item.options };
  });
}

/** The distinct word ids a session's queue covers, in queue order — what a
 * cleared block records so its completion can be checked against the lesson's
 * membership later (see LearnBlockProgress.wordIds). */
function itemWordIds(items: QueueItem[]): number[] {
  return [...new Set(items.map((i) => i.wordId))];
}

async function fetchUnitsStatus(userId: number, uiLang: UiLang) {
  const units = await prisma.unit.findMany({
    orderBy: { order: 'asc' },
    include: { words: { select: { id: true }, orderBy: { order: 'asc' } } },
  });
  const wordIds = units.flatMap((u) => u.words.map((w) => w.id));
  const progress = await prisma.userWordProgress.findMany({
    where: { userId, wordId: { in: wordIds } },
    select: { wordId: true, level: true, state: true },
  });
  const progressMap = new Map<number, ProgressLite>(progress.map((p) => [p.wordId, { level: p.level, state: p.state }]));

  const blockRows = await prisma.learnBlockProgress.findMany({
    where: { userId },
    select: { unitId: true, lessonIndex: true, block: true, wordIds: true },
  });
  // block -> the word ids it was cleared for, so computeUnitsStatus can tell
  // whether the lesson still contains those words (lib/learnQueue.ts's
  // `stillCoversLesson`).
  const blockProgressMap = new Map<string, Map<BlockKey, number[]>>();
  for (const row of blockRows) {
    const key = blockProgressMapKey(row.unitId, row.lessonIndex);
    if (!isBlockKey(row.block)) continue;
    const blocks = blockProgressMap.get(key) ?? new Map<BlockKey, number[]>();
    blocks.set(row.block, row.wordIds);
    blockProgressMap.set(key, blocks);
  }

  const unitInputs: UnitInput[] = units.map((u) => ({
    id: u.id,
    title: resolveUnitTitle(u, uiLang),
    emoji: u.emoji,
    order: u.order,
    wordIds: u.words.map((w) => w.id),
  }));

  return { statuses: computeUnitsStatus(unitInputs, progressMap, blockProgressMap), progressMap };
}

learnRouter.get('/path', requireAuth, async (req, res, next) => {
  try {
    const uiLang = await getUiLang(req.userId!);
    const { statuses } = await fetchUnitsStatus(req.userId!, uiLang);
    const dueCount = await prisma.userWordProgress.count({
      where: { userId: req.userId!, level: { gte: 1 }, due: { lte: new Date() } },
    });
    const hardCount = await prisma.userWordProgress.count({
      where: { userId: req.userId!, lapses: { gte: 2 }, level: { lte: 4 } },
    });

    res.json({
      dueCount,
      hardCount,
      units: statuses
        .filter((u) => u.wordsCount > 0)
        .map((u) => ({
          id: u.id,
          title: u.title,
          emoji: u.emoji,
          order: u.order,
          wordsCount: u.wordsCount,
          knownCount: u.knownCount,
          lessons: u.lessons,
          complete: u.complete,
          locked: u.locked,
        })),
    });
  } catch (err) {
    next(err);
  }
});

learnRouter.post('/session-start', requireAuth, rateLimit(15, 60_000), async (req, res, next) => {
  try {
    const userId = req.userId!;
    const now = new Date();
    // `?lang=` only affects how words are DISPLAYED (and, for mcq_en2kaa, which
    // language the 4 options are drawn in) — baked into `storedItems` once here
    // and persisted, so a resumed session keeps showing what it started with
    // regardless of the `lang` on a later /session-active call. No real client
    // sends this yet (B1 wires up the switcher); it defaults to `kaa`, today's
    // only behavior.
    const lang = parseWordLang(req.query.lang);
    const uiLang = await getUiLang(userId);
    const { type } = req.body ?? {};
    if (type !== 'lesson' && type !== 'review' && type !== 'hard') throw badRequest("Sessiya túri qáte");

    // Only one session may be in flight at a time — starting a new one abandons
    // whatever was left unfinished, so the student always gets a clean slate.
    //
    // How it is abandoned matters, and it is settled by exactly the same
    // function /session-complete uses. This used to stamp `completedAt` and
    // leave `xpAwarded` at 0, which — because the client's
    // `abandonLearnSession` is local-only and never calls /session-complete —
    // made THIS the ordinary abandon path and silently voided the XP and
    // goal-minutes for answers that had really been graded. A session with no
    // answers at all is still deleted rather than stamped: `completedAt` is
    // not a bookkeeping flag, it is the teacher-facing "last activity" signal
    // (rosterQuery.ts reads any non-null completedAt) and the input to
    // average session duration (metrics.ts subtracts startedAt from it), so
    // stamping an unworked session would let a client looping session-start
    // (15/min) manufacture both from zero work. settleLearnSession does that
    // deletion itself.
    const inFlight = await prisma.learnSession.findMany({ where: { userId, completedAt: null } });
    for (const stale of inFlight) {
      try {
        await settleLearnSession(stale, userId);
      } catch (err) {
        // Crediting a leftover session must never stop the student starting
        // the next one — that would turn a bookkeeping failure into "the app
        // will not open a lesson".
        console.error(`failed to settle abandoned learn session ${stale.id}:`, err);
      }
    }

    if (type === 'lesson') {
      const unitId = Number(req.body?.unitId);
      const lessonIndex = Number(req.body?.lessonIndex);
      const block = req.body?.block;
      if (!unitId || !Number.isInteger(lessonIndex) || lessonIndex < 0) throw badRequest("Sabaq kórsetilmegen");
      if (!isBlockKey(block)) throw badRequest('Blok kórsetilmegen');

      const { statuses } = await fetchUnitsStatus(userId, uiLang);
      const unitStatus = statuses.find((u) => u.id === unitId);
      if (!unitStatus) throw notFound('Tema tabılmadı', 'UNIT_NOT_FOUND');
      if (!isBlockStartable(unitStatus, lessonIndex, block)) throw badRequest('Bul blok ele qulıplanǵan', 'BLOCK_LOCKED');

      const unitWords = await prisma.word.findMany({ where: { unitId }, orderBy: { order: 'asc' } });
      const lessonWordIds = unitWords.slice(lessonIndex * 5, lessonIndex * 5 + 5).map((w) => w.id);
      const isPractice = unitStatus.lessons[lessonIndex].blocks.find((b) => b.key === block)?.done ?? false;

      const items = buildBlockQueue(lessonWordIds, block);
      const allWords = await prisma.word.findMany();
      const storedItems = buildStoredItems(items, allWords, lang);

      const session = await prisma.learnSession.create({
        data: {
          userId,
          type: 'lesson',
          unitId,
          lessonIndex,
          block,
          isPractice,
          items: storedItems as unknown as Prisma.InputJsonValue,
          answered: [],
        },
      });

      res.json({
        sessionId: session.id,
        type: 'lesson',
        unit: { id: unitId, title: unitStatus.title, emoji: unitStatus.emoji },
        items: toPublicItems(storedItems, allWords, lang),
      });
      return;
    }

    if (type === 'hard') {
      // Words the student keeps getting wrong (lapses >= 2), excluding ones
      // that have since climbed back to full mastery (level 5) through
      // repeated correct reviews — lapses never decreases, so the level cap
      // is what lets a "fixed" word actually leave the hard-words pool.
      const hardRows = await prisma.userWordProgress.findMany({
        where: { userId, lapses: { gte: 2 }, level: { lte: 4 } },
        orderBy: [{ lapses: 'desc' }, { due: 'asc' }],
        take: 10,
        select: { wordId: true, level: true, state: true },
      });
      if (hardRows.length < 3) throw badRequest('Qıyın sózler ele joq', 'NO_HARD_WORDS');

      const progressMap = new Map<number, ProgressLite>(hardRows.map((r) => [r.wordId, { level: r.level, state: r.state }]));
      const items = buildReviewQueue(hardRows.map((r) => r.wordId), progressMap);
      const allWords = await prisma.word.findMany();
      const storedItems = buildStoredItems(items, allWords, lang);

      const session = await prisma.learnSession.create({
        data: { userId, type: 'hard', unitId: null, lessonIndex: null, items: storedItems as unknown as Prisma.InputJsonValue, answered: [] },
      });

      res.json({
        sessionId: session.id,
        type: 'hard',
        unit: null,
        items: toPublicItems(storedItems, allWords, lang),
      });
      return;
    }

    // type === 'review'
    const dueRows = await prisma.userWordProgress.findMany({
      where: { userId, due: { lte: now } },
      orderBy: { due: 'asc' },
      take: REVIEW_BATCH_SIZE,
      select: { wordId: true, level: true, state: true },
    });
    if (dueRows.length === 0) throw badRequest('Búgin qaytalaw joq', 'NO_REVIEWS_DUE');

    const progressMap = new Map<number, ProgressLite>(dueRows.map((r) => [r.wordId, { level: r.level, state: r.state }]));
    const items = buildReviewQueue(dueRows.map((r) => r.wordId), progressMap);
    const allWords = await prisma.word.findMany();
    const storedItems = buildStoredItems(items, allWords, lang);

    const session = await prisma.learnSession.create({
      data: { userId, type: 'review', unitId: null, lessonIndex: null, items: storedItems as unknown as Prisma.InputJsonValue, answered: [] },
    });

    res.json({
      sessionId: session.id,
      type: 'review',
      unit: null,
      items: toPublicItems(storedItems, allWords, lang),
    });
  } catch (err) {
    next(err);
  }
});

learnRouter.post('/answer', requireAuth, rateLimit(120, 60_000), async (req, res, next) => {
  try {
    const userId = req.userId!;
    const now = new Date();
    const { sessionId, wordId, exercise, answerIndex, answerText, correct: clientCorrect, responseMs, practice } = req.body ?? {};
    const sessionIdNum = Number(sessionId);
    const wordIdNum = Number(wordId);
    if (!sessionIdNum || !wordIdNum || typeof exercise !== 'string') {
      throw badRequest('Juwap maǵlıwmatları qáte');
    }

    const session = await prisma.learnSession.findUnique({ where: { id: sessionIdNum } });
    if (!session || session.userId !== userId) throw notFound('Sessiya tabılmadı', 'SESSION_NOT_FOUND');
    if (session.completedAt) throw badRequest('Bul sessiya juwmaqlanǵan', 'SESSION_ALREADY_COMPLETED');

    const storedItems = session.items as unknown as StoredItem[];
    const storedItem = storedItems.find((i) => i.wordId === wordIdNum && i.exercise === exercise);
    if (!storedItem) throw badRequest('Bul mashq bul sessiyaǵa tiyisli emes');

    // Grades the attempt on the server — never trusts a client-claimed
    // boolean, except for `speak`, which can't be verified without
    // server-side audio (mic scoring is inherently client-side).
    let correct: boolean;
    let almost = false;
    if (exercise === 'intro') {
      correct = true;
    } else if (MCQ_EXERCISES.has(exercise)) {
      const answerIndexNum = Number(answerIndex);
      if (!Number.isInteger(answerIndexNum)) throw badRequest('Juwap maǵlıwmatları qáte');
      correct = answerIndexNum === storedItem.correctIndex;
    } else if (TYPO_TOLERANT_EXERCISES.has(exercise)) {
      if (typeof answerText !== 'string') throw badRequest('Juwap maǵlıwmatları qáte');
      const word = await prisma.word.findFirst({ where: { id: wordIdNum }, select: { en: true } });
      if (!word) throw notFound('Sóz tabılmadı');
      const graded = gradeTypedAnswer(answerText, word.en);
      correct = graded.correct;
      almost = graded.almost;
    } else if (EXACT_TYPING_EXERCISES.has(exercise)) {
      if (typeof answerText !== 'string') throw badRequest('Juwap maǵlıwmatları qáte');
      const word = await prisma.word.findFirst({ where: { id: wordIdNum }, select: { en: true } });
      if (!word) throw notFound('Sóz tabılmadı');
      correct = answerText.trim().toLowerCase() === word.en.trim().toLowerCase();
    } else if (exercise === 'speak') {
      if (typeof clientCorrect !== 'boolean') throw badRequest('Juwap maǵlıwmatları qáte');
      correct = clientCorrect;
    } else {
      throw badRequest('Bilinbegen mashq túri');
    }

    const answered = session.answered as unknown as AnsweredEntry[];
    const already = answered.find((a) => a.wordId === wordIdNum && a.exercise === exercise);

    // Practice attempts — re-queued repeats after a miss — are graded the
    // same way for immediate UI feedback, but never touch FSRS/mastery or
    // the session's answer log. Only the first real attempt at a
    // (wordId, exercise) pair counts.
    //
    // The `already` guard is load-bearing, not a formality: `practice` is
    // client-supplied and the response hands back `correctIndex` so the UI
    // can highlight the right option, so an unguarded practice branch is an
    // answer-key oracle — probe with `practice: true`, read `correctIndex`,
    // then submit the real answer and be correct every time. The client only
    // ever sets the flag on a re-queued repeat (`isRepeat`,
    // web/src/store/useAppStore.ts), which by definition already has a
    // recorded first attempt, so requiring one closes the oracle without
    // changing the legitimate flow. A `practice: true` with no prior attempt
    // falls through and is recorded as the real attempt it actually is.
    if (practice === true && already) {
      res.json({ correct, correctIndex: storedItem.correctIndex, almost });
      return;
    }

    if (already) {
      // Idempotent replay (e.g. a retried network request) — don't re-run FSRS.
      // This only catches the SEQUENTIAL case: a second request that arrives
      // after the first one's write has landed. Two requests that arrive
      // concurrently both read this same pre-write `session.answered` and
      // both see `already` as undefined — the atomic claim below is what
      // actually decides a single winner for that case.
      const progress = await prisma.userWordProgress.findUnique({ where: { userId_wordId: { userId, wordId: wordIdNum } } });
      res.json({ level: progress?.level ?? 0, due: progress?.due ?? now, correct: already.correct, correctIndex: storedItem.correctIndex, almost });
      return;
    }

    const existing = await prisma.userWordProgress.findUnique({ where: { userId_wordId: { userId, wordId: wordIdNum } } });
    // What this attempt does to the stored row — including the case where the
    // honest answer is "nothing" (`srs === null`, an `intro` replayed on a
    // word that already has history). See lib/srs.ts `nextWordProgress`.
    const { level, known, knownAt, newlyKnown, due, srs } = nextWordProgress(existing, exercise, correct, now, KNOWN_AT_LEVEL);

    const entry: AnsweredEntry = {
      wordId: wordIdNum,
      exercise,
      correct,
      responseMs: Number.isFinite(Number(responseMs)) ? Number(responseMs) : 0,
      newlyKnown,
    };

    // Atomic claim on the answer log, done BEFORE any of the mutations below
    // (FSRS state, counters, quests, skills, activity) rather than after —
    // and via raw SQL rather than the `[...answered, entry]` read-modify-write
    // this used to end with. Two requests racing for the exact same
    // (sessionId, wordId, exercise) both pass the `already` check above
    // (both read the same pre-write `session.answered`), so without this,
    // both would go on to double-apply every side effect below: XP counted
    // twice for one exercise (session-complete sums `answered`), wordsKnownCount
    // and the skill-band counters incremented twice, and a duplicate entry in
    // the session log. Postgres serializes concurrent UPDATEs to the same
    // row, so whichever request's statement runs first "wins" — the loser's
    // `NOT EXISTS` re-evaluates against the now-updated row and correctly
    // finds the entry already there.
    const entryJson = JSON.stringify([entry]);
    const claimedRows = await prisma.$executeRaw`
      UPDATE "LearnSession"
      SET "answered" = "answered" || ${entryJson}::jsonb
      WHERE "id" = ${sessionIdNum}
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements("answered") elem
          WHERE (elem->>'wordId')::int = ${wordIdNum} AND elem->>'exercise' = ${exercise}
        )
    `;

    if (claimedRows === 0) {
      // Lost the race — a concurrent request already recorded this exact
      // attempt. Same response shape as the sequential `already` branch
      // above: everything below (FSRS, counters, quests, skills, activity)
      // was already applied once by the winner, so it must not run again.
      const progress = await prisma.userWordProgress.findUnique({ where: { userId_wordId: { userId, wordId: wordIdNum } } });
      res.json({ level: progress?.level ?? 0, due: progress?.due ?? now, correct, correctIndex: storedItem.correctIndex, almost });
      return;
    }

    // Skipped entirely when `srs` is null: an intro replay leaves the row
    // alone, and writing back what was just read would still bump nothing but
    // is the shape that made the old bug invisible.
    if (srs) {
      await prisma.userWordProgress.upsert({
        where: { userId_wordId: { userId, wordId: wordIdNum } },
        create: {
          userId,
          wordId: wordIdNum,
          level,
          known,
          knownAt,
          state: srs.state,
          due: srs.due,
          stability: srs.stability,
          difficulty: srs.difficulty,
          elapsedDays: srs.elapsedDays,
          scheduledDays: srs.scheduledDays,
          learningSteps: srs.learningSteps,
          reps: srs.reps,
          lapses: srs.lapses,
          lastReview: srs.lastReview,
        },
        update: {
          level,
          known,
          knownAt,
          state: srs.state,
          due: srs.due,
          stability: srs.stability,
          difficulty: srs.difficulty,
          elapsedDays: srs.elapsedDays,
          scheduledDays: srs.scheduledDays,
          learningSteps: srs.learningSteps,
          reps: srs.reps,
          lapses: srs.lapses,
          lastReview: srs.lastReview,
        },
      });
    }

    // Aggregate counters that feed badges (lib/badges.ts). `speakAttemptsCount`
    // is incremented here — at the same non-practice, non-replay chokepoint
    // every other counter uses — rather than from a dedicated endpoint the
    // client calls with its own numbers, so the "Shеshen" badge is earned from
    // real recorded attempts.
    const counters: Prisma.UserUpdateInput = {};
    if (newlyKnown) counters.wordsKnownCount = { increment: 1 };
    if (exercise === 'speak') counters.speakAttemptsCount = { increment: 1 };
    if (Object.keys(counters).length > 0) {
      await prisma.user.update({ where: { id: userId }, data: counters });
    }

    // Daily quest progress — quest ③ (20 correct answers) counts graded,
    // non-intro attempts; quest ② (2 new words) fires on the same mastery
    // crossing that sets `newlyKnown` above.
    if (correct && exercise !== 'intro') {
      await recordCorrectAnswer(userId, now);
    }
    if (newlyKnown) {
      await recordNewWordLearned(userId, now);
    }
    // Skill band scores (nav sidebar) — see server/src/lib/skills.ts. A no-op
    // for exercises that don't map to one of the 4 skills.
    await recordSkillAnswer(userId, exercise, correct);

    // Usage analytics (TASK.md C1) — one upsert per real answer, no new
    // request. activeMs comes straight from the response timing already
    // collected for this event, never a client heartbeat.
    await recordActivity(userId, { answerCount: 1, activeMs: entry.responseMs, newWordCount: newlyKnown ? 1 : 0 }, now);

    res.json({ level, due, correct, correctIndex: storedItem.correctIndex, almost });
  } catch (err) {
    next(err);
  }
});

learnRouter.get('/session-active', requireAuth, async (req, res, next) => {
  try {
    const lang = parseWordLang(req.query.lang);
    const uiLang = await getUiLang(req.userId!);
    const session = await prisma.learnSession.findFirst({
      where: { userId: req.userId!, completedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (!session) {
      res.json({ session: null });
      return;
    }

    const storedItems = session.items as unknown as StoredItem[];
    const allWords = await prisma.word.findMany();
    const unitRow = session.unitId
      ? await prisma.unit.findUnique({ where: { id: session.unitId }, select: { id: true, title: true, titleEn: true, titleUz: true, emoji: true } })
      : null;
    const unit = unitRow ? { id: unitRow.id, title: resolveUnitTitle(unitRow, uiLang), emoji: unitRow.emoji } : null;

    res.json({
      sessionId: session.id,
      type: session.type,
      unit,
      items: toPublicItems(storedItems, allWords, lang),
      answered: session.answered,
    });
  } catch (err) {
    next(err);
  }
});

/** What settling a session produced. `awardedUser` is set only when this call
 * is the one that actually closed the session AND there was real work to pay
 * for — every other outcome (already closed, lost the race, nothing answered)
 * reports the numbers without a second award. */
interface SettledSession {
  xpGained: number;
  correctCount: number;
  itemsTotal: number;
  newWordsLearned: number;
  awardedUser?: ReturnType<typeof serializeUser>;
}

/** Closes one learn session and pays for the work recorded in it.
 *
 * Shared by POST /session-complete and by /session-start's abandon path,
 * because the same answers must pay the same either way. They used not to:
 * /session-start stamped an in-flight session `completedAt` and left
 * `xpAwarded` at its 0 default, and since the client's `abandonLearnSession`
 * is local-only and never calls /session-complete, THAT was the ordinary
 * abandon path, not an edge case. A student who answered four of the five
 * items in a block and then tapped another lesson forfeited every XP and
 * goal-minute for work that had really been done and really been graded —
 * levels, FSRS, quests and skill bands were all applied per answer — and it
 * was unrecoverable, because a later /session-complete for that id took the
 * already-completed branch and reported `xpAwarded` = 0. One function, one
 * set of rules.
 */
async function settleLearnSession(session: LearnSession, userId: number): Promise<SettledSession> {
  const items = session.items as unknown as QueueItem[];
  const answered = session.answered as unknown as AnsweredEntry[];
  const graded = answered.filter((a) => a.exercise !== 'intro');
  const correctCount = graded.filter((a) => a.correct).length;
  const itemsTotal = items.filter((i) => i.exercise !== 'intro').length;
  const newWordsLearned = answered.filter((a) => a.newlyKnown).length;
  const totals = { correctCount, itemsTotal, newWordsLearned };

  // Did the student actually work through this session? No exercise in the
  // app has a skip button and the client only completes once its cursor has
  // passed every item, so a legitimate session has an /answer entry for
  // every stored item. Without this check a client could call
  // session-start → session-complete in a loop and walk the entire learn
  // path — every block ✓, the lesson "complete", the flat bonus, the daily
  // quest and an ActivityDay session — having answered nothing, which would
  // put fabricated numbers in the leaderboard, the teacher roster and the
  // TASK.md C1 metrics alike.
  const answeredKeys = new Set(answered.map((a) => `${a.wordId}:${a.exercise}`));
  const workedThrough = items.every((i) => answeredKeys.has(`${i.wordId}:${i.exercise}`));

  if (session.completedAt) {
    return { xpGained: session.xpAwarded, ...totals };
  }

  // Per-item XP is already derived from real graded answers, so it is 0 for
  // an unworked session on its own. The flat bonuses below are the part that
  // has to be gated explicitly.
  let xpGain = answered.reduce((sum, a) => (a.correct ? sum + (XP_TABLE[a.exercise] ?? 0) : sum), 0);
  if (session.type === 'lesson' && session.isPractice) {
    xpGain = Math.round(xpGain / 2);
  } else if (workedThrough && session.type === 'lesson' && session.block === 'write') {
    // The completion bonus belongs to finishing the whole lesson row, not
    // any single block — 'write' is the last block in BLOCK_ORDER, so
    // completing it means the lesson is done. Earlier blocks (intro
    // especially, which awards 0 XP per item) only earn their per-item XP.
    xpGain += 20;
  } else if (workedThrough && (session.type === 'review' || session.type === 'hard')) {
    xpGain += 10;
  }

  // The intro block is a pure reading step (tap through 5 word cards) —
  // counting it at the same rate as a real retrieval block would credit
  // goal-minutes for near-zero effort. Scaled off `answered`, not `items`,
  // so goal-minutes track work actually done rather than work merely
  // scheduled.
  const minutes =
    answered.length === 0
      ? 0
      : session.type === 'lesson' && session.block === 'intro'
        ? 1
        : Math.min(Math.ceil(answered.length / 2), SESSION_MINUTES_CAP);
  // `answered.length === 0` means not a single item was ever graded — a
  // client could otherwise call session-start -> session-complete in a
  // tight loop with an empty `answered` and, even though xpGain/minutes
  // compute to 0 either way, still (a) trigger awardProgress's daily streak
  // rollover for free and (b) stamp LearnSession.completedAt, which
  // rosterQuery.ts reads directly as the teacher-facing "last activity"
  // signal — fabricating both from zero real work. Gate on real answers,
  // not `workedThrough`, so a legitimately abandoned-partway session still
  // gets credit for what was actually answered.
  const hasRealWork = answered.length > 0;

  // Claim the session atomically before ANY side effect below. The
  // `session.completedAt` check further up is a read-then-write and loses
  // the same race /answer's atomic `answered` claim and quests.ts's
  // conditional updateMany were both hardened against: two concurrent
  // completes for one sessionId both see NULL there and would otherwise
  // both award full XP (flat lesson bonus included), both upsert block
  // progress, and both tick daily quest ①. Only the request that actually
  // flips NULL -> now proceeds. `deleteMany` rather than `delete` on the
  // no-work path for the same reason: a concurrent duplicate would
  // otherwise hit P2025 on the already-deleted row and 500.
  if (hasRealWork) {
    const claimed = await prisma.learnSession.updateMany({
      // Always closed, even when workedThrough is false — leaving it open
      // would let /session-active resume a session the student has already
      // left behind.
      where: { id: session.id, completedAt: null },
      data: { completedAt: new Date(), xpAwarded: xpGain },
    });
    if (claimed.count === 0) {
      // Lost the race — report the winner's numbers, never a second award.
      const done = await prisma.learnSession.findUnique({ where: { id: session.id }, select: { xpAwarded: true } });
      return { xpGained: done?.xpAwarded ?? 0, ...totals };
    }
  } else {
    // No real answers — nothing to credit and nothing worth remembering as
    // activity, so delete rather than stamp a fabricated completedAt.
    // Deleting still frees /session-active to start a fresh session. Whether
    // this call or a concurrent duplicate did the deleting makes no
    // difference to what is reported: zero either way.
    await prisma.learnSession.deleteMany({ where: { id: session.id, completedAt: null } });
    return { xpGained: 0, ...totals };
  }

  if (workedThrough && session.type === 'lesson' && session.block && session.unitId != null && session.lessonIndex != null) {
    await prisma.learnBlockProgress.upsert({
      where: {
        userId_unitId_lessonIndex_block: {
          userId,
          unitId: session.unitId,
          lessonIndex: session.lessonIndex,
          block: session.block,
        },
      },
      create: { userId, unitId: session.unitId, lessonIndex: session.lessonIndex, block: session.block, wordIds: itemWordIds(items) },
      update: { wordIds: itemWordIds(items) },
    });
    // Daily quest ① (3 learn blocks) — every fresh block completion counts,
    // practice replays included (a practice write-block is still real work).
    await recordBlockCompleted(userId);
  }

  const awardedUser = await awardProgress(userId, { minutes, xpGain });

  // Usage analytics (TASK.md C1) — a completed session is the one place we
  // have a genuine session boundary; count it once here. An unworked
  // session is not a session, or DAU and avg-session-duration would count
  // it as one.
  if (workedThrough) {
    await recordActivity(userId, { sessionCount: 1 });
  }

  return { xpGained: xpGain, ...totals, awardedUser };
}

learnRouter.post('/session-complete', requireAuth, rateLimit(15, 60_000), async (req, res, next) => {
  try {
    const userId = req.userId!;
    const sessionIdNum = Number(req.body?.sessionId);
    if (!sessionIdNum) throw badRequest('Sessiya kórsetilmegen');

    const session = await prisma.learnSession.findUnique({ where: { id: sessionIdNum } });
    if (!session || session.userId !== userId) throw notFound('Sessiya tabılmadı', 'SESSION_NOT_FOUND');

    const settled = await settleLearnSession(session, userId);
    const user =
      settled.awardedUser ??
      serializeUser(
        await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { region: true, district: true, school: true } }),
      );

    res.json({
      user,
      xpGained: settled.xpGained,
      correctCount: settled.correctCount,
      itemsTotal: settled.itemsTotal,
      newWordsLearned: settled.newWordsLearned,
    });
  } catch (err) {
    next(err);
  }
});
