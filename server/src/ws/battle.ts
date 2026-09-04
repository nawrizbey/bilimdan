import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { URL } from 'node:url';
import { prisma } from '../db';
import { verifyToken } from '../lib/auth';
import { awardProgress } from '../lib/progress';
import { recordActivity } from '../lib/activity';
import { wordFitsTopic } from '../lib/wordTopicCheck';
import { parseFrame } from './frame';

const ROUND_SECONDS = 60;
const MATCH_START_DELAY_MS = 3000;
// A topic needs at least this many distinct words to make a 60s word-race
// interesting — a 2-3 word topic would be exhausted by both players in
// seconds and just sit there idle for the rest of the round.
const MIN_WORDS_PER_TOPIC = 4;
// Credited once at match end, same cadence as ACTIVE_MS_PER_EVENT_CAP below —
// one played round is one real minute of study, not a per-word fabrication.
const ROUND_MINUTES = 1;
const BATTLE_WIN_XP = 40;
const BATTLE_DRAW_XP = 15;
const BATTLE_LOSS_XP = 5;
const RECONNECT_GRACE_MS = 18_000;
const HEARTBEAT_MS = 20_000;
const BOT_MATCH_DELAY_MS = 8_000;
const BOT_USER_ID = -1;
const BOT_WORD_INTERVAL_MIN_MS = 2500;
const BOT_WORD_INTERVAL_MAX_MS = 4500;
// The bot only ever attempts a fraction of the topic's words (and one at a
// time, on a human-ish delay) so it stays beatable by a student who actually
// knows the topic, instead of instantly listing every valid word.
const BOT_MAX_WORD_FRACTION = 0.65;
const AUTH_TIMEOUT_MS = 5_000;
// Every frame this protocol accepts is a small JSON object; `ws` otherwise
// defaults to 100 MiB, which an UNAUTHENTICATED socket could send in one go
// and have `raw.toString()` + JSON.parse allocate before the auth timeout
// above ever fires.
const MAX_FRAME_BYTES = 8 * 1024;
const ROOM_TTL_MS = 10 * 60 * 1000;
const ROOM_CODE_LENGTH = 4;
// Excludes 0/O and 1/I — easy to misread aloud or mistype when a kid is
// reading the code out to a friend across the room.
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PRIVATE_XP_FACTOR = 0.5;
// A submitted word longer than this can't be a real single English word —
// reject before ever spending an AI call on it.
const MAX_WORD_LENGTH = 40;
// Caps how many not-in-the-seeded-list words trigger a real AI call per
// player per match — generous for a legitimate player (the seeded list
// already has 12 words) while bounding the API spend a script mashing
// distinct nonsense strings could otherwise run up.
const MAX_AI_CHECKS_PER_PLAYER = 15;

interface PlayerInfo {
  userId: number;
  name: string;
  initial: string;
}

interface Connection extends PlayerInfo {
  ws: WebSocket | null;
  alive: boolean;
  isBot?: boolean;
}

const BOT_CONNECTION: Connection = { userId: BOT_USER_ID, name: 'Jasur', initial: 'J', ws: null, alive: true, isBot: true };

interface TopicInfo {
  id: number;
  title: string;
  titleEn: string | null;
  titleUz: string | null;
  emoji: string;
}

interface ActiveMatch {
  id: number;
  topic: TopicInfo;
  validWords: Set<string>; // normalized (trim+lowercase) English words for the topic — the seeded list, plus anything the AI check confirms mid-match
  knownInvalid: Set<string>; // words the AI check already rejected this match, so a repeated wrong guess doesn't re-spend a call
  pendingChecks: Set<string>; // words currently mid-flight to the AI check, so a double-submit of the same word doesn't fire twice
  aiChecksUsed: Record<number, number>; // per-player count of real AI calls this match, capped by MAX_AI_CHECKS_PER_PLAYER
  totalWords: number;
  players: [Connection, Connection];
  scores: Record<number, number>;
  foundWords: Record<number, Set<string>>; // normalized words already credited per player
  deadline: number; // epoch ms; 0 until the round actually starts
  roundTimer: ReturnType<typeof setTimeout> | null;
  botTimers: ReturnType<typeof setTimeout>[];
  forfeitTimers: Record<number, ReturnType<typeof setTimeout> | undefined>;
  ended: boolean;
  isPrivate: boolean;
}

