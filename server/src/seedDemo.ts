/**
 * TASK.md A3 — judge-ready demo dataset.
 *
 *   npm run seed:demo
 *
 * Creates a demo school in Nukus, a demo teacher (`demo_muǵallim`,
 * password `demo1234`) owning group 5-A/1, and 25 demo students with
 * a deliberately varied distribution (6 strong / 12 average / 5 weak /
 * 2 at-risk-inactive) so the teacher dashboard, leaderboard, and B4's future
 * risk view all have something real to show. The pre-existing `demo`
 * student (server/src/seed.ts) is put in the group too and gets mid-range
 * progress (~unit 4).
 *
 * Every demo username is prefixed `demo_` (except the legacy `demo` account,
 * which server/src/lib/metrics.ts excludes by exact match) — this is the
 * marker every metrics/leaderboard query relies on to exclude this data from
 * anything that feeds the grant application (working agreement #6).
 *
 * PROGRESS IS SIMULATED FROM REAL ROWS, NOT FAKE COUNTERS: this script
 * drives the exact same pure functions the live server uses — FSRS
 * (server/src/lib/srs.ts), the block/lesson structure
 * (server/src/lib/learnQueue.ts), and the same XP_TABLE/completion-bonus
 * constants as server/src/routes/learn.ts (kept in sync by hand, see
 * XP_TABLE below) — to build real UserWordProgress, LearnSession,
 * LearnBlockProgress and DailyQuestProgress rows spread over the last 21
 * days. User.xp/streak/wordsKnownCount/lastActiveDate/goalDoneToday are
 * DERIVED from those rows in Phase B, not set directly.
 *
 * IDEMPOTENT: every insert is skipped if a matching LearnBlockProgress row
 * already exists (Phase A), and the User aggregate fields are recomputed
 * from whatever rows exist (Phase B) — so running this twice leaves the
 * database in the same state. It never touches a non-demo user or deletes
 * anything.
 *
 * Refuses to run against NODE_ENV=production unless
 * SEED_DEMO_CONFIRM_PROD=1 is also set (mirrors seed.ts's
 * SEED_REPLACE_CONTENT guard).
 */
import 'dotenv/config';
import { prisma } from './db';
import { hashPassword } from './lib/auth';
import { initialSrsState, nextLevel, reviewWord, type SrsState } from './lib/srs';
import { BLOCK_ORDER, BLOCK_EXERCISE, chunkLessons, type BlockKey } from './lib/learnQueue';
import { uzDateKey } from './lib/quests';

if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO_CONFIRM_PROD !== '1') {
  console.error('SEED_DEMO_CONFIRM_PROD=1 is required to run seed:demo with NODE_ENV=production — refusing to run.');
  process.exit(1);
}

const DEMO_PASSWORD = 'demo1234';
const KNOWN_AT_LEVEL = 3;
const LESSON_COMPLETE_BONUS = 20;
const REVIEW_HARD_BONUS = 10;

// Must stay in sync with server/src/routes/learn.ts's XP_TABLE — duplicated
// here rather than imported because that file doesn't export it, and this
// script has no business reaching into route internals.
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

type Tier = 'strong' | 'average' | 'weak' | 'at_risk';

interface StudentPlan {
  username: string;
  fullName: string;
  grade: string;
  tier: Tier;
  lessonsFullyDone: number;
  frontierBlocks: number; // extra blocks completed on the lesson right after the fully-done ones
  accuracy: number;
  activeDayOffsets: number[]; // "days ago" from now, may include duplicates in spirit but kept unique
}

