/**
 * Assigns a topic to the CEFR-J words that ship without one.
 *
 * The CEFR-J wordlist tags roughly a third of its entries with a topic from
 * the Threshold Level scheme (van Ek & Trim) — the same 14 categories this
 * script classifies into. The taxonomy is deliberately NOT invented here: the
 * tagged third is the ground truth the untagged two thirds are being matched
 * to, so both halves of the corpus end up on one scheme.
 *
 * `General` is the fifteenth option and it matters. A large part of the
 * untagged set is abstract vocabulary — ability, absolute, absorb — that
 * belongs to no concrete topic. Forcing those into "Food and drink" to avoid
 * an empty answer would produce a corpus that looks organised and teaches
 * nonsense, so the classifier is told to use General freely and the run
 * reports how often it does.
 *
 * Resumable: results append to the output file after every batch, and a rerun
 * skips words already in it. A 3,000-word run is ~50 API calls; losing them to
 * one network error would be silly.
 *
 * Usage:  npx tsx scripts/classifyWordTopics.ts <cefrj.csv> <out.json> [limit]
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';

/** The Threshold Level topics already present in the wordlist, plus General. */
export const TOPICS = [
  'Personal identification',
  'House and home, environment',
  'Daily life',
  'Free time, entertainment',
  'Travel',
  'Relations with other people',
  'Health and body care',
  'Education',
  'Shopping',
  'Food and drink',
  'Services',
  'Places',
  'Language',
  'Weather',
  'General',
] as const;

const BATCH_SIZE = 60;
const CONTENT_POS = new Set(['noun', 'adjective', 'verb', 'adverb']);
const LEVELS = new Set(['A1', 'A2', 'B1']);

export interface CefrRow {
  headword: string;
  pos: string;
  cefr: string;
  /** The Threshold Level category, or '' — the wordlist's primary scheme. */
  threshold: string;
  /** Threshold, falling back to the unrelated CoreInventory scheme. Use this
   * only to decide whether a word needs classifying at all; anything that
   * builds units off a single taxonomy must read `threshold`. */
  topic: string;
}

/** Splits a CSV line, honouring double-quoted fields. */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export function readCefrRows(csvPath: string): CefrRow[] {
  const lines = fs.readFileSync(csvPath, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const header = splitCsvLine(lines[0]).map((h) => h.trim());
  const col = (name: string) => header.indexOf(name);
  const [iHead, iPos, iCefr, iCore, iThr] = [col('headword'), col('pos'), col('CEFR'), col('CoreInventory 1'), col('Threshold')];

  return lines.slice(1).map((l) => {
    const f = splitCsvLine(l);
    return {
      // "a.m./A.M./am/AM" — the entry is one word with spelling variants; the
      // first is the form to teach.
      headword: (f[iHead] ?? '').split('/')[0].trim(),
      pos: (f[iPos] ?? '').trim(),
      cefr: (f[iCefr] ?? '').trim(),
      threshold: (f[iThr] ?? '').trim(),
      topic: ((f[iThr] ?? '').trim() || (f[iCore] ?? '').trim()),
    };
  }).filter((r) => r.headword);
}

/** The words this corpus can actually teach: content words at A1-B1. */
export function teachablePool(rows: CefrRow[]): CefrRow[] {
  return rows.filter((r) => LEVELS.has(r.cefr) && CONTENT_POS.has(r.pos));
}

const BatchSchema = z.object({
  assignments: z.array(z.object({ word: z.string(), topic: z.enum(TOPICS) })),
});

const SYSTEM = `You sort English vocabulary into topics for a vocabulary course for 11-12 year old students in Uzbekistan.

The topics are fixed — use these exact strings and nothing else:
${TOPICS.map((t) => `- ${t}`).join('\n')}

Rules:
- Pick the topic a learner would most naturally meet the word in. "menu" is Food and drink; "nurse" is Health and body care; "timetable" is Education.
- Use "General" for any word that is not tied to one topic — abstract nouns, general-purpose verbs and adverbs (ability, absolute, absorb, actually, almost). This is expected to be common. Do NOT stretch a word into a concrete topic to avoid answering General; a wrong topic is worse than General.
- Return every word you were given, exactly once, spelled exactly as given.`;

async function classifyBatch(client: Anthropic, words: CefrRow[]): Promise<Map<string, string>> {
  const listing = words.map((w) => `${w.headword} (${w.pos}, ${w.cefr})`).join('\n');
  const res = await client.messages.parse({
    model: 'claude-opus-5',
    max_tokens: 4000,
    output_config: { format: zodOutputFormat(BatchSchema), effort: 'low' },
    system: SYSTEM,
    messages: [{ role: 'user', content: `Sort these ${words.length} words:\n\n${listing}` }],
  });
  if (!res.parsed_output) throw new Error('classification did not parse');
  return new Map(res.parsed_output.assignments.map((a) => [a.word.toLowerCase(), a.topic]));
}

async function main() {
  const [csvPath, outPath, limitArg] = process.argv.slice(2);
  if (!csvPath || !outPath) {
    console.error('usage: classifyWordTopics.ts <cefrj.csv> <out.json> [limit]');
    process.exit(1);
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY is not set');
    process.exit(1);
  }

  const pool = teachablePool(readCefrRows(csvPath));
  const untagged = pool.filter((r) => !r.topic);

  const done: Record<string, string> = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, 'utf8'))
    : {};
  let todo = untagged.filter((r) => !(r.headword.toLowerCase() in done));
  if (limitArg) todo = todo.slice(0, Number(limitArg));

  console.log(`pool ${pool.length} | already tagged ${pool.length - untagged.length} | untagged ${untagged.length}`);
  console.log(`already classified ${Object.keys(done).length} | this run ${todo.length}`);

  const client = new Anthropic();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  for (let i = 0; i < todo.length; i += BATCH_SIZE) {
    const batch = todo.slice(i, i + BATCH_SIZE);
    let assigned: Map<string, string>;
    try {
      assigned = await classifyBatch(client, batch);
    } catch (err) {
      // One retry, then move on — a batch lost to a blip should not end a run
      // whose progress is on disk anyway.
      console.error(`  batch at ${i} failed, retrying:`, (err as Error).message);
      try {
        assigned = await classifyBatch(client, batch);
      } catch (err2) {
        console.error(`  batch at ${i} failed again, skipping:`, (err2 as Error).message);
        continue;
      }
    }

    let missing = 0;
    for (const w of batch) {
      const t = assigned.get(w.headword.toLowerCase());
      if (t) done[w.headword.toLowerCase()] = t;
      else missing++;
    }
    fs.writeFileSync(outPath, JSON.stringify(done, null, 1));
    const pct = Math.round((100 * Math.min(i + BATCH_SIZE, todo.length)) / todo.length);
    console.log(`  ${String(pct).padStart(3)}%  ${Object.keys(done).length} classified${missing ? `  (${missing} not returned)` : ''}`);
  }

  const counts = new Map<string, number>();
  for (const t of Object.values(done)) counts.set(t, (counts.get(t) ?? 0) + 1);
  console.log('\n--- assigned topics ---');
  for (const [t, c] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${t.padEnd(32)} ${c}`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