interface OpenRoom {
  code: string;
  creatorConn: Connection;
  createdAt: number;
  claimed: boolean;
  ttlTimer: ReturnType<typeof setTimeout>;
}

const waitingQueue: Connection[] = [];
const userConnections = new Map<number, Connection>();
const userToMatchId = new Map<number, number>();
const activeMatches = new Map<number, ActiveMatch>();
const botFallbackTimers = new Map<number, ReturnType<typeof setTimeout>>();
// Private-room codes waiting for a friend to join — see room:create/room:join.
const openRooms = new Map<string, OpenRoom>();
// userIds synchronously claimed by tryMatchmake but not yet reflected in
// userToMatchId, since startMatch sets that only after awaiting the DB. Without
// this, the second player to join a pair can race past the `userToMatchId.has`
// check in the queue:join handler and schedule a spurious bot-fallback timer
// that later hijacks them into a second, bogus match.
const pairingInProgress = new Set<number>();

function clearBotFallback(userId: number) {
  const t = botFallbackTimers.get(userId);
  if (t) {
    clearTimeout(t);
    botFallbackTimers.delete(userId);
  }
}

function send(conn: Connection, payload: unknown) {
  if (conn.isBot || !conn.ws) return;
  if (conn.ws.readyState === WebSocket.OPEN) {
    conn.ws.send(JSON.stringify(payload));
  }
}

function opponentOf(match: ActiveMatch, userId: number): Connection {
  const [a, b] = match.players;
  return a.userId === userId ? b : a;
}

function removeFromQueue(conn: Connection) {
  const idx = waitingQueue.indexOf(conn);
  if (idx !== -1) waitingQueue.splice(idx, 1);
}

function generateRoomCode(): string {
  let code: string;
  do {
    code = Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)]).join('');
  } while (openRooms.has(code));
  return code;
}

/** Drops any still-open (unclaimed) room this connection created — called on
 * disconnect so a player who closes the tab before a friend joins doesn't
 * leave a stale code sitting around for the rest of its TTL. */
function removeOpenRoomsCreatedBy(conn: Connection) {
  for (const [code, room] of openRooms) {
    if (room.creatorConn === conn && !room.claimed) {
      clearTimeout(room.ttlTimer);
      openRooms.delete(code);
    }
  }
}

async function loadPlayerInfo(userId: number): Promise<PlayerInfo> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const first = user.fullName.trim().split(/\s+/)[0] ?? user.username;
  return { userId, name: first, initial: first.charAt(0).toUpperCase() };
}

/** Picks one random BattleTopic (a simple everyday category — Animals,
 * Colors, Fruits, ... — deliberately separate from the grade-curriculum
 * Units) with enough words to race over, and returns its normalized
 * (trim+lowercase) English word list. The content bank is small, so it's
 * cheaper to read every topic's word list in one query and pick in-process
 * than to fight Postgres for a random row with a subquery. */
async function drawTopic(): Promise<{ topic: TopicInfo; words: string[] } | null> {
  const topics = await prisma.battleTopic.findMany({
    select: { id: true, title: true, titleEn: true, titleUz: true, emoji: true, words: true },
  });
  const eligible = topics.filter((t) => t.words.length >= MIN_WORDS_PER_TOPIC);
  if (eligible.length === 0) return null;
  const picked = eligible[Math.floor(Math.random() * eligible.length)];
  const words = Array.from(new Set(picked.words.map((w) => w.trim().toLowerCase()).filter(Boolean)));
  return {
    topic: { id: picked.id, title: picked.title, titleEn: picked.titleEn, titleUz: picked.titleUz, emoji: picked.emoji },
    words,
  };
}

