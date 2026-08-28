import Anthropic from '@anthropic-ai/sdk';

// Live Battle word-race (server/src/ws/battle.ts) — lets a typed word that
// isn't in a topic's seeded word list still count if it plausibly belongs to
// the topic. Reuses the same ANTHROPIC_API_KEY as aiExamples.ts (TASK.md D1)
// and its "hides itself with no key" convention — every call site can just
// call wordFitsTopic(), which already no-ops to `false` without a key.
//
// (Originally built against the Gemini API, but Google's consumer
// generativelanguage.googleapis.com endpoint rejects requests from the
// production VPS's region — "User location is not supported for the API
// use." Anthropic's API has no such restriction and is already configured
// and working in production for aiExamples.ts, so this reuses that.)
export function isWordCheckEnabled(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

let cachedClient: Anthropic | null = null;
function getClient(): Anthropic {
  if (!cachedClient) cachedClient = new Anthropic();
  return cachedClient;
}

const CHECK_TIMEOUT_MS = 8000;

/** Asks Claude whether `word` plausibly belongs to `topicLabel` (an English
 * category name, e.g. "Animals"). Returns false on any failure — missing
 * key, network error, timeout, or an unparseable response — since a battle
 * round must never hang or crash waiting on a third-party API. Worst case a
 * word that should have counted doesn't; that's far cheaper than the
 * reverse (crediting on a broken response). */
export async function wordFitsTopic(word: string, topicLabel: string): Promise<boolean> {
  if (!isWordCheckEnabled()) return false;
  try {
    const response = await getClient().messages.create(
      {
        model: 'claude-opus-5',
        max_tokens: 16,
        output_config: { effort: 'low' },
        system:
          "You are a strict yes/no classifier for a children's English vocabulary game. Reply with exactly one word: YES or NO — nothing else.",
        messages: [
          {
            role: 'user',
            content: `Does the single English word "${word}" belong to the topic category "${topicLabel}"? Answer YES or NO.`,
          },
        ],
      },
      { timeout: CHECK_TIMEOUT_MS },
    );
    const textBlock = response.content.find((b) => b.type === 'text');
    const text = textBlock?.type === 'text' ? textBlock.text : '';
    return text.trim().toUpperCase().startsWith('YES');
  } catch {
    return false;
  }
}
