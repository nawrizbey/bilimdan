/**
 * Turns the CEFR-J wordlist into units this platform can import.
 *
 * Only entries the wordlist itself tags with a Threshold Level topic are used
 * — 1,369 of them. The list also carries a second, unrelated topic scheme
 * ("CoreInventory") covering another ~240 words, and merging the two would put
 * half the corpus on one taxonomy and half on another, with overlapping and
 * differently-drawn categories. One scheme, consistently applied, is worth
 * more than 240 extra words.
 *
 * Every word comes out UNTRANSLATED: `kaa`, `uz`, `ipa`, `example` and `emoji`
 * are empty, and the importer writes them with `reviewed: false` so they stay
 * invisible to students until a person fills them in. The English headword and
 * its CEFR level are the only things this list can honestly supply.
 *
 * Usage:  npx tsx scripts/buildCefrjCorpus.ts <cefrj.csv> <out.json>
 */
import fs from 'node:fs';
import { readCefrRows, teachablePool, type CefrRow } from './classifyWordTopics';

/** Minimum words for a unit to stand on its own; below this it folds into the
 * same topic's largest level, because a two-word unit is not a lesson. */
const MIN_UNIT_SIZE = 10;

const LEVELS = ['A1', 'A2', 'B1'] as const;
type Level = (typeof LEVELS)[number];

/** Topic labels. English is the wordlist's own; the other two are translations
 * of a category name and are the one piece of authored language here — short,
 * reviewable at a glance, and unlike the vocabulary itself they are not what
 * the student is being taught. */
const TOPIC_META: Record<string, { key: string; emoji: string; uz: string; kaa: string }> = {
  'Personal identification': { key: 'personal', emoji: '🪪', uz: "Shaxsiy ma'lumot", kaa: "Jeke maǵlıwmat" },
  'House and home, environment': { key: 'home', emoji: '🏠', uz: 'Uy va atrof-muhit', kaa: 'Úy hám átirap' },
  'Daily life': { key: 'daily', emoji: '☀️', uz: 'Kundalik hayot', kaa: 'Kúndelik turmıs' },
  'Free time, entertainment': { key: 'freetime', emoji: '🎬', uz: "Bo'sh vaqt", kaa: 'Bos waqıt' },
  Travel: { key: 'travel', emoji: '✈️', uz: 'Sayohat', kaa: 'Sayaxat' },
  'Relations with other people': { key: 'relations', emoji: '🤝', uz: 'Odamlar bilan munosabat', kaa: 'Adamlar menen qatnas' },
  'Health and body care': { key: 'health', emoji: '🩺', uz: 'Salomatlik va tana', kaa: 'Densawlıq hám dene' },
  Education: { key: 'education', emoji: '🎓', uz: "Ta'lim", kaa: 'Bilimlendiriw' },
  Shopping: { key: 'shopping', emoji: '🛒', uz: 'Xarid', kaa: 'Sawda' },
  'Food and drink': { key: 'food', emoji: '🍎', uz: 'Ovqat va ichimlik', kaa: 'Awqat hám ishimlik' },
  Services: { key: 'services', emoji: '🏦', uz: 'Xizmatlar', kaa: 'Xızmetler' },
  Places: { key: 'places', emoji: '📍', uz: 'Joylar', kaa: 'Orınlar' },
  Language: { key: 'language', emoji: '🗣️', uz: 'Til', kaa: 'Til' },
  Weather: { key: 'weather', emoji: '🌦️', uz: 'Ob-havo', kaa: 'Hawa rayı' },
};

export interface CorpusWord {
  en: string;
  pos: string;
}

export interface CorpusUnit {
  key: string;
  level: Level;
  title: string;
  titleEn: string;
  titleUz: string;
  emoji: string;
  order: number;
  source: { list: string; scheme: string; cefr: Level };
  words: CorpusWord[];
}

/** Groups the Threshold-tagged pool into (topic, level) units, folding any
 * unit under MIN_UNIT_SIZE into the largest unit of the same topic. */
export function buildUnits(pool: CefrRow[]): CorpusUnit[] {
  const byTopic = new Map<string, Map<Level, CefrRow[]>>();
  for (const r of pool) {
    // `threshold`, not `topic`: the latter falls back to CoreInventory, a
    // different scheme whose category names partly overlap. Reading it here
    // would quietly mix the two taxonomies this file exists to keep apart.
    if (!r.threshold || !(r.threshold in TOPIC_META)) continue;
    if (!LEVELS.includes(r.cefr as Level)) continue;
    const levels = byTopic.get(r.threshold) ?? new Map<Level, CefrRow[]>();
    const bucket = levels.get(r.cefr as Level) ?? [];
    bucket.push(r);
    levels.set(r.cefr as Level, bucket);
    byTopic.set(r.threshold, levels);
  }

  const units: CorpusUnit[] = [];
  for (const [topic, levels] of byTopic) {
    const meta = TOPIC_META[topic];
    const sized = [...levels.entries()].sort((a, b) => b[1].length - a[1].length);
    const biggest = sized[0][0];
    for (const [lv, rows] of levels) {
      if (rows.length < MIN_UNIT_SIZE && lv !== biggest) {
        levels.get(biggest)!.push(...rows);
        levels.set(lv, []);
      }
    }
    for (const lv of LEVELS) {
      const rows = levels.get(lv) ?? [];
      if (rows.length === 0) continue;
      const seen = new Set<string>();
      const words = rows
        .map((r) => ({ en: r.headword, pos: r.pos }))
        .filter((w) => {
          const k = w.en.toLowerCase();
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        })
        .sort((a, b) => a.en.localeCompare(b.en));
      units.push({
        key: `${meta.key}_${lv.toLowerCase()}`,
        level: lv,
        title: `${meta.kaa} · ${lv}`,
        titleEn: `${topic} · ${lv}`,
        titleUz: `${meta.uz} · ${lv}`,
        emoji: meta.emoji,
        order: 0,
        source: { list: 'CEFR-J Wordlist 1.6 (Tono, TUFS)', scheme: 'Threshold Level (van Ek & Trim)', cefr: lv },
        words,
      });
    }
  }

  // Level first, then largest topic first — a learner meets every A1 topic
  // before any A2 one, which is what "step by step" has to mean when the
  // grading is by level rather than by book unit.
  units.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || b.words.length - a.words.length);
  units.forEach((u, i) => { u.order = i + 1; });
  return units;
}

function main() {
  const [csvPath, outPath] = process.argv.slice(2);
  if (!csvPath || !outPath) {
    console.error('usage: buildCefrjCorpus.ts <cefrj.csv> <out.json>');
    process.exit(1);
  }
  const units = buildUnits(teachablePool(readCefrRows(csvPath)));
  fs.writeFileSync(outPath, JSON.stringify(units, null, 1) + '\n');

  const total = units.reduce((n, u) => n + u.words.length, 0);
  console.log(`${units.length} units, ${total} words -> ${outPath}\n`);
  let lv = '';
  for (const u of units) {
    if (u.level !== lv) { lv = u.level; console.log(`  --- ${lv} ---`); }
    console.log(`  ${String(u.order).padStart(2)}. ${u.emoji} ${u.titleEn.padEnd(42)} ${String(u.words.length).padStart(3)} words`);
  }
}

if (require.main === module) main();