async function startMatch(p1: Connection, p2: Connection, isPrivate = false) {
  clearBotFallback(p1.userId);
  clearBotFallback(p2.userId);

  const drawn = await drawTopic();
  if (!drawn) {
    // No topic has enough words seeded. Every later step assumes a topic
    // exists — refuse the match instead of dereferencing one, and release
    // both players so they aren't left stuck in `pairingInProgress` forever.
    console.error(`Battle requested but no topic has >= ${MIN_WORDS_PER_TOPIC} words — refusing to start a match.`);
    for (const p of [p1, p2]) {
      pairingInProgress.delete(p.userId);
      send(p, { type: 'error', code: 'NO_BATTLE_CONTENT', message: 'Atıspa mazmunı tabılmadı' });
    }
    return;
  }

  const dbMatch = await prisma.battleMatch.create({
    data: {
      player1Id: p1.userId,
      player2Id: p2.isBot ? null : p2.userId,
      isBot: !!p2.isBot,
      status: 'active',
      topicId: drawn.topic.id,
    },
  });

  const match: ActiveMatch = {
    id: dbMatch.id,
    topic: drawn.topic,
    validWords: new Set(drawn.words),
    knownInvalid: new Set(),
    pendingChecks: new Set(),
    aiChecksUsed: { [p1.userId]: 0, [p2.userId]: 0 },
    totalWords: drawn.words.length,
    players: [p1, p2],
    scores: { [p1.userId]: 0, [p2.userId]: 0 },
    foundWords: { [p1.userId]: new Set(), [p2.userId]: new Set() },
    deadline: 0,
    roundTimer: null,
    botTimers: [],
    forfeitTimers: {},
    ended: false,
    isPrivate,
  };
  activeMatches.set(match.id, match);
  if (!p1.isBot) userToMatchId.set(p1.userId, match.id);
  if (!p2.isBot) userToMatchId.set(p2.userId, match.id);
  pairingInProgress.delete(p1.userId);
  pairingInProgress.delete(p2.userId);

  send(p1, {
    type: 'match:found',
    matchId: match.id,
    opponent: { name: p2.name, initial: p2.initial },
    startsInMs: MATCH_START_DELAY_MS,
    yourScore: 0,
    oppScore: 0,
  });
  send(p2, {
    type: 'match:found',
    matchId: match.id,
    opponent: { name: p1.name, initial: p1.initial },
    startsInMs: MATCH_START_DELAY_MS,
    yourScore: 0,
    oppScore: 0,
  });

  setTimeout(() => startRound(match), MATCH_START_DELAY_MS);
}

/** Fire-and-forget wrapper for startMatch. Both players are added to
 * `pairingInProgress` synchronously before startMatch's first await, so if it
 * rejects (a transient DB error on the BattleMatch insert, say) nothing else
 * ever removes them — and `pairingInProgress.has(userId)` is what every
 * queue:join / room:create / room:join handler checks first, so those players
 * would be locked out of battles for the rest of the process's life. */
function beginMatch(p1: Connection, p2: Connection, isPrivate = false) {
  void startMatch(p1, p2, isPrivate).catch((err) => {
    console.error('Failed to start battle match:', err);
    for (const p of [p1, p2]) {
      pairingInProgress.delete(p.userId);
      send(p, { type: 'error', code: 'MATCH_START_FAILED', message: 'Atıspanı baslaw sátsiz boldı' });
    }
  });
}

function creditWord(match: ActiveMatch, userId: number, word: string) {
  match.foundWords[userId].add(word);
  match.scores[userId] += 1;
}

/** Has the bot "discover" a random subset of the topic's words at
 * human-paced, randomized intervals over the course of the round — never all
 * at once, and never the full list, so a student who knows the topic can
 * still win. */
function scheduleBotWords(match: ActiveMatch) {
  const bot = match.players.find((p) => p.isBot);
  if (!bot) return;

  const pool = Array.from(match.validWords);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const attemptCount = Math.max(1, Math.round(pool.length * BOT_MAX_WORD_FRACTION));
  const words = pool.slice(0, attemptCount);

  const submitNext = (index: number) => {
    if (match.ended || index >= words.length) return;
    const delay = BOT_WORD_INTERVAL_MIN_MS + Math.random() * (BOT_WORD_INTERVAL_MAX_MS - BOT_WORD_INTERVAL_MIN_MS);
    const timer = setTimeout(() => {
      if (match.ended) return;
      creditWord(match, bot.userId, words[index]);
      const opponent = opponentOf(match, bot.userId);
      send(opponent, { type: 'opp:progress', oppScore: match.scores[bot.userId] });
      submitNext(index + 1);
    }, delay);
    match.botTimers.push(timer);
  };
  submitNext(0);
}

