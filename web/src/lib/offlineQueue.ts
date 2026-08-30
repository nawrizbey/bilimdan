import { ApiError } from './api';
import { postLearnAnswer } from './learnApi';
import type { ExerciseType, LearnAnswerPayload } from '../types/api';

export interface QueuedAnswer {
  sessionId: number;
  wordId: number;
  exercise: ExerciseType;
  responseMs: number;
  practice: boolean;
  payload: LearnAnswerPayload;
}

// A cheap ceiling on sustained offline use, not a realistic one to actually
// hit — each entry is a few dozen bytes, well inside localStorage's quota —
// but a full-disk cheap Android phone (TASK.md D3) shouldn't be able to grow
// this array without bound. New attempts past the cap are dropped (with a
// console warning); whatever already queued keeps flushing normally.
const MAX_QUEUE_LENGTH = 300;

/** Should this failure make us give up on an entry, or try it again later?
 *
 * A 4xx means the server understood the request and refused it — replaying it
 * will produce the same refusal forever. The common case is real: starting any
 * new session closes whatever was still open, so answers queued against that
 * session come back 400 ("Bul sessiya juwmaqlanǵan") for good. Left at the
 * head of a FIFO those permanently poison the queue, and every genuinely
 * replayable answer behind them never reaches the server.
 *
 * 401 and 429 are the two 4xx exceptions: an expired token replays fine after
 * the next login, and a rate limit is by definition temporary. */
function isPermanentFailure(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false; // network/DNS/5xx — retry later
  if (err.status === 401 || err.status === 429) return false;
  return err.status >= 400 && err.status < 500;
}

/** One localStorage-backed FIFO queue plus its replay function, parameterized
 * by storage key and how to resend one entry. */
function createOfflineQueue<T>(storageKey: string, replayOne: (entry: T) => Promise<void>) {
  function read(): T[] {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as T[]) : [];
    } catch {
      return [];
    }
  }

  function write(queue: T[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(queue));
    } catch {
      // storage unavailable (private mode, quota) — the queued answer is
      // lost on this device, which degrades to "offline attempt didn't
      // sync" rather than crashing the session.
    }
  }

  function clear() {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Same degradation as `write` — nothing to do if storage is unavailable.
    }
  }

  let flushing = false;

  return {
    enqueue(entry: T) {
      const queue = read();
      if (queue.length >= MAX_QUEUE_LENGTH) {
        console.warn(`[offlineQueue] ${storageKey} is full (${MAX_QUEUE_LENGTH}) — dropping new attempt`);
        return;
      }
      write([...queue, entry]);
    },
    hasQueued(): boolean {
      return read().length > 0;
    },
    /** Replays queued entries against the server in order. Safe to call
     * anytime (app start, `online` event, another tab). Stops at the first
     * *retryable* failure and keeps the rest queued for the next attempt;
     * entries the server rejects permanently are dropped so they can't block
     * the queue behind them (see isPermanentFailure). */
    async flush(): Promise<void> {
      if (flushing) return;
      flushing = true;
      try {
        // Re-read on every iteration instead of working from one snapshot:
        // `enqueue` is synchronous, so it interleaves at the `await` below,
        // and writing a stale snapshot back would silently discard whatever
        // the student answered while the flush was in flight.
        for (;;) {
          const queue = read();
          if (queue.length === 0) break;
          try {
            await replayOne(queue[0]);
          } catch (err) {
            if (!isPermanentFailure(err)) break;
            console.warn(`[offlineQueue] ${storageKey}: server permanently rejected an entry — dropping it`, err);
          }
          write(read().slice(1));
        }
      } finally {
        flushing = false;
      }
    },

    clear,
  };
}

const learnQueue = createOfflineQueue<QueuedAnswer>('bilimdon_offline_answer_queue', (entry) =>
  postLearnAnswer({
    sessionId: entry.sessionId,
    wordId: entry.wordId,
    exercise: entry.exercise,
    responseMs: entry.responseMs,
    practice: entry.practice,
    ...entry.payload,
  }).then(() => undefined),
);

export const enqueueOfflineAnswer = learnQueue.enqueue;
export const hasQueuedAnswers = learnQueue.hasQueued;
export const flushOfflineQueue = learnQueue.flush;
/** Called on logout. Queued attempts belong to the session of the user who
 * made them, so replaying them under the next account on a shared device is
 * never right — the server rejects them as a foreign session anyway, this
 * just stops one student's pending work from following another's login. */
export const clearOfflineQueue = learnQueue.clear;
