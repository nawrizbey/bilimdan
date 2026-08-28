// Live Battle word-race (server/src/ws/battle.ts) — lets a typed word that
// isn't in a topic's seeded word list still count if it plausibly belongs to
// the topic. Mirrors aiExamples.ts's "hides itself with no key" convention:
// every call site must check isGeminiEnabled() (or just call wordFitsTopic,
// which already no-ops to `false` without a key) rather than assuming it's
// configured.
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_TIMEOUT_MS = 4000;

export function isGeminiEnabled(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

/** Asks Gemini whether `word` plausibly belongs to `topicLabel` (an English
 * category name, e.g. "Animals"). Returns false on any failure — missing
 * key, network error, timeout, or an unparseable response — since a battle
 * round must never hang or crash waiting on a third-party API. Worst case a
 * word that should have counted doesn't; that's far cheaper than the
 * reverse (crediting on a broken response). */
export async function wordFitsTopic(word: string, topicLabel: string): Promise<boolean> {
  if (!isGeminiEnabled()) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Does the single English word "${word}" belong to the topic category "${topicLabel}"? Answer with exactly one word: YES or NO.`,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0, maxOutputTokens: 5 },
        }),
      },
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === 'string' && text.trim().toUpperCase().startsWith('YES');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
