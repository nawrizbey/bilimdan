/**
 * Fills in drafted translations for imported vocabulary.
 *
 * Reads `content/translations/u<unitId>.json` files and writes their fields
 * onto the matching words. It NEVER sets `reviewed`: these are drafts, and the
 * only thing that lifts the review gate is a person pressing approve in the
 * admin panel. Pre-filling the fields changes the reviewer's job from typing
 * to checking; it does not change who decides.
 *
 * Only empty fields are filled by default. A reviewer who has already edited a
 * word is the authority on it, and a rerun of this script must not overwrite
 * their work — pass --overwrite to force, which is for correcting a bad draft
 * batch before anyone has looked at it.
 *
 * Usage:  npx tsx scripts/applyTranslations.ts [--apply] [--overwrite] [file...]
 *         (dry run by default)
 */
import fs from 'node:fs';
import path from 'node:path';
import { prismaUnfiltered as prisma } from '../src/db';

interface DraftWord {
  en: string;
  ipa?: string;
  kaa?: string;
  uz?: string;
  example?: string;
  emoji?: string;
  /** Marks a gloss the drafter was unsure of, so review can start there. Not
   * stored — it exists to produce the list printed at the end of a run. */
  _low?: boolean;
}

interface DraftFile {
  unitId: number;
  titleEn?: string;
  words: DraftWord[];
}

const FIELDS = ['ipa', 'kaa', 'uz', 'example', 'emoji'] as const;

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const overwrite = args.includes('--overwrite');
  const explicit = args.filter((a) => !a.startsWith('--'));

  const dir = path.join(__dirname, '..', 'content', 'translations');
  const files = explicit.length
    ? explicit
    : fs
        .readdirSync(dir)
        .filter((f) => /^u\d+\.json$/.test(f))
        .map((f) => path.join(dir, f));

  let filled = 0;
  let skipped = 0;
  let missing = 0;
  const lowConfidence: string[] = [];

  for (const file of files) {
    const draft: DraftFile = JSON.parse(fs.readFileSync(file, 'utf8'));
    const rows = await prisma.word.findMany({ where: { unitId: draft.unitId } });
    const byEn = new Map(rows.map((r) => [r.en.toLowerCase(), r]));

    let unitFilled = 0;
    for (const d of draft.words) {
      const row = byEn.get(d.en.toLowerCase());
      if (!row) {
        missing++;
        console.warn(`  ${draft.unitId}: "${d.en}" — bunday so'z bo'limda yo'q`);
        continue;
      }
      if (d._low) lowConfidence.push(`${d.en} — ${d.kaa ?? ''}`);

      const data: Record<string, string | null> = {};
      for (const f of FIELDS) {
        const value = d[f];
        if (typeof value !== 'string' || value.trim() === '') continue;
        const existing = f === 'uz' ? (row.uz ?? '') : (row[f] as string);
        if (!overwrite && existing.trim() !== '') continue;
        data[f] = value.trim();
      }
      if (Object.keys(data).length === 0) {
        skipped++;
        continue;
      }
      if (apply) await prisma.word.update({ where: { id: row.id }, data });
      unitFilled++;
      filled++;
    }
    console.log(`  ${String(draft.unitId).padStart(4)}  ${(draft.titleEn ?? '').padEnd(44)} ${String(unitFilled).padStart(3)} to'ldirildi`);
  }

  console.log(`\n${apply ? "to'ldirildi" : "QURUQ YURISH (--apply bering)"}: ${filled} so'z`);
  if (skipped) console.log(`tegilmadi (allaqachon to'lgan): ${skipped}`);
  if (missing) console.log(`bo'limda topilmadi: ${missing}`);
  console.log('hech biri tasdiqlanmadi — hammasi review navbatida qoladi');

  if (lowConfidence.length) {
    console.log(`\n--- tarjimon ishonchi past bo'lgan ${lowConfidence.length} so'z, avval shularni tekshiring ---`);
    for (const l of lowConfidence) console.log(`  ${l}`);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
