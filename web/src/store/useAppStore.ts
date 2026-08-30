import { create } from 'zustand';
import { api, ApiError, getToken, setToken } from '../lib/api';
import i18nInstance, { isSupportedLang, setLang, type SupportedLang } from '../i18n';
import {
  completeLearnSession as apiCompleteLearnSession,
  getActiveLearnSession,
  getLearnPath,
  postLearnAnswer,
  startHardSession,
  startLessonSession,
  startReviewSession,
} from '../lib/learnApi';
import { getTodayQuests } from '../lib/questsApi';
import { gradeOffline } from '../lib/offlineGrade';
import { clearOfflineQueue, enqueueOfflineAnswer } from '../lib/offlineQueue';
import { clearPerUserApiCaches } from '../lib/apiCache';
import { joinClass as apiJoinClass } from '../lib/classesApi';
import type {
  ApiBadge,
  ApiUnit,
  ApiUser,
  ApiWord,
  AuthResponse,
  BattleOpponent,
  BattleServerMessage,
  BattleTopic,
  BattleWordStatus,
  BlockKey,
  DailyQuest,
  LearnAnswerPayload,
  LeaderboardResponse,
  LeaderboardScope,
  LearnPathResponse,
  LearnQueueItem,
  LearnSessionUnit,
  LearnSummaryResponse,
  LocationsResponse,
  SkillBands,
  SkillsProgress,
  ApiTopicDetail,
  ApiTopicSummary,
  TopicAnswerResult,
  TopicCompleteResponse,
  UnitWordsResponse,
} from '../types/api';

/** `grade` is the student's school year. It is stored on the User row and is
 * what the admin metrics screen's per-grade breakdown counts, so it has to be
 * asked for rather than assumed — signup used to hardcode every account to
 * grade 5, which made that breakdown meaningless for real users. */
export const SIGNUP_GRADES = ['5', '6'] as const;
export type SignupGrade = (typeof SIGNUP_GRADES)[number];

interface SignupForm {
  fullName: string;
  username: string;
  password: string;
  grade: SignupGrade;
  regionId: number | null;
  districtId: number | null;
  schoolId: number | null;
}

interface SettingsToggles {
  mic: boolean;
  sfx: boolean;
  head: boolean;
  notify: boolean;
}

type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

/** The unit Learn/Dashboard should point a student at: the first not-yet-complete
 * unit that actually has words, falling back to the first playable unit if every
 * unit is already 100% known. */
export function pickTargetUnit(units: ApiUnit[]): ApiUnit | undefined {
  const playable = units.filter((u) => u.wordsCount > 0);
  return playable.find((u) => u.pct < 100) ?? playable[0];
}

export interface LearnSessionState {
  sessionId: number;
  type: 'lesson' | 'review' | 'hard';
  unit: LearnSessionUnit | null;
  queue: (LearnQueueItem & { isRepeat?: boolean })[];
  cursor: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  correctCount: number;
  /** Bumped every time hearts would drop to 0 (and get refilled to 1) — the
   * session screen watches this to fire the "Itibarlıraq bolıń!" toast once. */
  heartsEmptyTick: number;
  status: 'active' | 'summary';
  summary: LearnSummaryResponse | null;
}

/** One graded attempt, kept so the session screen can show inline feedback and
 * the summary can be rebuilt without re-asking the server. */
export interface TopicExerciseResult {
  exerciseId: string;
  correct: boolean;
  expected?: string;
  almost?: boolean;
}

/** Local-first session state for "Taza tema úyreniw": the fetched topic, a
 * cursor over its exercises, the per-exercise verdicts and a running score.
 * Unlike LearnSessionState there are no hearts, no combo and no FSRS — this is
 * a straight linear pass through a fixed exercise list. */
export interface TopicSessionState {
  unit: number;
  detail: ApiTopicDetail;
  /** 'intro' = the ungraded grammar/pronunciation card shown before exercise 1. */
  stage: 'intro' | 'exercises' | 'summary';
  cursor: number;
  results: TopicExerciseResult[];
  correctCount: number;
  xpAwarded: number;
  completing: boolean;
}

