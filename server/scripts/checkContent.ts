/**
 * TASK.md D2 — audits server/content/*.json for the exact failure mode that
 * made the previous backlog's F5 necessary: quiz/listen/battle questions
 * that quietly reference vocabulary no longer in units.json after a content
 * edit. Run before every seed (`npm run check:content`), and in CI if one
 * ever exists for this repo — a red run here should block a seed, not just
 * warn.
 *
 *   npx tsx scripts/checkContent.ts
 *
 * Exits 0 with a summary if everything is consistent, exits 1 and prints
 * every problem found otherwise. Read-only — never touches the database or
 * the content files.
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
interface ListenQuestion {
  sentence: string;
  options: string[];
  correctIndex: number;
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

checkQuestionBank('quiz.json', load<McqQuestion[]>('quiz.json'), 'kaa');
checkQuestionBank('quiz-uz.json', load<McqQuestion[]>('quiz-uz.json'), 'uz');
checkQuestionBank('battle.json', load<McqQuestion[]>('battle.json'), 'kaa');
checkQuestionBank('battle-uz.json', load<McqQuestion[]>('battle-uz.json'), 'uz');

// --- 5. Orphaned listen questions ------------------------------------------
// Listen content is English-only end-to-end (TASK.md B2) — every option must
// be a real current word, and the correct option must actually appear in the
// sentence (that's the whole exercise: pick the word you heard).
const listenQuestions = load<ListenQuestion[]>('listen.json');
for (const [i, q] of listenQuestions.entries()) {
  for (const opt of q.options) {
    if (!validEn.has(opt)) {
      problems.push(`listen.json[${i}]: option "${opt}" is not a current word's English headword.`);
    }
  }
  const correct = q.options[q.correctIndex];
  if (correct && !new RegExp(`\\b${correct.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(q.sentence)) {
    problems.push(`listen.json[${i}]: correct option "${correct}" doesn't appear in the sentence — "${q.sentence}"`);
  }
}

// --- Report -----------------------------------------------------------------
console.log(`Checked ${units.length} units, ${allWords.length} words, and every quiz/battle/listen question bank.\n`);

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
