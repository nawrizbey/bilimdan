import { api } from './api';
import i18n from '../i18n';
import type {
  BlockKey,
  ExerciseType,
  LearnAnswerPayload,
  LearnAnswerResponse,
  LearnPathResponse,
  LearnSessionActiveData,
  LearnSessionStartResponse,
  LearnSummaryResponse,
} from '../types/api';

export function getLearnPath() {
  return api.get<LearnPathResponse>('/api/learn/path');
}

export function startLessonSession(unitId: number, lessonIndex: number, block: BlockKey) {
  return api.post<LearnSessionStartResponse>(`/api/learn/session-start?lang=${i18n.language}`, {
    type: 'lesson',
    unitId,
    lessonIndex,
    block,
  });
}

export function startReviewSession() {
  return api.post<LearnSessionStartResponse>(`/api/learn/session-start?lang=${i18n.language}`, { type: 'review' });
}

export function startHardSession() {
  return api.post<LearnSessionStartResponse>(`/api/learn/session-start?lang=${i18n.language}`, { type: 'hard' });
}

export function getActiveLearnSession() {
  return api.get<{ session: null } | LearnSessionActiveData>(`/api/learn/session-active?lang=${i18n.language}`);
}

export function postLearnAnswer(
  args: {
    sessionId: number;
    wordId: number;
    exercise: ExerciseType;
    responseMs: number;
    /** Re-queued repeat after a miss — grades the attempt but doesn't touch FSRS/mastery. */
    practice?: boolean;
  } & LearnAnswerPayload,
) {
  return api.post<LearnAnswerResponse>('/api/learn/answer', args);
}

export function completeLearnSession(sessionId: number) {
  return api.post<LearnSummaryResponse>('/api/learn/session-complete', { sessionId });
}