interface AppState {
  authStatus: AuthStatus;
  userId: number | null;
  studentName: string;
  role: 'student' | 'teacher' | 'administrator';
  uiLang: SupportedLang;
  region: string;
  district: string;
  school: string;
  goalMin: number;
  goalDone: number;
  streak: number;
  streakActiveToday: boolean;
  xp: number;
  wordsKnownCount: number;
  battleWins: number;
  skills: SkillBands;
  skillsProgress: SkillsProgress;

  signupForm: SignupForm;
  setSignupField: <K extends keyof SignupForm>(field: K, value: SignupForm[K]) => void;

  locations: LocationsResponse | null;
  loadLocations: () => Promise<void>;

  loadSession: () => Promise<void>;
  login: (username: string, password: string, remember?: boolean) => Promise<void>;
  signup: () => Promise<void>;
  logout: () => void;

  // Units (Lessons)
  units: ApiUnit[] | null;
  loadUnits: () => Promise<void>;

  // Active unit (used by Lessons, Games, and the search in Topbar)
  currentUnitId: number | null;
  currentUnitTitle: string;
  currentUnitWords: ApiWord[];
  loadingUnitWords: boolean;
  loadUnitWords: (unitId: number) => Promise<void>;
  ensureCurrentUnit: () => Promise<void>;

  // Learn (FSRS-based path + session)
  learnPath: LearnPathResponse | null;
  loadLearnPath: () => Promise<void>;
  learnSession: LearnSessionState | null;
  startLearnSession: (
    args: { type: 'lesson'; unitId: number; lessonIndex: number; block: BlockKey } | { type: 'review' } | { type: 'hard' },
  ) => Promise<void>;
  resumeLearnSession: () => Promise<boolean>;
  /** Submits an attempt for grading and returns the server's verdict
   * immediately, so the exercise component can show feedback. The queue
   * only advances (hearts/combo/cursor, possibly completing the session)
   * after `revealDelayMs` — long enough for the component to display that
   * feedback before the next exercise mounts. */
  answerCurrent: (
    payload: LearnAnswerPayload,
    responseMs: number,
    revealDelayMs: number,
  ) => Promise<{ correct: boolean; correctIndex?: number; almost?: boolean }>;
  completeLearnSession: () => Promise<LearnSummaryResponse>;
  abandonLearnSession: () => void;

  // Taza tema úyreniw (grammar/pronunciation topics, filtered to the
  // student's own grade server-side)
  topics: ApiTopicSummary[] | null;
  loadTopics: () => Promise<void>;
  topicSession: TopicSessionState | null;
  startTopic: (unit: number) => Promise<void>;
  /** Submits one attempt for server-side grading, records the verdict and
   * advances the cursor. Returns the verdict so the exercise component can
   * show its own inline feedback. */
  answerTopicExercise: (exerciseId: string, response: unknown) => Promise<TopicAnswerResult>;
  /** Moves the session forward one step: intro card → first exercise, then
   * exercise → next exercise. Called by the session screen after it has
   * displayed the feedback for the attempt just graded. Returns true when the
   * last exercise has been passed, so the caller knows to run `completeTopic`. */
  advanceTopic: () => boolean;
  completeTopic: () => Promise<void>;
  resetTopicSession: () => void;

  // Daily quests
  dailyQuests: DailyQuest[] | null;
  loadDailyQuests: () => Promise<void>;

  // Battle (WebSocket-driven) — two players race to type valid words from a
  // shared, randomly-picked topic (Unit) within one timed round.
  battleStatus: 'idle' | 'queueing' | 'room-waiting' | 'matched' | 'playing' | 'ended';
  battleOpponent: BattleOpponent | null;
  battleTopic: BattleTopic | null;
  battleTotalWords: number;
  battleDeadline: number | null;
  battleMyScore: number;
  battleOppScore: number;
  battleYourWords: string[];
  battleLastResult: { word: string; status: BattleWordStatus } | null;
  battleOppWords: string[];
  battleAllWords: string[];
  battleWinnerId: number | null;
  battleXpAwarded: number;
  battleRoomCode: string | null;
  battleRoomError: 'not_found' | 'full' | null;
  battleApplyMessage: (msg: BattleServerMessage) => void;
  battleSetQueueing: () => void;
  battleSetRoomWaiting: () => void;
  battleClearRoomError: () => void;
  battleReset: () => void;