// Fixed name list (not randomly generated) so re-runs are visibly the same
// roster, not a re-shuffled one.
const NAMES: { fullName: string; grade: string }[] = [
  { fullName: 'Aybek Dáwletov', grade: '6' },
  { fullName: 'Dilnoza Genjebaeva', grade: '5' },
  { fullName: 'Nurlan Seytzhanov', grade: '6' },
  { fullName: 'Gulzar Beknazarova', grade: '5' },
  { fullName: 'Bahadir Utepbergenov', grade: '6' },
  { fullName: 'Aigerim Sarsenbaeva', grade: '6' },
  { fullName: 'Sardor Xojaniyazov', grade: '5' },
  { fullName: 'Madina Bekmuratova', grade: '6' },
  { fullName: 'Jasur Yusupov', grade: '5' },
  { fullName: 'Kamola Nazarova', grade: '6' },
  { fullName: 'Otabek Dáwletov', grade: '5' },
  { fullName: 'Zarina Genjebaeva', grade: '6' },
  { fullName: 'Sanjar Seytzhanov', grade: '5' },
  { fullName: 'Malika Beknazarova', grade: '6' },
  { fullName: 'Ilhom Utepbergenov', grade: '5' },
  { fullName: 'Feruza Sarsenbaeva', grade: '6' },
  { fullName: 'Rustam Xojaniyazov', grade: '5' },
  { fullName: 'Shahnoza Bekmuratova', grade: '6' },
  { fullName: 'Bekzod Yusupov', grade: '5' },
  { fullName: 'Nodira Nazarova', grade: '6' },
  { fullName: 'Sherzod Dáwletov', grade: '5' },
  { fullName: 'Umida Genjebaeva', grade: '6' },
  { fullName: 'Javlon Seytzhanov', grade: '5' },
  { fullName: 'Perizat Beknazarova', grade: '6' },
  { fullName: 'Nurgul Utepbergenova', grade: '5' },
];

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

/** Spreads `count` active days across the last `window` days, always
 * including day 0 (today) as the most recent one, evenly stepped. */
function recentSpread(count: number, window: number): number[] {
  if (count <= 1) return [0];
  const step = (window - 1) / (count - 1);
  return range(count).map((i) => Math.round(i * step));
}

function buildPlans(): StudentPlan[] {
  const plans: StudentPlan[] = [];
  NAMES.forEach((n, i) => {
    const username = `demo_student${String(i + 1).padStart(2, '0')}`;
    if (i < 6) {
      // strong: 6
      plans.push({
        username,
        fullName: n.fullName,
        grade: n.grade,
        tier: 'strong',
        lessonsFullyDone: 24 + (i % 3) * 2, // 24, 26, 28, 24, 26, 28
        frontierBlocks: 2 + (i % 3),
        accuracy: 0.9,
        activeDayOffsets: range(12 + (i % 4)), // 12-15 consecutive days ending today -> real streak
      });
    } else if (i < 18) {
      // average: 12
      const j = i - 6;
      plans.push({
        username,
        fullName: n.fullName,
        grade: n.grade,
        tier: 'average',
        lessonsFullyDone: 6 + (j % 6), // 6..11
        frontierBlocks: 1 + (j % 3),
        accuracy: 0.75,
        // scattered across 21 days, last activity 0-3 days ago
        activeDayOffsets: recentSpread(6 + (j % 4), 21).map((d) => Math.min(d + (j % 3), 20)),
      });
    } else if (i < 23) {
      // weak: 5
      const j = i - 18;
      plans.push({
        username,
        fullName: n.fullName,
        grade: n.grade,
        tier: 'weak',
        lessonsFullyDone: 2 + (j % 2),
        frontierBlocks: 1,
        accuracy: 0.55,
        // last activity 3-6 days ago, only a handful of sessions
        activeDayOffsets: [3 + j, 5 + j, 7 + j].filter((d) => d <= 8),
      });
    } else {
      // at-risk: 2 — last activity 9+ days ago, minimal progress
      const j = i - 23;
      plans.push({
        username,
        fullName: n.fullName,
        grade: n.grade,
        tier: 'at_risk',
        lessonsFullyDone: 1,
        frontierBlocks: 0,
        accuracy: 0.6,
        activeDayOffsets: [10 + j * 3, 11 + j * 3],
      });
    }
  });
  // A plain `demo_student` beside demo_teacher and demo_admin: a visitor
  // handed one of the three should be able to guess the others, and
  // `demo_student07` is not guessable. Mid-range on purpose — a demo account
  // with a perfect record teaches the visitor nothing about the product.
  plans.push({
    username: 'demo_student',
    fullName: 'Nurgeldi Sarsenbaev',
    grade: '5',
    tier: 'average',
    lessonsFullyDone: 10,
    frontierBlocks: 3,
    accuracy: 0.82,
    activeDayOffsets: range(9),
  });

  return plans;
}

interface WordState {
  level: number;
  srs: SrsState;
  known: boolean;
  knownAt: Date | null;
}

