/**
 * TASK.md D2 — audits server/content/*.json for the exact failure mode that
 * made the previous backlog's F5 necessary: battle questions that quietly
 * reference vocabulary no longer in units.json after a content edit, and
 * topic exercises whose answer key stops matching their own data. Run before
 * every seed (`npm run check:content`), and in CI if one ever exists for this
 * repo — a red run here should block a seed, not just warn.
 *
 *   npx tsx scripts/checkContent.ts
 *
 * Exits 0 with a summary if everything is consistent, exits 1 and prints
 * every problem found otherwise. Read-only — never touches the database or
 * the content files.
 *
 * This script is `npm run seed`'s `pre` hook, so anything it reads must
 * actually exist: it once still loaded quiz.json/quiz-uz.json/listen.json
 * after those modules were removed, which made the ENOENT abort the seed
 * itself. Only add a `load()` for a file the repo really ships.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CONTENT_DIR = join(__dirname, '../content');
function load<T>(file: string): T {
  return JSON.parse(readFileSync(join(CONTENT_DIR, file), 'utf8')) as T;
}

interface WordEntry {
  en: string;
  ipa: string;
  kaa: string;
  uz?: string | null;
  ru?: string | null;
  example: string;
  emoji: string;
}
interface UnitEntry {
  title: string;
  order: number;
  emoji: string;
  source?: { book: string; unit: number; page: number };
  words?: WordEntry[];
}
interface McqQuestion {
  question: string;
  options: string[];
  correctIndex: number;
}

/** Mirrors the runtime shapes in server/src/lib/topics.ts, but deliberately
 * loose (`data`/`answer` as records): this script's whole job is to catch
 * files that DON'T match the typed contract, so it must be able to inspect a
 * malformed one instead of assuming it away. */
interface LocalizedText {
  kaa: string;
  uz: string;
  en: string;
}
interface TopicExerciseEntry {
  id: string;
  type: string;
  grammarRef: number | null;
  prompt: LocalizedText;
  data: Record<string, unknown>;
  answer: Record<string, unknown>;
}
interface TopicEntry {
  grade: string;
  unit: number;
  title: string;
  grammar: { focus: string; explain: LocalizedText; examples: string[] }[];
  sayIt: { focus: string; explain: LocalizedText; items: string[] };
  reading?: { title: string; passage: string }[];
  exercises: TopicExerciseEntry[];
}

const problems: string[] = [];
const warnings: string[] = [];

const units = load<UnitEntry[]>('units.json');
const allWords = units.flatMap((u) => u.words ?? []);

// --- 1. Duplicate `en` headwords across the whole corpus -----------------
const enSeen = new Map<string, number>();
for (const w of allWords) enSeen.set(w.en, (enSeen.get(w.en) ?? 0) + 1);
for (const [en, count] of enSeen) {
  if (count > 1) problems.push(`Duplicate English word "${en}" appears ${count} times across units.json.`);
}

// --- 2. Missing translations / malformed rows -----------------------------
for (const u of units) {
  for (const w of u.words ?? []) {
    if (!w.kaa || !w.kaa.trim()) problems.push(`"${w.en}" (${u.title}) has no kaa translation.`);
    if (w.uz === undefined || w.uz === null || !w.uz.trim()) warnings.push(`"${w.en}" (${u.title}) has no uz translation.`);
    if (!w.ipa || !w.ipa.trim()) problems.push(`"${w.en}" (${u.title}) has no ipa.`);
    if (!w.example || !w.example.toLowerCase().includes(w.en.toLowerCase().split(' ')[0])) {
      // Multi-word terms ("help others") often show up inflected in the example
      // ("helps others") — only the first token is checked, and only as a warning,
      // not a hard failure, to avoid false positives on real inflected sentences.
      warnings.push(`"${w.en}" (${u.title}): example sentence may not actually contain the word — "${w.example}"`);
    }
    if (!w.emoji || [...w.emoji].length === 0) problems.push(`"${w.en}" (${u.title}) has no emoji.`);
  }
}

// --- 3. Unit-size imbalance ------------------------------------------------
const sizes = units.map((u) => (u.words ?? []).length);
const nonEmptySizes = sizes.filter((s) => s > 0);
if (nonEmptySizes.length > 0) {
  const median = [...nonEmptySizes].sort((a, b) => a - b)[Math.floor(nonEmptySizes.length / 2)];
  for (const u of units) {
    const size = (u.words ?? []).length;
    if (size === 0) continue; // a unit still being authored — not a corpus problem
    if (Math.abs(size - median) > 3) {
      warnings.push(`Unit "${u.title}" has ${size} words, far from the ${median}-word median — check it's intentional.`);
    }
  }
}

