import { postLearnAnswer } from './learnApi';
import { api } from './api';
import type { ExerciseType, LearnAnswerPayload } from '../types/api';

export interface QueuedAnswer {
  sessionId: number;
  wordId: number;
  exercise: ExerciseType;
  responseMs: number;
  practice: boolean;
  payload: LearnAnswerPayload;
}

export interface QueuedQuizAnswer {
  attemptId: string;
  questionId: number;
  picked: number;
}

// A cheap ceiling on sustained offline use, not a realistic one to actually
// hit — each entry is a few dozen bytes, well inside localStorage's quota —
// but a full-disk cheap Android phone (TASK.md D3) shouldn't be able to grow
// this array without bound. New attempts past the cap are dropped (with a
// console warning); whatever already queued keeps flushing normally.
const MAX_QUEUE_LENGTH = 300;

/** One localStorage-backed FIFO queue plus its replay function — the same
 * shape for learn/quiz/listen offline answers, just parameterized by storage
 * key and how to resend one entry. */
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
     * anytime (app start, `online` event, another tab) — stops at the first
     * failure and keeps the rest queued for the next attempt. */
    async flush(): Promise<void> {
      if (flushing) return;
      flushing = true;
      try {
        const remaining = read();
        while (remaining.length > 0) {
          try {
            await replayOne(remaining[0]);
          } catch {
            break;
          }
          remaining.shift();
          write(remaining);
        }
      } finally {
        flushing = false;
      }
    },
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

const quizQueue = createOfflineQueue<QueuedQuizAnswer>('bilimdon_offline_quiz_queue', (entry) =>
  api.post('/api/quiz/answer', entry).then(() => undefined),
);

export const enqueueOfflineQuizAnswer = quizQueue.enqueue;
export const hasQueuedQuizAnswers = quizQueue.hasQueued;
export const flushQuizQueue = quizQueue.flush;

const listenQueue = createOfflineQueue<QueuedQuizAnswer>('bilimdon_offline_listen_queue', (entry) =>
  api.post('/api/listen/answer', entry).then(() => undefined),
);

export const enqueueOfflineListenAnswer = listenQueue.enqueue;
export const hasQueuedListenAnswers = listenQueue.hasQueued;
export const flushListenQueue = listenQueue.flush;
