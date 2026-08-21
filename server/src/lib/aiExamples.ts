import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { WordLang } from './wordText';

// TASK.md D1 — thin AI slice: fresh example sentences for a hard word,
// tuned to the student's FSRS level. Every call site MUST check
// `isAiEnabled()` before touching the client — with no ANTHROPIC_API_KEY
// the feature hides itself entirely rather than erroring (the task's own
// acceptance bar), and constructing `new Anthropic()` with no key present
// is exactly the case we never want to reach.

export function isAiEnabled(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

let cachedClient: Anthropic | null = null;
function getClient(): Anthropic {
  if (!cachedClient) cachedClient = new Anthropic();
  return cachedClient;
}

const WordExamplesSchema = z.object({
  examples: z
    .array(
      z.object({
        en: z.string().min(3).max(200),
        gloss: z.string().min(1).max(200),
      }),
    )
    .length(2),
});

export interface ExampleSentence {
  en: string;
  gloss: string;
}

const LANG_NAME: Record<WordLang, string> = { kaa: 'Karakalpak', uz: 'Uzbek' };

// A defensive backstop, not a full moderation pipeline — the system prompt
// already constrains content to a 10-12-year-old audience; this just catches
// an obvious slip before it ever reaches a student. Whole-word, case-insensitive.
const BLOCKED_WORDS = [
  'kill', 'killed', 'killing', 'death', 'dead', 'die', 'died', 'dying',
  'blood', 'bloody', 'gun', 'knife', 'weapon', 'war', 'fight', 'violence',
  'sex', 'sexual', 'naked', 'drug', 'drugs', 'alcohol', 'beer', 'wine', 'drunk',
  'hate', 'stupid', 'idiot', 'dumb', 'suicide', 'scary', 'terrify', 'nightmare',
];
const BLOCKED_PATTERN = new RegExp(`\\b(${BLOCKED_WORDS.join('|')})\\b`, 'i');

function containsTargetWord(sentence: string, en: string): boolean {
  // Mirrors scripts/checkContent.ts's own leniency: only the first token of
  // a multi-word headword is checked, so a legitimately inflected sentence
  // ("helps others" for "help others") never fails validation.
  return sentence.toLowerCase().includes(en.toLowerCase().split(' ')[0]);
}

function isSafeAndValid(examples: ExampleSentence[], en: string): boolean {
  return examples.every((e) => containsTargetWord(e.en, en) && !BLOCKED_PATTERN.test(e.en) && !BLOCKED_PATTERN.test(e.gloss));
}

const SYSTEM_PROMPT = `You write short example sentences for an English vocabulary app used by 10-12-year-old students in Karakalpakstan, Uzbekistan.

Rules:
- Exactly 2 example sentences per request, each using the target English word naturally.
- CEFR level A1-A2: short, simple sentences a beginner can follow.
- Content must be wholesome and age-appropriate for 10-12-year-olds: everyday life, school, family, animals, nature, hobbies. No violence, fear, romance, or any mature theme.
- For each sentence, also give a natural, accurate translation (gloss) of that same sentence into the requested language.
- The two sentences must be different from each other in situation, not just wording.`;

function buildUserPrompt(en: string, level: number, lang: WordLang): string {
  const difficulty = level <= 1 ? 'very simple, short sentences (5-8 words)' : level <= 3 ? 'simple sentences (6-10 words)' : 'slightly richer sentences (8-12 words), still A1-A2';
  return `Target English word: "${en}"
Student's mastery level: ${level}/5 — use ${difficulty}.
Gloss language: ${LANG_NAME[lang]}

Write exactly 2 example sentences using "${en}", each with its ${LANG_NAME[lang]} gloss.`;
}

/** Calls Claude once and validates the result; throws on any failure so the
 * caller can retry once, then fall back to the word's static example. Never
 * throws for a missing API key — check `isAiEnabled()` before calling. */
async function callOnce(en: string, level: number, lang: WordLang): Promise<ExampleSentence[]> {
  const response = await getClient().messages.parse({
    model: 'claude-opus-5',
    max_tokens: 500,
    output_config: { format: zodOutputFormat(WordExamplesSchema), effort: 'low' },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildUserPrompt(en, level, lang) }],
  });
  if (!response.parsed_output) throw new Error('AI response failed to parse');
  const { examples } = response.parsed_output;
  if (!isSafeAndValid(examples, en)) throw new Error('AI response failed content/word validation');
  return examples;
}

/** One retry on any failure (parse, validation, or API error) — a jury-facing
 * feature should recover from one bad generation before giving up. The
 * route layer falls back to the word's static example if this still throws. */
export async function generateWordExamples(en: string, level: number, lang: WordLang): Promise<ExampleSentence[]> {
  try {
    return await callOnce(en, level, lang);
  } catch {
    return await callOnce(en, level, lang);
  }
}
