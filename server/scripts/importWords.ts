/**
 * TASK.md D2 — validates a CSV or JSON batch of new words into the exact row
 * shape `server/content/units.json` expects, checked against the same rules
 * `checkContent.ts` enforces on the corpus as a whole (so a batch that
 * passes here can't immediately fail the next check-content run).
 *
 * This tool does NOT decide which unit a word belongs to, or edit
 * units.json itself — content curation (which topic, which order) is a
 * human decision. It validates a batch and prints ready-to-paste JSON.
 *
 *   npx tsx scripts/importWords.ts <path-to.csv-or-.json>
 *
 * CSV columns (header row required): en,ipa,kaa,uz,example,emoji
 *   uz may be left blank (matches units.json's nullable Word.uz).
 * JSON input: an array of objects with the same fields.
 *
 * Exits 1 and prints every row's problems (1-based row numbers) without
 * printing any JSON if anything fails — partial/best-effort output would
 * invite pasting broken rows into units.json by accident.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CONTENT_DIR = join(__dirname, '../content');

interface UnitEntry {
  words?: { en: string }[];
}
interface ImportedWord {
  en: string;
  ipa: string;
  kaa: string;
  uz: string | null;
  example: string;
  emoji: string;
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h.trim()] = (cells[i] ?? '').trim()));
    return row;
  });
}

/** Minimal CSV cell splitter — handles quoted fields with embedded commas,
 * doesn't attempt the full RFC (escaped quotes inside quotes) since content
 * batches are simple word lists, not arbitrary spreadsheet exports. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (c === ',' && !inQuotes) {
      cells.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  cells.push(cur);
  return cells;
}

const graphemeSegmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Counts user-perceived characters, not code points — a flag emoji like 🇧🇷
 * is two Unicode code points (regional indicators) but one grapheme, and a
 * naive `[...s].length` check would wrongly reject every flag in the actual
 * word bank (country-topic words all use them). */
function isSingleGrapheme(s: string): boolean {
  return [...graphemeSegmenter.segment(s)].length === 1;
}

function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('Usage: npx tsx scripts/importWords.ts <path-to.csv-or-.json>');
    process.exit(1);
  }

  const raw = readFileSync(inputPath, 'utf8');
  const rows: Record<string, unknown>[] = inputPath.endsWith('.json') ? JSON.parse(raw) : parseCsv(raw);

  const units = JSON.parse(readFileSync(join(CONTENT_DIR, 'units.json'), 'utf8')) as UnitEntry[];
  const existingEn = new Set(units.flatMap((u) => u.words ?? []).map((w) => w.en));
  const batchEn = new Set<string>();

  const problems: string[] = [];
  const validated: ImportedWord[] = [];

  rows.forEach((row, i) => {
    const rowNum = i + 1;
    const en = String(row.en ?? '').trim();
    const ipa = String(row.ipa ?? '').trim();
    const kaa = String(row.kaa ?? '').trim();
    const uzRaw = row.uz;
    const uz = uzRaw === undefined || uzRaw === null || String(uzRaw).trim() === '' ? null : String(uzRaw).trim();
    const example = String(row.example ?? '').trim();
    const emoji = String(row.emoji ?? '').trim();

    if (!en) problems.push(`row ${rowNum}: missing "en"`);
    if (!ipa) problems.push(`row ${rowNum}: missing "ipa"`);
    if (!kaa) problems.push(`row ${rowNum}: missing "kaa"`);
    if (!example) problems.push(`row ${rowNum}: missing "example"`);
    if (!emoji) problems.push(`row ${rowNum}: missing "emoji"`);
    if (emoji && !isSingleGrapheme(emoji)) problems.push(`row ${rowNum} ("${en}"): "emoji" must be a single grapheme, got "${emoji}"`);
    if (en && !/^[/\[].*[/\]]$/.test(ipa) && ipa) {
      // Plausibility, not a strict IPA validator: expect it wrapped in / … / or [ … ].
      problems.push(`row ${rowNum} ("${en}"): "ipa" doesn't look like IPA (expected /…/ or […]) — got "${ipa}"`);
    }
    if (en && example && !example.toLowerCase().includes(en.toLowerCase().split(' ')[0])) {
      problems.push(`row ${rowNum} ("${en}"): example sentence doesn't contain the word — "${example}"`);
    }
    if (en && existingEn.has(en)) problems.push(`row ${rowNum}: "${en}" already exists in units.json`);
    if (en && batchEn.has(en)) problems.push(`row ${rowNum}: "${en}" is duplicated within this batch`);
    if (en) batchEn.add(en);

    if (en && ipa && kaa && example && emoji) {
      validated.push({ en, ipa, kaa, uz, example, emoji });
    }
  });

  if (problems.length > 0) {
    console.error(`${problems.length} problem(s) — fix these before importing:\n`);
    for (const p of problems) console.error(`  ✗ ${p}`);
    process.exit(1);
  }

  console.log(`// ${validated.length} validated word(s) — paste into the target unit's "words" array in server/content/units.json`);
  console.log(JSON.stringify(validated, null, 2));
}

main();