async function loadWordState(userId: number, wordId: number, cache: Map<number, WordState>): Promise<WordState | null> {
  if (cache.has(wordId)) return cache.get(wordId)!;
  const row = await prisma.userWordProgress.findUnique({ where: { userId_wordId: { userId, wordId } } });
  if (!row) return null;
  const state: WordState = {
    level: row.level,
    known: row.known,
    knownAt: row.knownAt,
    srs: {
      state: row.state,
      due: row.due,
      stability: row.stability,
      difficulty: row.difficulty,
      elapsedDays: row.elapsedDays,
      scheduledDays: row.scheduledDays,
      learningSteps: row.learningSteps,
      reps: row.reps,
      lapses: row.lapses,
      lastReview: row.lastReview,
    },
  };
  cache.set(wordId, state);
  return state;
}

/** `slot` (0-5) keeps a lesson's 6 blocks strictly increasing in wall-clock
 * time on their shared day — FSRS requires reviews to arrive in
 * non-decreasing order, so same-day blocks can't be independently jittered. */
function dayTimestamp(daysAgo: number, slot: number): Date {
  const now = new Date();
  const base = new Date(now.getTime() - Math.round(daysAgo) * 24 * 60 * 60 * 1000);
  base.setHours(15 + slot, 5 + Math.floor(Math.random() * 40), 0, 0);
  return base;
}

/** Simulates one student's lesson history. Idempotent: skips any
 * (unit, lesson, block) that already has a LearnBlockProgress row. Returns
 * nothing — all state lands in the DB; Phase B re-derives aggregates. */