function startRound(match: ActiveMatch) {
  if (match.ended) return;
  match.deadline = Date.now() + ROUND_SECONDS * 1000;

  for (const p of match.players) {
    const opponent = opponentOf(match, p.userId);
    send(p, {
      type: 'round:start',
      topic: match.topic,
      totalWords: match.totalWords,
      deadline: match.deadline,
      yourWords: Array.from(match.foundWords[p.userId]),
      yourScore: match.scores[p.userId],
      oppScore: match.scores[opponent.userId],
    });
  }

  scheduleBotWords(match);

  match.roundTimer = setTimeout(() => void safeEndMatch(match), ROUND_SECONDS * 1000);
}

/** Both `endMatch` call sites are fire-and-forget timers/handlers with no
 * caller to await them, so nothing would observe a rejection. `endMatch`
 * already isolates each of its own awaits, but its `finally` deliberately
 * does not swallow — a throw from `send()` would still escape as an
 * unhandled rejection and, under Node's default
 * `--unhandled-rejections=throw`, take the whole server down mid-match.
 * This is the last line of defence. */
function safeEndMatch(match: ActiveMatch, abandonedBy?: number): Promise<void> {
  return endMatch(match, abandonedBy).catch((err) => {
    console.error(`Unhandled failure ending battle match ${match.id}:`, err);
  });
}

async function endMatch(match: ActiveMatch, abandonedBy?: number) {
  if (match.ended) return;
  match.ended = true;
  if (match.roundTimer) clearTimeout(match.roundTimer);
  for (const t of match.botTimers) clearTimeout(t);
  for (const t of Object.values(match.forfeitTimers)) if (t) clearTimeout(t);

  const [p1, p2] = match.players;
  let winnerId: number | null = null;
  if (abandonedBy != null) {
    winnerId = abandonedBy === p1.userId ? p2.userId : p1.userId;
  } else if (match.scores[p1.userId] > match.scores[p2.userId]) {
    winnerId = p1.userId;
  } else if (match.scores[p2.userId] > match.scores[p1.userId]) {
    winnerId = p2.userId;
  }

  // Everything below is failure-isolated on purpose. `match.ended` is already
  // true, so the registry cleanup in the `finally` is the only thing that ever
  // lets these two players start another match — if a transient DB error
  // skipped it, both would be stuck "already in a match" for the lifetime of
  // the process. Both call sites are fire-and-forget (`void endMatch(...)`),
  // so a rejection escaping here would also be an unhandled rejection. Each
  // player is awarded independently and still receives `match:end` even if
  // their own award failed, so a client never hangs on a finished round.
  try {
    try {
      await prisma.battleMatch.update({
        where: { id: match.id },
        data: {
          status: abandonedBy != null ? 'abandoned' : 'completed',
          player1Score: match.scores[p1.userId],
          player2Score: match.scores[p2.userId],
          winnerId,
          endedAt: new Date(),
        },
      });
    } catch (err) {
      console.error(`Failed to record the result of battle match ${match.id}:`, err);
    }

    const allWords = Array.from(match.validWords).sort();

    for (const p of match.players) {
      if (p.isBot) continue;
      const opponent = opponentOf(match, p.userId);
      const isWinner = winnerId === p.userId;
      const isDraw = winnerId === null;
      const baseXp = isDraw ? BATTLE_DRAW_XP : isWinner ? BATTLE_WIN_XP : BATTLE_LOSS_XP;
      // Halved for a private match (two friends could otherwise farm XP by
      // battling each other instead of the shared pool) and for a bot match
      // (the 8s bot fallback makes a ~70s win loop trivially repeatable, which
      // would out-earn the deliberately-capped learn path several times over).
      const isFarmable = match.isPrivate || match.players.some((q) => q.isBot);
      const xpAwarded = isFarmable ? Math.round(baseXp * PRIVATE_XP_FACTOR) : baseXp;
      const counterField = isDraw ? 'battleDraws' : isWinner ? 'battleWins' : 'battleLosses';
      // Left undefined when the award fails, and the field is optional on the
      // wire — the client skips its profile refresh rather than crashing on a
      // half-populated user.
      let user: Awaited<ReturnType<typeof awardProgress>> | undefined;
      try {
        user = await awardProgress(p.userId, {
          xpGain: xpAwarded,
          minutes: ROUND_MINUTES,
          extra: { [counterField]: { increment: 1 } },
        });
        // Usage analytics (TASK.md C1) — a completed match is this module's
        // session boundary, mirroring learn's /session-complete. activeMs is the
        // round's real wall-clock duration, not a per-word fabrication.
        await recordActivity(p.userId, {
          sessionCount: 1,
          answerCount: match.foundWords[p.userId].size,
          activeMs: ROUND_SECONDS * 1000,
        });
      } catch (err) {
        console.error(`Failed to award battle progress to user ${p.userId}:`, err);
      }
      send(p, {
        type: 'match:end',
        winnerId,
        finalScores: { yours: match.scores[p.userId], opponent: match.scores[opponent.userId] },
        xpAwarded,
        user,
        topic: match.topic,
        yourWords: Array.from(match.foundWords[p.userId]).sort(),
        oppWords: Array.from(match.foundWords[opponent.userId]).sort(),
        allWords,
      });
    }
  } finally {
    userToMatchId.delete(p1.userId);
    userToMatchId.delete(p2.userId);
    activeMatches.delete(match.id);
  }
}