// --- 4. Orphaned quiz/battle questions ------------------------------------
// Mirrors the exact two prompt patterns TASK.md's F5 established:
//   '"<en>" sóziniń awdarması qaysı?'  -- options are translations
//   '"<kaa/uz>" inglizshede qalay aytıladı?' -- options are English words
const enToKaa = new Map(allWords.map((w) => [w.en, w.kaa]));
const enToUz = new Map(allWords.map((w) => [w.en, w.uz ?? w.kaa]));
const kaaToEn = new Map(allWords.map((w) => [w.kaa, w.en]));
const uzToEn = new Map(allWords.map((w) => [w.uz ?? w.kaa, w.en]));
const validEn = new Set(allWords.map((w) => w.en));

function checkQuestionBank(name: string, questions: McqQuestion[], translationDir: 'kaa' | 'uz') {
  const enToTranslation = translationDir === 'kaa' ? enToKaa : enToUz;
  const translationToEn = translationDir === 'kaa' ? kaaToEn : uzToEn;

  for (const [i, q] of questions.entries()) {
    const quoted = /"([^"]+)"/.exec(q.question)?.[1];
    if (!quoted) {
      problems.push(`${name}[${i}]: question has no quoted term — "${q.question}"`);
      continue;
    }
    const correct = q.options[q.correctIndex];
    if (correct === undefined) {
      problems.push(`${name}[${i}]: correctIndex ${q.correctIndex} is out of range for ${q.options.length} options.`);
      continue;
    }

    if (q.question.includes('awdarması qaysı')) {
      // en -> translation direction
      if (!validEn.has(quoted)) {
        problems.push(`${name}[${i}]: target word "${quoted}" no longer exists in units.json.`);
        continue;
      }
      const expected = enToTranslation.get(quoted);
      if (expected !== correct) {
        problems.push(`${name}[${i}]: correct option "${correct}" doesn't match "${quoted}"'s current ${translationDir} translation "${expected}".`);
      }
    } else if (q.question.includes('inglizshede qalay aytıladı')) {
      // translation -> en direction
      const en = translationToEn.get(quoted);
      if (!en) {
        problems.push(`${name}[${i}]: quoted term "${quoted}" doesn't match any current word's ${translationDir} translation.`);
        continue;
      }
      if (correct !== en) {
        problems.push(`${name}[${i}]: correct option "${correct}" doesn't match "${quoted}"'s current English word "${en}".`);
      }
    } else {
      warnings.push(`${name}[${i}]: unrecognized question phrasing, skipped — "${q.question}"`);
    }
  }
}

checkQuestionBank('battle.json', load<McqQuestion[]>('battle.json'), 'kaa');
checkQuestionBank('battle-uz.json', load<McqQuestion[]>('battle-uz.json'), 'uz');

// --- 5. Topic content ("Taza tema úyreniw") --------------------------------
// docs/new-topic-spec.md is the authoritative contract. Unlike words and
// battle questions, topic exercises never reach the database — the content
// file IS production data, shipped by rsync — so a bad answer key here is
// live the moment the server restarts, with no seed step in between to catch
// it. That makes these the checks most worth having.
const TOPIC_FILES = ['topics-g5.json', 'topics-g6.json'];
const TOPIC_TYPES = new Set([
  'mcq_word',
  'fill_blank_box',
  'sentence_order',
  'match_pairs',
  'true_false',
  'transform',
  'type_answer',
  'event_order',
]);
const BLANK = '___';

const topics = TOPIC_FILES.flatMap((file) => load<TopicEntry[]>(file).map((t) => ({ file, topic: t })));
const unitOrders = new Set(units.map((u) => u.order));
const seenUnits = new Map<number, string>();
const seenExerciseIds = new Map<string, string>();
let topicExerciseCount = 0;

/** Trailing sentence punctuation is authored on the answer but not on the
 * individual order-tokens, so token comparisons normalize it away. */
function stripPunct(s: string): string {
  return s.trim().replace(/[.?!,]+$/, '');
}

function checkLocalized(where: string, text: LocalizedText | undefined) {
  for (const lang of ['kaa', 'uz', 'en'] as const) {
    if (typeof text?.[lang] !== 'string' || !text[lang].trim()) {
      problems.push(`${where}: missing ${lang} text.`);
    }
  }
}