async function simulateStudent(
  userId: number,
  plan: StudentPlan,
  lessons: { unitId: number; lessonIndex: number; wordIds: number[] }[],
): Promise<void> {
  const wordStateCache = new Map<number, WordState>();
  const totalLessonsToPlay = Math.min(plan.lessonsFullyDone + (plan.frontierBlocks > 0 ? 1 : 0), lessons.length);
  if (totalLessonsToPlay === 0) return;

  // Assign each planned lesson to one of the student's active days, oldest
  // lesson -> oldest day, most recent lesson -> most recent day, so the
  // learn path progresses forward in time the way a real student's would.
  const days = [...plan.activeDayOffsets].sort((a, b) => b - a); // oldest (largest offset) first
  const dayForLessonIndex = (li: number): number => {
    if (days.length === 0) return 0;
    const idx = Math.min(Math.floor((li / totalLessonsToPlay) * days.length), days.length - 1);
    return days[idx];
  };

  const now = Date.now();
  let floorDaysAgo = Infinity; // never let a later lesson be scheduled before an earlier one

  for (let li = 0; li < totalLessonsToPlay; li++) {
    const lesson = lessons[li];
    const isFrontier = li === plan.lessonsFullyDone;
    const blocksToPlay: BlockKey[] = isFrontier ? BLOCK_ORDER.slice(0, plan.frontierBlocks) : BLOCK_ORDER;
    if (blocksToPlay.length === 0) continue;
    let daysAgo = dayForLessonIndex(li);

    // Guard against FSRS's monotonic-time requirement: a lesson's words may
    // already carry real progress from before this script ever ran (e.g.
    // the pre-existing `demo` account) — never schedule this lesson's
    // reviews earlier than any of its words' existing lastReview, and never
    // earlier than a previous lesson in this same run.
    for (const wordId of lesson.wordIds) {
      const existing = await loadWordState(userId, wordId, wordStateCache);
      if (existing?.srs.lastReview) {
        const existingDaysAgo = (now - existing.srs.lastReview.getTime()) / (24 * 60 * 60 * 1000);
        daysAgo = Math.min(daysAgo, Math.max(0, existingDaysAgo - 0.01));
      }
    }
    daysAgo = Math.min(daysAgo, floorDaysAgo);
    floorDaysAgo = daysAgo;

    for (const block of blocksToPlay) {
      const already = await prisma.learnBlockProgress.findUnique({
        where: {
          userId_unitId_lessonIndex_block: { userId, unitId: lesson.unitId, lessonIndex: lesson.lessonIndex, block },
        },
      });
      if (already) continue; // idempotent skip

      const exercise = BLOCK_EXERCISE[block];
      const completedAt = dayTimestamp(daysAgo, BLOCK_ORDER.indexOf(block));
      const answered: { wordId: number; exercise: string; correct: boolean; responseMs: number; newlyKnown: boolean }[] = [];
      let xpGain = 0;

      for (const wordId of lesson.wordIds) {
        const existing = await loadWordState(userId, wordId, wordStateCache);
        const correct = block === 'intro' ? true : Math.random() < plan.accuracy;

        let level: number;
        let srs: SrsState;
        if (block === 'intro' || !existing) {
          level = 1;
          srs = initialSrsState(completedAt);
        } else {
          level = nextLevel(existing.level, correct);
          srs = reviewWord(existing.srs, correct, completedAt);
        }

        let known = existing?.known ?? false;
        let knownAt = existing?.knownAt ?? null;
        let newlyKnown = false;
        if (!known && level >= KNOWN_AT_LEVEL) {
          known = true;
          knownAt = completedAt;
          newlyKnown = true;
        }

        const newState: WordState = { level, srs, known, knownAt };
        wordStateCache.set(wordId, newState);

        await prisma.userWordProgress.upsert({
          where: { userId_wordId: { userId, wordId } },
          create: {
            userId,
            wordId,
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

        if (correct) xpGain += XP_TABLE[exercise] ?? 0;
        answered.push({ wordId, exercise, correct, responseMs: 1200 + Math.floor(Math.random() * 2500), newlyKnown });
      }

      if (block === 'write') xpGain += LESSON_COMPLETE_BONUS;

      await prisma.learnSession.create({
        data: {
          userId,
          type: 'lesson',
          unitId: lesson.unitId,
          lessonIndex: lesson.lessonIndex,
          block,
          isPractice: false,
          items: lesson.wordIds.map((wordId) => ({ wordId, exercise })),
          answered,
          startedAt: completedAt,
          completedAt,
          xpAwarded: xpGain,
        },
      });

      await prisma.learnBlockProgress.create({
        // Same word ids the session was built from, so the demo's cleared
        // blocks are checkable against their lesson exactly like a real
        // student's (see LearnBlockProgress.wordIds).
        data: { userId, unitId: lesson.unitId, lessonIndex: lesson.lessonIndex, block, wordIds: lesson.wordIds, completedAt },
      });
    }
  }

  // A handful of review sessions for students with enough mastered words,
  // so review/hard-mode isn't a feature only ever exercised by real users.
  if (plan.tier === 'strong' || plan.tier === 'average') {
    const reviewDay = Math.max(0, floorDaysAgo === Infinity ? 0 : floorDaysAgo - 1);
    const reviewCompletedAt = dayTimestamp(reviewDay, 0);
    const alreadyReview = await prisma.learnSession.findFirst({
      where: { userId, type: 'review', completedAt: { not: null } },
    });
    if (!alreadyReview) {
      const knownWordIds = [...wordStateCache.entries()].filter(([, s]) => s.known).map(([id]) => id);
      const reviewWords = knownWordIds.slice(0, 8);
      if (reviewWords.length >= 3) {
        const answered = reviewWords.map((wordId) => ({
          wordId,
          exercise: 'mcq_kaa2en',
          correct: Math.random() < plan.accuracy,
          responseMs: 1000 + Math.floor(Math.random() * 2000),
          newlyKnown: false,
        }));
        const xpGain = answered.filter((a) => a.correct).length * (XP_TABLE.mcq_kaa2en ?? 2) + REVIEW_HARD_BONUS;
        await prisma.learnSession.create({
          data: {
            userId,
            type: 'review',
            isPractice: false,
            items: reviewWords.map((wordId) => ({ wordId, exercise: 'mcq_kaa2en' })),
            answered,
            startedAt: reviewCompletedAt,
            completedAt: reviewCompletedAt,
            xpAwarded: xpGain,
          },
        });
      }
    }
  }
}

/** Phase B: recomputes User.xp / streak / wordsKnownCount / lastActiveDate /
 * goalDoneToday purely from this user's LearnSession/UserWordProgress rows,
 * and rebuilds DailyQuestProgress from the same sessions. Safe to re-run —
 * always converges to the same numbers for the same underlying rows. */
async function deriveAggregates(userId: number): Promise<void> {
  const sessions = await prisma.learnSession.findMany({
    where: { userId, completedAt: { not: null } },
    select: { completedAt: true, xpAwarded: true, answered: true },
  });

  const xpFromSessions = sessions.reduce((sum, s) => sum + s.xpAwarded, 0);
  const wordsKnownCount = await prisma.userWordProgress.count({ where: { userId, known: true } });

  // --- streak: longest run of consecutive UZ-calendar-days with activity,
  // ending at the most recent active day (mirrors awardProgress's lazy
  // same-day/yesterday rollover, computed once here instead of replayed
  // live for each historical day). ---
  const activeDayKeys = new Set(sessions.map((s) => uzDateKey(s.completedAt!)));
  let lastActiveDate: Date | null = null;
  for (const s of sessions) {
    if (!lastActiveDate || s.completedAt! > lastActiveDate) lastActiveDate = s.completedAt!;
  }
  let streak = 0;
  if (lastActiveDate) {
    streak = 1;
    let cursor = lastActiveDate;
    for (;;) {
      const prevDay = new Date(cursor.getTime() - 24 * 60 * 60 * 1000);
      if (activeDayKeys.has(uzDateKey(prevDay))) {
        streak++;
        cursor = prevDay;
      } else {
        break;
      }
    }
  }

  // --- daily quests, derived per UZ day from the same sessions ---
  const byDay = new Map<string, { blocks: number; correct: number; newWords: number }>();
  for (const s of sessions) {
    const dateKey = uzDateKey(s.completedAt!);
    const bucket = byDay.get(dateKey) ?? { blocks: 0, correct: 0, newWords: 0 };
    bucket.blocks += 1;
    const answered = s.answered as unknown as { exercise: string; correct: boolean; newlyKnown: boolean }[];
    for (const a of answered) {
      if (a.exercise !== 'intro' && a.correct) bucket.correct += 1;
      if (a.newlyKnown) bucket.newWords += 1;
    }
    byDay.set(dateKey, bucket);
  }

  let questBonusXp = 0;
  for (const [dateKey, counts] of byDay) {
    const blocksClaimed = counts.blocks >= 3;
    const newWordsClaimed = counts.newWords >= 2;
    const correctClaimed = counts.correct >= 20;
    if (blocksClaimed) questBonusXp += 10;
    if (newWordsClaimed) questBonusXp += 10;
    if (correctClaimed) questBonusXp += 15;
    await prisma.dailyQuestProgress.upsert({
      where: { userId_dateKey: { userId, dateKey } },
      create: {
        userId,
        dateKey,
        blocksCount: counts.blocks,
        newWordsCount: counts.newWords,
        correctCount: counts.correct,
        blocksClaimed,
        newWordsClaimed,
        correctClaimed,
      },
      update: {
        blocksCount: counts.blocks,
        newWordsCount: counts.newWords,
        correctCount: counts.correct,
        blocksClaimed,
        newWordsClaimed,
        correctClaimed,
      },
    });
  }

  const todayKey = uzDateKey(new Date());
  const todayCounts = byDay.get(todayKey);
  const goalDoneToday = todayCounts ? Math.min(todayCounts.blocks * 4, 300) : 0;

  await prisma.user.update({
    where: { id: userId },
    data: {
      xp: xpFromSessions + questBonusXp,
      streak,
      wordsKnownCount,
      lastActiveDate,
      goalDoneToday,
    },
  });
}

async function ensureDemoUser(
  username: string,
  fullName: string,
  grade: string,
  role: 'student' | 'teacher' | 'administrator',
  schoolId: number,
  regionId: number,
  districtId: number,
): Promise<number> {
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) return existing.id;
  const created = await prisma.user.create({
    data: {
      username,
      passwordHash: await hashPassword(DEMO_PASSWORD),
      fullName,
      grade,
      role,
      regionId,
      districtId,
      schoolId,
    },
  });
  return created.id;
}

async function main() {
  console.log('Seeding demo dataset (TASK.md A3)...');

  const region = await prisma.region.findUniqueOrThrow({ where: { name: "Qoraqalpog'iston Respublikasi" } });
  const district = await prisma.district.findFirstOrThrow({ where: { regionId: region.id, name: 'Chimboy tumani' } });

  // Its own school rather than one of the numbered real ones: a visitor
  // exploring the demo must never be looking at a name that belongs to an
  // actual school, and the unnumbered name says plainly what it is.
  const school = await prisma.school.upsert({
    where: { districtId_name: { districtId: district.id, name: 'Demo maktab' } },
    update: {},
    create: { districtId: district.id, name: 'Demo maktab' },
  });

  console.log(`Demo school: ${region.name} / ${district.name} / ${school.name}`);

  // Usernames a visitor can type. The teacher account used to be
  // `demo_muǵallim`, which is unreachable on a keyboard that has no ǵ — the
  // one thing a demo login must never be.
  const teacherId = await ensureDemoUser('demo_teacher', 'Aysulıw Bekmuratova', '—', 'teacher', school.id, region.id, district.id);
  // In case this account pre-existed from a partial run with the wrong role.
  await prisma.user.update({ where: { id: teacherId }, data: { role: 'teacher' } });

  // The administration panel is the layer schools pay for, and until now no
  // demo account could open it: a visitor saw the student app and concluded
  // the rest did not exist.
  const adminId = await ensureDemoUser('demo_admin', 'Guljahan Reymova', '—', 'administrator', school.id, region.id, district.id);
  await prisma.user.update({ where: { id: adminId }, data: { role: 'administrator' } });

  // The demo group's identity, in the (grade, letter, groupNumber) shape a
  // group has had since docs/admin-panel-spec.md §2 — "5-A klass" as a stored
  // name is gone, and the display label is composed in the client.
  const demoGroup = { grade: '5', letter: 'A', groupNumber: 1 };
  let cls = await prisma.class.findFirst({ where: { schoolId: school.id, ...demoGroup } });
  if (!cls) {
    cls = await prisma.class.create({ data: { ...demoGroup, teacherId, schoolId: school.id } });
    console.log('Created group 5-A (1)');
  } else {
    console.log('Group 5-A (1) already exists');
  }

  // --- lesson map, shared by every student ---
  const units = await prisma.unit.findMany({
    orderBy: { order: 'asc' },
    include: { words: { orderBy: { order: 'asc' }, select: { id: true } } },
  });
  const lessons: { unitId: number; lessonIndex: number; wordIds: number[] }[] = [];
  for (const unit of units) {
    const chunks = chunkLessons(unit.words.map((w) => w.id));
    chunks.forEach((wordIds, lessonIndex) => lessons.push({ unitId: unit.id, lessonIndex, wordIds }));
  }
  if (lessons.length === 0) {
    console.error('No units/words found — run `npm run seed` (and seed:replace-content once) before seed:demo.');
    process.exit(1);
  }

  const plans = buildPlans();
  const studentIds: number[] = [];

  for (const plan of plans) {
    const userId = await ensureDemoUser(plan.username, plan.fullName, plan.grade, 'student', school.id, region.id, district.id);
    studentIds.push(userId);
    await simulateStudent(userId, plan, lessons);
    await deriveAggregates(userId);
    const member = await prisma.classMember.findUnique({ where: { classId_userId: { classId: cls.id, userId } } });
    if (!member) await prisma.classMember.create({ data: { classId: cls.id, userId } });
    console.log(`  ${plan.username.padEnd(16)} (${plan.tier.padEnd(8)}) — ${plan.fullName}`);
  }

  // --- the pre-existing `demo` student: joins the class, gets mid-range
  // (~unit 4) progress on top of whatever it already has. ---
  const demoUser = await prisma.user.findUnique({ where: { username: 'demo' } });
  if (demoUser) {
    // It predates the demo school and still carried whichever real school it
    // was registered under, so it sat in the demo group while its profile
    // named a different school. Move it, so nothing in the demo contradicts
    // anything else in the demo.
    await prisma.user.update({
      where: { id: demoUser.id },
      data: { schoolId: school.id, districtId: district.id, regionId: region.id },
    });
    const demoPlan: StudentPlan = {
      username: 'demo',
      fullName: demoUser.fullName,
      grade: demoUser.grade,
      tier: 'average',
      lessonsFullyDone: 8, // units 1-4, 2 lessons each
      frontierBlocks: 2,
      accuracy: 0.8,
      activeDayOffsets: recentSpread(6, 14),
    };
    await simulateStudent(demoUser.id, demoPlan, lessons);
    await deriveAggregates(demoUser.id);
    const member = await prisma.classMember.findUnique({ where: { classId_userId: { classId: cls.id, userId: demoUser.id } } });
    if (!member) await prisma.classMember.create({ data: { classId: cls.id, userId: demoUser.id } });
    console.log(`  demo (existing, topped up to ~unit 4) — ${demoUser.fullName}`);
  }

  console.log(`
Demo dataset ready.
  Student:        demo_student  / ${DEMO_PASSWORD}
  Teacher:        demo_teacher  / ${DEMO_PASSWORD}
  Administrator:  demo_admin    / ${DEMO_PASSWORD}

  Also present:   demo_student01..25 and the legacy demo account, same
                  password, so the teacher and administration dashboards show a
                  real cohort rather than a single row.
  School:         Chimboy tumani / Demo maktab
  Group:          5-A, guruh 1

Run "npm run backfill:activity" next so GET /api/admin/metrics reflects this
history too (it only backfills days that don't already have a live
ActivityDay row, so it's safe to run after this every time).
`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