function tryMatchmake() {
  while (waitingQueue.length >= 2) {
    const p1 = waitingQueue.shift()!;
    const p2 = waitingQueue.shift()!;
    // Claim both players synchronously, before startMatch's first await, so a
    // queue:join handler racing for the same tick sees the pairing immediately.
    pairingInProgress.add(p1.userId);
    pairingInProgress.add(p2.userId);
    beginMatch(p1, p2);
  }
}

function scheduleBotFallback(conn: Connection) {
  clearBotFallback(conn.userId);
  botFallbackTimers.set(
    conn.userId,
    setTimeout(() => {
      botFallbackTimers.delete(conn.userId);
      removeFromQueue(conn);
      // Claim the player synchronously, before beginMatch's first await —
      // same guard tryMatchmake and handleRoomJoin already apply. Without it
      // a `queue:join` arriving during startMatch's awaits (drawTopic +
      // battleMatch.create) passes both checks in the handler, re-enters the
      // queue and can be paired into a second concurrent match, overwriting
      // userToMatchId and leaving the first match's timers running with no
      // cleanup path. startMatch releases the claim once the match is
      // registered; beginMatch's catch releases it if the start fails.
      pairingInProgress.add(conn.userId);
      beginMatch(conn, BOT_CONNECTION);
    }, BOT_MATCH_DELAY_MS),
  );
}

function handleRoomCreate(conn: Connection) {
  if (userToMatchId.has(conn.userId) || pairingInProgress.has(conn.userId)) return; // already in/entering a match
  // One open room per connection at a time. Without this a client can spam
  // room:create frames — there was no rate limit on them — and grow
  // `openRooms` (plus one ROOM_TTL_MS timer per call) without bound; nothing
  // cleaned those up until the socket eventually closed. Dropping the
  // connection's previous unclaimed room here means the map can hold at most
  // one entry per connected user.
  removeOpenRoomsCreatedBy(conn);
  const code = generateRoomCode();
  const room: OpenRoom = {
    code,
    creatorConn: conn,
    createdAt: Date.now(),
    claimed: false,
    ttlTimer: setTimeout(() => {
      const current = openRooms.get(code);
      if (current && !current.claimed) openRooms.delete(code);
    }, ROOM_TTL_MS),
  };
  openRooms.set(code, room);
  send(conn, { type: 'room:created', code });
}

function handleRoomJoin(conn: Connection, data: { code?: unknown }) {
  if (userToMatchId.has(conn.userId) || pairingInProgress.has(conn.userId)) return; // already in/entering a match
  const code = typeof data.code === 'string' ? data.code.toUpperCase() : '';
  const room = openRooms.get(code);
  if (!room) {
    send(conn, { type: 'room:not_found' });
    return;
  }
  if (room.claimed) {
    send(conn, { type: 'room:full' });
    return;
  }
  if (room.creatorConn.userId === conn.userId) {
    send(conn, { type: 'room:not_found' }); // can't join your own room
    return;
  }

  // Claim synchronously — before startMatch's first await — so a second
  // room:join racing for the same code (or the creator's own queue:join)
  // can't slip past the check above during the DB round trip.
  room.claimed = true;
  clearTimeout(room.ttlTimer);
  openRooms.delete(code);
  pairingInProgress.add(room.creatorConn.userId);
  pairingInProgress.add(conn.userId);
  beginMatch(room.creatorConn, conn, true);
}