  // Leaders
  leaderScope: LeaderboardScope;
  leaderboard: LeaderboardResponse | null;
  loadLeaderboard: (scope?: LeaderboardScope) => Promise<void>;
  setLeaderScope: (scope: LeaderboardScope) => void;

  // Badges
  badges: ApiBadge[] | null;
  loadBadges: () => Promise<void>;

  // Settings
  settings: SettingsToggles;
  toggleSetting: (key: keyof SettingsToggles) => Promise<void>;
  setGoalMin: (min: number) => Promise<void>;
  joinClass: (code: string) => Promise<string>;
  // TASK.md B1 — switches the UI language immediately (client-side), and
  // persists it server-side for a logged-in user so it follows the account
  // across devices. Safe to call while logged out (e.g. from the landing
  // page or login screen) — it just skips the server half then.
  setUiLang: (lang: SupportedLang) => Promise<void>;
}

const emptySignupForm: SignupForm = {
  fullName: '',
  username: '',
  password: '',
  grade: '5',
  regionId: null,
  districtId: null,
  schoolId: null,
};

const emptySkills: SkillBands = { listening: null, reading: null, writing: null, speaking: null };
const emptySkillsProgress: SkillsProgress = {
  listening: { correct: 0, total: 0 },
  reading: { correct: 0, total: 0 },
  writing: { correct: 0, total: 0 },
  speaking: { correct: 0, total: 0 },
};

/** Applying a user record also snaps the client's UI language to the
 * account's saved preference — the point of persisting it server-side (B1)
 * is that it follows the account across devices/browsers, so a stored
 * preference always wins over whatever was previously showing. Only actually
 * switches (and touches localStorage) when it's a real change. */
function userToFields(user: ApiUser) {
  if (isSupportedLang(user.uiLang) && i18nInstance.language !== user.uiLang) {
    setLang(user.uiLang);
  }
  return {
    userId: user.id,
    studentName: user.fullName.split(' ')[0] || user.username,
    role: user.role,
    uiLang: isSupportedLang(user.uiLang) ? user.uiLang : 'kaa',
    region: user.region,
    district: user.district,
    school: user.school,
    goalMin: user.goalMin,
    goalDone: user.goalDoneToday,
    streak: user.streak,
    streakActiveToday: user.streakActiveToday,
    xp: user.xp,
    wordsKnownCount: user.wordsKnownCount,
    battleWins: user.battleWins,
    skills: user.skills,
    skillsProgress: user.skillsProgress,
    settings: user.settings,
  };
}