for (const { file, topic } of topics) {
  const where = `${file} unit ${topic.unit}`;

  if (!Number.isInteger(topic.unit)) {
    problems.push(`${where}: 'unit' must be an integer.`);
    continue;
  }
  const duplicateOf = seenUnits.get(topic.unit);
  if (duplicateOf) {
    problems.push(`${where}: unit ${topic.unit} is already defined in ${duplicateOf}.`);
  }
  seenUnits.set(topic.unit, file);
  if (!unitOrders.has(topic.unit)) {
    // The module reads unit titles/emojis from the DB by `order` — a topic
    // with no matching unit renders with a placeholder title instead.
    problems.push(`${where}: no unit with order ${topic.unit} exists in units.json.`);
  }

  topic.grammar?.forEach((g, i) => checkLocalized(`${where} grammar[${i}] ("${g.focus}")`, g.explain));
  checkLocalized(`${where} sayIt ("${topic.sayIt?.focus}")`, topic.sayIt?.explain);
  topic.reading?.forEach((r, i) => {
    if (!r.title?.trim()) problems.push(`${where} reading[${i}]: title is empty.`);
    if (!r.passage?.trim()) problems.push(`${where} reading[${i}]: passage is empty.`);
  });

  for (const e of topic.exercises ?? []) {
    topicExerciseCount++;
    const at = `${where} ${e.id}`;

    // Ids are the award-once key persisted in TopicProgress.answeredIds, so a
    // collision across topics would let one topic's answer silently satisfy
    // another's — and a mismatched prefix is the tell-tale of a copy-paste
    // between two units.
    const previous = seenExerciseIds.get(e.id);
    if (previous) problems.push(`${at}: duplicate exercise id, already used in ${previous}.`);
    seenExerciseIds.set(e.id, where);
    if (!new RegExp(`^g${topic.grade}-u${topic.unit}-e\\d{2}$`).test(e.id)) {
      problems.push(`${at}: id doesn't match this topic — expected g${topic.grade}-u${topic.unit}-eNN.`);
    }

    if (!TOPIC_TYPES.has(e.type)) {
      problems.push(`${at}: unknown exercise type "${e.type}".`);
      continue;
    }
    checkLocalized(`${at} prompt`, e.prompt);

    if (e.grammarRef !== null) {
      const refOk = Number.isInteger(e.grammarRef) && e.grammarRef >= 0 && e.grammarRef < (topic.grammar?.length ?? 0);
      if (!refOk) {
        problems.push(`${at}: grammarRef ${e.grammarRef} is out of range for ${topic.grammar?.length ?? 0} grammar block(s).`);
      }
    }

    const data = e.data ?? {};
    const answer = e.answer ?? {};

    switch (e.type) {
      case 'mcq_word': {
        const options = data.options as string[] | undefined;
        const sentence = data.sentence as string | undefined;
        if (!Array.isArray(options) || options.length < 2) {
          problems.push(`${at}: needs at least 2 options.`);
          break;
        }
        // Two legitimate shapes share this type: a cloze sentence with a
        // "___" blank (the original grammar-drill use), and a bare reading-
        // comprehension question with no blank at all (docs/new-topic-spec.md
        // §7) — `BlankedSentence` on the client renders the latter correctly
        // with no gap box, so both are valid; only a genuinely empty sentence
        // is a problem.
        if (!sentence?.trim()) problems.push(`${at}: sentence is empty.`);
        const idx = answer.correctIndex;
        if (!Number.isInteger(idx) || (idx as number) < 0 || (idx as number) >= options.length) {
          problems.push(`${at}: correctIndex ${idx} is out of range for ${options.length} options.`);
        }
        break;
      }

      case 'fill_blank_box': {
        const bank = data.bank as string[] | undefined;
        const sentence = data.sentence as string | undefined;
        const text = answer.text as string | undefined;
        if (!Array.isArray(bank) || bank.length < 2) {
          problems.push(`${at}: needs a word bank of at least 2 entries.`);
          break;
        }
        if (!sentence?.includes(BLANK)) problems.push(`${at}: sentence has no "${BLANK}" blank — "${sentence}"`);
        // The student can only click bank entries, so an answer outside the
        // bank is literally unanswerable.
        if (typeof text !== 'string' || !bank.some((b) => stripPunct(b) === stripPunct(text))) {
          problems.push(`${at}: answer "${text}" is not one of the word-bank entries ${JSON.stringify(bank)}.`);
        }
        break;
      }

      case 'sentence_order': {
        const tokens = data.tokens as string[] | undefined;
        const text = answer.text as string | undefined;
        if (!Array.isArray(tokens) || tokens.length < 2) {
          problems.push(`${at}: needs at least 2 tokens.`);
          break;
        }
        if (typeof text !== 'string') {
          problems.push(`${at}: answer.text is missing.`);
          break;
        }
        // Same reason as the bank check: the answer has to be buildable from
        // exactly the tiles the student is given, no more and no fewer.
        const fromAnswer = stripPunct(text).split(/\s+/).map(stripPunct).sort().join('|');
        const fromTokens = tokens.map(stripPunct).sort().join('|');
        if (fromAnswer !== fromTokens) {
          problems.push(`${at}: answer "${text}" is not a rearrangement of the tokens ${JSON.stringify(tokens)}.`);
        }
        break;
      }

      case 'match_pairs': {
        const left = data.left as string[] | undefined;
        const right = data.right as string[] | undefined;
        const pairs = answer.pairs as [number, number][] | undefined;
        if (!Array.isArray(left) || !Array.isArray(right) || left.length === 0 || left.length !== right.length) {
          problems.push(`${at}: left/right must be non-empty arrays of the same length.`);
          break;
        }
        const shapeOk =
          Array.isArray(pairs) &&
          pairs.every((p) => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1]));
        if (!shapeOk) {
          problems.push(`${at}: answer.pairs must be an array of [leftIndex, rightIndex].`);
          break;
        }
        // A perfect matching: every left item paired exactly once with a
        // distinct right item. Anything else leaves an unmatchable tile.
        const lefts = new Set(pairs.map((p) => p[0]));
        const rights = new Set(pairs.map((p) => p[1]));
        const inRange = pairs.every((p) => p[0] >= 0 && p[0] < left.length && p[1] >= 0 && p[1] < right.length);
        if (pairs.length !== left.length || lefts.size !== left.length || rights.size !== right.length || !inRange) {
          problems.push(`${at}: pairs ${JSON.stringify(pairs)} don't form a one-to-one matching of ${left.length} items.`);
        }
        break;
      }

      case 'true_false': {
        if (typeof data.statement !== 'string' || !data.statement.trim()) problems.push(`${at}: statement is empty.`);
        if (typeof answer.value !== 'boolean') problems.push(`${at}: answer.value must be true or false.`);
        const labels = data.labels;
        if (labels !== undefined) {
          const validLabels = Array.isArray(labels) && labels.length === 2 && labels.every((l) => typeof l === 'string' && l.trim());
          if (!validLabels) problems.push(`${at}: labels, if present, must be exactly two non-empty strings.`);
        }
        break;
      }

      case 'event_order': {
        const events = data.events as string[] | undefined;
        const order = answer.order as number[] | undefined;
        if (!Array.isArray(events) || events.length < 2) {
          problems.push(`${at}: needs at least 2 events.`);
          break;
        }
        // A permutation of 0..events.length-1: same one-to-one shape check
        // match_pairs uses for its pairs, applied to a flat index list instead.
        const validOrder =
          Array.isArray(order) &&
          order.length === events.length &&
          new Set(order).size === events.length &&
          order.every((i) => Number.isInteger(i) && i >= 0 && i < events.length);
        if (!validOrder) {
          problems.push(`${at}: answer.order must be a permutation of 0..${events.length - 1} (one entry per event).`);
        }
        break;
      }

      case 'transform': {
        if (typeof data.prompt !== 'string' || !data.prompt.trim()) problems.push(`${at}: prompt is empty.`);
        if (typeof answer.text !== 'string' || !answer.text.trim()) problems.push(`${at}: answer.text is empty.`);
        break;
      }

      case 'type_answer': {
        const accept = answer.accept as string[] | undefined;
        if (typeof data.question !== 'string' || !data.question.trim()) problems.push(`${at}: question is empty.`);
        if (!Array.isArray(accept) || accept.length === 0 || accept.some((a) => typeof a !== 'string' || !a.trim())) {
          problems.push(`${at}: answer.accept must be a non-empty array of non-empty strings.`);
        }
        break;
      }
    }
  }
}

// --- Report -----------------------------------------------------------------
console.log(
  `Checked ${units.length} units, ${allWords.length} words, both battle question banks, ` +
    `and ${topics.length} topics (${topicExerciseCount} exercises).\n`,
);

if (warnings.length > 0) {
  console.log(`${warnings.length} warning(s):`);
  for (const w of warnings) console.log(`  ⚠ ${w}`);
  console.log('');
}

if (problems.length > 0) {
  console.error(`${problems.length} problem(s) found:`);
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exitCode = 1;
} else {
  console.log('✓ No problems found. Safe to seed.');
}