function respondWordResult(
  match: ActiveMatch,
  conn: Connection,
  word: string,
  status: 'correct' | 'duplicate' | 'invalid',
) {
  const opponent = opponentOf(match, conn.userId);
  send(conn, {
    type: 'word:result',
    word,
    status,
    yourScore: match.scores[conn.userId],
    oppScore: match.scores[opponent.userId],
  });
  // Opponent only learns the updated score, never the word itself — no
  // reason to hand them a hint mid-round.
  if (status === 'correct') {
    send(opponent, { type: 'opp:progress', oppScore: match.scores[conn.userId] });
  }
}

/** A word the AI check confirms fits the topic is pushed onto that BattleTopic's
 * seeded list, so every future match on this topic recognizes it for free —
 * the word bank grows from real play instead of needing a content update.
 * Fire-and-forget: a failure here doesn't affect the match that discovered
 * the word, which already has it in memory via match.validWords. */
async function enrichTopicContent(topicId: number, word: string) {
  try {
    await prisma.battleTopic.update({ where: { id: topicId }, data: { words: { push: word } } });
  } catch (err) {
    console.error('Failed to persist a AI-discovered battle word:', err);
  }
}

async function handleWordSubmit(conn: Connection, data: { word?: unknown }) {
  const matchId = userToMatchId.get(conn.userId);
  if (matchId == null) return;
  const match = activeMatches.get(matchId);
  if (!match || match.ended) return;
  if (typeof data.word !== 'string') return;
  const word = data.word.trim().toLowerCase();
  if (!word || word.length > MAX_WORD_LENGTH) return;

  if (match.foundWords[conn.userId].has(word)) {
    respondWordResult(match, conn, word, 'duplicate');
    return;
  }
  if (match.validWords.has(word)) {
    creditWord(match, conn.userId, word);
    respondWordResult(match, conn, word, 'correct');
    return;
  }
  if (match.knownInvalid.has(word)) {
    respondWordResult(match, conn, word, 'invalid');
    return;
  }
  // Already mid-flight to the AI check (e.g. a double-submit of the same word) —
  // let that first check resolve rather than firing a second call for it.
  if (match.pendingChecks.has(word)) return;
  if ((match.aiChecksUsed[conn.userId] ?? 0) >= MAX_AI_CHECKS_PER_PLAYER) {
    respondWordResult(match, conn, word, 'invalid');
    return;
  }

  match.pendingChecks.add(word);
  match.aiChecksUsed[conn.userId] = (match.aiChecksUsed[conn.userId] ?? 0) + 1;
  const fits = await wordFitsTopic(word, match.topic.titleEn ?? match.topic.title);
  match.pendingChecks.delete(word);

  if (match.ended) return; // round ended while awaiting the AI check — don't credit late
  // Re-check: the opponent's concurrent guess of the same word may have
  // already resolved it while this one was in flight.
  if (match.foundWords[conn.userId].has(word)) {
    respondWordResult(match, conn, word, 'duplicate');
    return;
  }

  if (fits) {
    match.validWords.add(word); // no repeat AI call for this word for the rest of the match
    void enrichTopicContent(match.topic.id, word);
    creditWord(match, conn.userId, word);
    respondWordResult(match, conn, word, 'correct');
  } else {
    match.knownInvalid.add(word);
    respondWordResult(match, conn, word, 'invalid');
  }
}

function handleDisconnect(conn: Connection) {
  removeFromQueue(conn);
  removeOpenRoomsCreatedBy(conn);

  // A superseded connection must not touch this user's live state. Opening a
  // second tab closes the first one (see the `auth` handler), but that close
  // event arrives *after* the new tab has already registered and resumed — so
  // acting on it unconditionally would cancel the new tab's pending bot
  // fallback and arm a forfeit timer against the match it is actively
  // playing, losing the round ~18s later. Only the connection currently
  // registered for this user may do either.
  if (userConnections.get(conn.userId) !== conn) return;
  userConnections.delete(conn.userId);
  clearBotFallback(conn.userId);

  const matchId = userToMatchId.get(conn.userId);
  if (matchId == null) return;
  const match = activeMatches.get(matchId);
  if (!match || match.ended) return;

  match.forfeitTimers[conn.userId] = setTimeout(() => {
    void safeEndMatch(match, conn.userId);
  }, RECONNECT_GRACE_MS);
}

