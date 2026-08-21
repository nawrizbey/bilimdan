import { api } from './api';
import type { AiExampleResponse } from '../types/api';

let statusCache: Promise<boolean> | null = null;

/** Whether the server has an ANTHROPIC_API_KEY configured — checked once per
 * page load and cached, since it can't change during a session. Any failure
 * (network, server error) is treated as disabled: this gates a "nice to
 * have" button, never something the app should surface an error for. */
export function isAiExamplesEnabled(): Promise<boolean> {
  if (!statusCache) {
    statusCache = api
      .get<{ enabled: boolean }>('/api/ai/status')
      .then((r) => r.enabled)
      .catch(() => false);
  }
  return statusCache;
}

export function getAiExample(wordId: number) {
  return api.post<AiExampleResponse>('/api/ai/example', { wordId });
}