export const useAppStore = create<AppState>((set, get) => {
  /** Applies a background progress-sync response, or degrades gracefully:
   * logs out on an expired session, otherwise leaves the optimistic local
   * state in place and logs the failure (the next successful sync reconciles it). */
  async function syncUser(request: Promise<{ user: ApiUser }>) {
    try {
      const { user } = await request;
      set(userToFields(user));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        get().logout();
      } else {
        console.error('Progress sync failed:', err);
      }
    }
  }

  /** Applies hearts/combo/cursor effects for an already-graded attempt and
   * advances the queue — called after a delay so the exercise component has
   * time to show feedback with the grading result first. `cursorAtAnswer`
   * guards against a stale timer firing after the session moved on (e.g. the
   * user exited) or, defensively, firing twice for the same item. */
  async function advanceLearnQueue(cursorAtAnswer: number, item: LearnSessionState['queue'][number], correct: boolean) {
    const session = get().learnSession;
    if (!session || session.status !== 'active' || session.cursor !== cursorAtAnswer) return;

    let hearts = session.hearts;
    let combo = session.combo;
    let correctCount = session.correctCount;
    let heartsEmptyTick = session.heartsEmptyTick;

    if (correct) {
      combo += 1;
      if (!item.isRepeat && item.exercise !== 'intro') correctCount += 1;
    } else {
      combo = 0;
      hearts = Math.max(hearts - 1, 0);
      if (hearts === 0) {
        hearts = 1;
        heartsEmptyTick += 1;
      }
    }

    let queue = session.queue;
    if (!correct) {
      const insertAt = Math.min(session.cursor + 3, queue.length);
      queue = [...queue.slice(0, insertAt), { ...item, isRepeat: true }, ...queue.slice(insertAt)];
    }

    const cursor = session.cursor + 1;
    const finished = cursor >= queue.length;

    set({
      learnSession: {
        ...session,
        queue,
        cursor,
        hearts,
        combo,
        correctCount,
        heartsEmptyTick,
        status: finished ? 'summary' : 'active',
      },
    });

    if (finished) await get().completeLearnSession();
  }

  return {
  authStatus: 'idle',
  userId: null,
  studentName: '',
  role: 'student',
  uiLang: (isSupportedLang(i18nInstance.language) ? i18nInstance.language : 'kaa') as SupportedLang,
  region: '',
  district: '',
  school: '',
  grade: '5',
  goalMin: 30,
  goalDone: 0,
  streak: 0,
  streakActiveToday: false,
  xp: 0,
  wordsKnownCount: 0,
  battleWins: 0,
  skills: emptySkills,
  skillsProgress: emptySkillsProgress,

  signupForm: emptySignupForm,
  setSignupField: (field, value) =>
    set((s) => {
      const next = { ...s.signupForm, [field]: value };
      if (field === 'regionId') {
        next.districtId = null;
        next.schoolId = null;
      }
      if (field === 'districtId') {
        next.schoolId = null;
      }
      return { signupForm: next };
    }),

  locations: null,
  loadLocations: async () => {
    if (get().locations) return;
    const data = await api.get<LocationsResponse>('/api/locations');
    set({ locations: data });
  },

  loadSession: async () => {
    const token = getToken();
    if (!token) {
      set({ authStatus: 'unauthenticated' });
      return;
    }
    set({ authStatus: 'loading' });
    try {
      const { user } = await api.get<{ user: ApiUser }>('/api/auth/me');
      set({ ...userToFields(user), authStatus: 'authenticated' });
    } catch {
      setToken(null);
      set({ authStatus: 'unauthenticated' });
    }
  },

  login: async (username, password, remember = true) => {
    const { token, user } = await api.post<AuthResponse>('/api/auth/login', { username, password });
    setToken(token, remember);
    set({ ...userToFields(user), authStatus: 'authenticated' });
  },

  signup: async () => {
    const f = get().signupForm;
    const { token, user } = await api.post<AuthResponse>('/api/auth/signup', {
      fullName: f.fullName,
      username: f.username,
      password: f.password,
      grade: f.grade,
      regionId: f.regionId,
      districtId: f.districtId,
      schoolId: f.schoolId,
    });
    setToken(token);
    set({ ...userToFields(user), authStatus: 'authenticated', signupForm: emptySignupForm });
  },

  logout: () => {
    setToken(null);
    // Clearing the token is not enough on a shared device: the service worker
    // still holds this student's cached /auth/me and learn path, and the
    // offline queue still holds their unsent answers. Both outlive the token
    // and would otherwise surface under the next account to sign in.
    clearPerUserApiCaches();
    clearOfflineQueue();
    set({
      authStatus: 'unauthenticated',
      userId: null,
      signupForm: emptySignupForm,
      studentName: '',
      role: 'student',
      region: '',
      district: '',
      school: '',
      units: null,
      currentUnitId: null,
      currentUnitWords: [],
      learnPath: null,
      learnSession: null,
      topics: null,
      topicSession: null,
      dailyQuests: null,
      skills: emptySkills,
      skillsProgress: emptySkillsProgress,
      leaderboard: null,
      badges: null,
      battleStatus: 'idle',
      battleOpponent: null,
      battleTopic: null,
      battleDeadline: null,
    });
  },

  // Units
  units: null,
  loadUnits: async () => {
    const { units } = await api.get<{ units: ApiUnit[] }>('/api/units');
    set({ units });
  },

  // Active unit
  currentUnitId: null,
  currentUnitTitle: '',
  currentUnitWords: [],
  loadingUnitWords: false,
  loadUnitWords: async (unitId) => {
    set({ loadingUnitWords: true });
    try {
      const { unit, words } = await api.get<UnitWordsResponse>(`/api/units/${unitId}/words?lang=${i18nInstance.language}`);
      set({
        currentUnitId: unit.id,
        currentUnitTitle: unit.title,
        currentUnitWords: words,
      });
    } finally {
      set({ loadingUnitWords: false });
    }
  },
  ensureCurrentUnit: async () => {
    if (get().currentUnitId != null) return;
    if (!get().units) await get().loadUnits();
    const target = pickTargetUnit(get().units ?? []);
    if (target) await get().loadUnitWords(target.id);
  },

  // Learn (FSRS-based path + session)
  learnPath: null,
  loadLearnPath: async () => {
    const path = await getLearnPath();
    set({ learnPath: path });
  },
  learnSession: null,
  startLearnSession: async (args) => {
    const res =
      args.type === 'lesson'
        ? await startLessonSession(args.unitId, args.lessonIndex, args.block)
        : args.type === 'hard'
          ? await startHardSession()
          : await startReviewSession();
    set({
      learnSession: {
        sessionId: res.sessionId,
        type: res.type,
        unit: res.unit,
        queue: res.items,
        cursor: 0,
        hearts: 3,
        maxHearts: 3,
        combo: 0,
        correctCount: 0,
        heartsEmptyTick: 0,
        status: 'active',
        summary: null,
      },
    });
  },
  resumeLearnSession: async () => {
    const res = await getActiveLearnSession();
    if (!('sessionId' in res)) return false;

    const answeredKeys = new Set(res.answered.map((a) => `${a.wordId}:${a.exercise}`));
    let cursor = 0;
    while (cursor < res.items.length && answeredKeys.has(`${res.items[cursor].wordId}:${res.items[cursor].exercise}`)) {
      cursor += 1;
    }
    const finished = cursor >= res.items.length;

    set({
      learnSession: {
        sessionId: res.sessionId,
        type: res.type,
        unit: res.unit,
        queue: res.items,
        cursor,
        hearts: 3,
        maxHearts: 3,
        combo: 0,
        correctCount: res.answered.filter((a) => a.exercise !== 'intro' && a.correct).length,
        heartsEmptyTick: 0,
        status: finished ? 'summary' : 'active',
        summary: null,
      },
    });

    if (finished) await get().completeLearnSession();
    return true;
  },
  answerCurrent: async (payload, responseMs, revealDelayMs) => {
    const session = get().learnSession;
    if (!session || session.status !== 'active') return { correct: false };
    const item = session.queue[session.cursor];
    if (!item) return { correct: false };

    // Grading always goes through the server (source of truth for
    // correctness) — including practice/repeat attempts, so the UI can show
    // real feedback for them too, but those don't touch FSRS/mastery or the
    // session's answer log (see the `practice` flag on the endpoint).
    const practice = item.isRepeat === true;
    let correct: boolean;
    let correctIndex: number | undefined;
    let almost: boolean | undefined;
    try {
      const res = await postLearnAnswer({
        sessionId: session.sessionId,
        wordId: item.wordId,
        exercise: item.exercise,
        responseMs,
        practice,
        ...payload,
      });
      correct = res.correct;
      correctIndex = res.correctIndex;
      almost = res.almost;
    } catch (err) {
      if (err instanceof ApiError) {
        // A real server response (rate limit, a session the server has since
        // closed, an expired token) — not a connectivity problem, so there is
        // nothing worth queueing: a 4xx would just fail again on replay and
        // block everything queued behind it.
        console.error('Learn answer failed:', err);
        if (err.status === 401) {
          get().logout();
          return { correct: false };
        }
        // Grade locally and carry on. This used to `return` here, which left
        // the exercise frozen showing a red "wrong" with no message and no
        // way forward except abandoning the session — the queue only advances
        // below, past this catch.
        const graded = gradeOffline(item, payload);
        correct = graded.correct;
        almost = graded.almost;
      } else {
        // fetch itself threw (offline / DNS / connection reset) — grade
        // locally from the already-downloaded item and keep the session going,
        // then queue the real attempt for the server to reconcile once back
        // online (skip practice/repeat attempts — they never touch FSRS/the
        // session log server-side either, so replaying them is pointless).
        const graded = gradeOffline(item, payload);
        correct = graded.correct;
        almost = graded.almost;
        if (!practice) {
          enqueueOfflineAnswer({
            sessionId: session.sessionId,
            wordId: item.wordId,
            exercise: item.exercise,
            responseMs,
            practice,
            payload,
          });
        }
      }
    }

    const cursorAtAnswer = session.cursor;
    setTimeout(() => advanceLearnQueue(cursorAtAnswer, item, correct), revealDelayMs);

    return { correct, correctIndex, almost };
  },
  completeLearnSession: async () => {
    const session = get().learnSession;
    if (!session) throw new Error('No active learn session');
    const summary = await apiCompleteLearnSession(session.sessionId);
    set((s) => ({
      ...userToFields(summary.user),
      learnSession: s.learnSession ? { ...s.learnSession, status: 'summary', summary } : null,
    }));
    return summary;
  },
  abandonLearnSession: () => set({ learnSession: null }),

  // Taza tema úyreniw
  topics: null,
  loadTopics: async () => {
    const { topics } = await api.get<{ topics: ApiTopicSummary[] }>('/api/topics');
    set({ topics });
  },
  topicSession: null,
  startTopic: async (unit) => {
    const detail = await api.get<ApiTopicDetail>(`/api/topics/${unit}`);
    set({
      topicSession: {
        unit,
        detail,
        stage: 'intro',
        cursor: 0,
        results: [],
        correctCount: 0,
        xpAwarded: 0,
        completing: false,
      },
    });
  },
  answerTopicExercise: async (exerciseId, response) => {
    const session = get().topicSession;
    if (!session) throw new Error('No active topic session');

    const result = await api.post<TopicAnswerResult>(`/api/topics/${session.unit}/answer`, {
      exerciseId,
      response,
    });

    // Re-read rather than closing over `session`: the request is async and the
    // student may have exited the session while it was in flight.
    set((s) => {
      if (!s.topicSession || s.topicSession.unit !== session.unit) return {};
      const entry: TopicExerciseResult = {
        exerciseId,
        correct: result.correct,
        expected: result.expected,
        almost: result.almost,
      };
      return {
        topicSession: {
          ...s.topicSession,
          results: [...s.topicSession.results, entry],
          correctCount: s.topicSession.correctCount + (result.correct ? 1 : 0),
        },
      };
    });

    return result;
  },
  advanceTopic: () => {
    const session = get().topicSession;
    if (!session) return false;

    if (session.stage === 'intro') {
      set({ topicSession: { ...session, stage: 'exercises', cursor: 0 } });
      return false;
    }
    if (session.stage !== 'exercises') return false;

    const next = session.cursor + 1;
    if (next >= session.detail.exercises.length) return true;
    set({ topicSession: { ...session, cursor: next } });
    return false;
  },
  completeTopic: async () => {
    const session = get().topicSession;
    if (!session || session.completing) return;
    set((s) => (s.topicSession ? { topicSession: { ...s.topicSession, completing: true } } : {}));

    try {
      const summary = await api.post<TopicCompleteResponse>(`/api/topics/${session.unit}/complete`, {});
      set((s) => ({
        ...userToFields(summary.user),
        topicSession: s.topicSession
          ? { ...s.topicSession, stage: 'summary', xpAwarded: summary.xpAwarded, completing: false }
          : null,
      }));
      // The list card's progress bar is now stale — refresh it in the
      // background so returning to the list shows the new numbers.
      get()
        .loadTopics()
        .catch((err) => console.error('Topic list refresh failed:', err));
    } catch (err) {
      // Still show the summary — the score was computed client-side from
      // already-graded answers, so the student isn't blocked by a failed
      // bookkeeping call.
      console.error('Topic complete failed:', err);
      set((s) => (s.topicSession ? { topicSession: { ...s.topicSession, stage: 'summary', completing: false } } : {}));
    }
  },
  resetTopicSession: () => set({ topicSession: null }),

  // Daily quests
  dailyQuests: null,
  loadDailyQuests: async () => {
    const { quests } = await getTodayQuests();
    set({ dailyQuests: quests });
  },

  // Battle (WebSocket-driven; the socket itself is owned by BattleScreen,
  // which feeds server messages into battleApplyMessage)
  battleStatus: 'idle',
  battleOpponent: null,
  battleTopic: null,
  battleTotalWords: 0,
  battleDeadline: null,
  battleMyScore: 0,
  battleOppScore: 0,
  battleYourWords: [],
  battleLastResult: null,
  battleOppWords: [],
  battleAllWords: [],
  battleWinnerId: null,
  battleXpAwarded: 0,
  battleRoomCode: null,
  battleRoomError: null,
  battleSetQueueing: () => set({ battleStatus: 'queueing' }),
  battleSetRoomWaiting: () => set({ battleStatus: 'room-waiting', battleRoomCode: null, battleRoomError: null }),
  battleClearRoomError: () => set({ battleRoomError: null }),
  battleApplyMessage: (msg: BattleServerMessage) => {
    switch (msg.type) {
      case 'queue:waiting':
        set({ battleStatus: 'queueing' });
        break;
      case 'room:created':
        set({ battleStatus: 'room-waiting', battleRoomCode: msg.code });
        break;
      case 'room:not_found':
        set({ battleRoomError: 'not_found' });
        break;
      case 'room:full':
        set({ battleRoomError: 'full' });
        break;
      case 'match:found':
        set({
          battleStatus: 'matched',
          battleOpponent: msg.opponent,
          battleMyScore: msg.yourScore,
          battleOppScore: msg.oppScore,
          battleYourWords: [],
          battleLastResult: null,
          battleOppWords: [],
          battleAllWords: [],
          battleRoomCode: null,
          battleRoomError: null,
        });
        break;
      case 'round:start':
        set({
          battleStatus: 'playing',
          battleTopic: msg.topic,
          battleTotalWords: msg.totalWords,
          battleDeadline: msg.deadline,
          battleYourWords: msg.yourWords,
          battleMyScore: msg.yourScore,
          battleOppScore: msg.oppScore,
        });
        break;
      case 'word:result':
        set((s) => ({
          battleLastResult: { word: msg.word, status: msg.status },
          battleYourWords: msg.status === 'correct' ? [...s.battleYourWords, msg.word] : s.battleYourWords,
          battleMyScore: msg.yourScore,
          battleOppScore: msg.oppScore,
        }));
        break;
      case 'opp:progress':
        set({ battleOppScore: msg.oppScore });
        break;
      case 'match:end':
        set({
          battleStatus: 'ended',
          battleWinnerId: msg.winnerId,
          battleMyScore: msg.finalScores.yours,
          battleOppScore: msg.finalScores.opponent,
          battleXpAwarded: msg.xpAwarded,
          battleTopic: msg.topic,
          battleYourWords: msg.yourWords,
          battleOppWords: msg.oppWords,
          battleAllWords: msg.allWords,
          // `user` is absent when the server couldn't write the award — show
          // the finished round rather than crashing on a missing profile.
          ...(msg.user ? userToFields(msg.user) : {}),
        });
        break;
      case 'error':
        console.error('Battle error:', msg.message);
        break;
    }
  },
  battleReset: () =>
    set({
      battleStatus: 'idle',
      battleOpponent: null,
      battleTopic: null,
      battleTotalWords: 0,
      battleDeadline: null,
      battleMyScore: 0,
      battleOppScore: 0,
      battleYourWords: [],
      battleLastResult: null,
      battleOppWords: [],
      battleAllWords: [],
      battleWinnerId: null,
      battleXpAwarded: 0,
      battleRoomCode: null,
      battleRoomError: null,
    }),

  // Leaders
  leaderScope: 'school',
  leaderboard: null,
  loadLeaderboard: async (scope) => {
    const targetScope = scope ?? get().leaderScope;
    const data = await api.get<LeaderboardResponse>(`/api/leaderboard?scope=${targetScope}`);
    set({ leaderboard: data, leaderScope: targetScope });
  },
  setLeaderScope: (scope) => {
    set({ leaderScope: scope });
    get().loadLeaderboard(scope);
  },

  // Badges
  badges: null,
  loadBadges: async () => {
    const { badges } = await api.get<{ badges: ApiBadge[] }>('/api/badges');
    set({ badges });
  },

  // Settings
  settings: { mic: true, sfx: true, head: true, notify: false },
  toggleSetting: async (key) => {
    const next = { ...get().settings, [key]: !get().settings[key] };
    set({ settings: next });
    await syncUser(api.patch<{ user: ApiUser }>('/api/settings', { [key]: next[key] }));
  },
  setGoalMin: async (min) => {
    set({ goalMin: min });
    await syncUser(api.patch<{ user: ApiUser }>('/api/profile', { goalMin: min }));
  },
  joinClass: async (code) => {
    const { className } = await apiJoinClass(code);
    return className;
  },
  setUiLang: async (lang) => {
    setLang(lang);
    set({ uiLang: lang });
    if (get().authStatus === 'authenticated') {
      await syncUser(api.patch<{ user: ApiUser }>('/api/settings', { uiLang: lang }));
    }
  },
  };
});