function tryResume(conn: Connection): boolean {
  const matchId = userToMatchId.get(conn.userId);
  if (matchId == null) return false;
  const match = activeMatches.get(matchId);
  if (!match || match.ended) return false;

  const forfeitTimer = match.forfeitTimers[conn.userId];
  if (forfeitTimer) {
    clearTimeout(forfeitTimer);
    match.forfeitTimers[conn.userId] = undefined;
  }

  // Swap in the new connection object for this player.
  const idx = match.players[0].userId === conn.userId ? 0 : 1;
  match.players[idx] = conn;

  const opponent = opponentOf(match, conn.userId);
  send(conn, {
    type: 'match:found',
    matchId: match.id,
    opponent: { name: opponent.name, initial: opponent.initial },
    startsInMs: 0,
    yourScore: match.scores[conn.userId],
    oppScore: match.scores[opponent.userId],
  });

  if (match.deadline > 0) {
    send(conn, {
      type: 'round:start',
      topic: match.topic,
      totalWords: match.totalWords,
      deadline: match.deadline,
      yourWords: Array.from(match.foundWords[conn.userId]),
      yourScore: match.scores[conn.userId],
      oppScore: match.scores[opponent.userId],
    });
  }
  return true;
}

export function setupBattleWebSocket(server: HttpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '', 'http://localhost');
    // Not ours. Destroy rather than return: an ignored upgrade leaves a live
    // socket with no timeout and nothing that will ever close it.
    if (url.pathname !== '/ws/battle') {
      socket.destroy();
      return;
    }
    // No token check here — the connection upgrades bare and must authenticate
    // via a first-message `{ type: 'auth', token }` frame instead of a query
    // param, so the token never lands in nginx/server access logs.
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    let authTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => ws.close(), AUTH_TIMEOUT_MS);

    const onAuthMessage = async (raw: Buffer | ArrayBuffer | Buffer[]) => {
      const data = parseFrame(raw);
      if (!data) return;
      if (data.type !== 'auth' || typeof data.token !== 'string') return; // wait for a real auth frame; ignore anything else
      const authToken = data.token;

      if (authTimer) {
        clearTimeout(authTimer);
        authTimer = null;
      }
      ws.off('message', onAuthMessage);

      let userId: number;
      try {
        userId = verifyToken(authToken).userId;
      } catch {
        ws.close();
        return;
      }

      let info: PlayerInfo;
      try {
        info = await loadPlayerInfo(userId);
      } catch {
        ws.close();
        return;
      }

      // Replace any prior stale connection for this user (e.g. duplicate tab).
      const existing = userConnections.get(userId);
      if (existing && existing.ws && existing.ws !== ws) {
        existing.ws.close();
      }

      const conn: Connection = { ...info, ws, alive: true };
      userConnections.set(userId, conn);

      ws.on('pong', () => {
        conn.alive = true;
      });

      send(conn, { type: 'auth:ok' });
      tryResume(conn); // no-op (returns false) if there's no match to resume into

      ws.on('message', (raw2) => {
        const msg = parseFrame(raw2);
        if (!msg) return;

        if (msg.type === 'queue:join') {
          if (userToMatchId.has(userId) || pairingInProgress.has(userId)) return; // already in/entering a match
          removeFromQueue(conn);
          waitingQueue.push(conn);
          send(conn, { type: 'queue:waiting' });
          tryMatchmake();
          if (!userToMatchId.has(userId) && !pairingInProgress.has(userId)) scheduleBotFallback(conn);
        } else if (msg.type === 'word:submit') {
          void handleWordSubmit(conn, msg as { word?: unknown });
        } else if (msg.type === 'room:create') {
          handleRoomCreate(conn);
        } else if (msg.type === 'room:join') {
          handleRoomJoin(conn, msg as { code?: unknown });
        }
      });

      ws.on('close', () => handleDisconnect(conn));
    };

    ws.on('message', onAuthMessage);
    ws.on('close', () => {
      if (authTimer) clearTimeout(authTimer);
    });
  });

  const heartbeat = setInterval(() => {
    for (const conn of userConnections.values()) {
      if (!conn.ws) continue;
      if (!conn.alive) {
        conn.ws.terminate();
        continue;
      }
      conn.alive = false;
      conn.ws.ping();
    }
  }, HEARTBEAT_MS);
  wss.on('close', () => clearInterval(heartbeat));

  return wss;
}
