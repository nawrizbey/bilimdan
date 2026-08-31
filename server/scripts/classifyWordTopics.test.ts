import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TOPICS, readCefrRows, teachablePool } from './classifyWordTopics';

/** Writes a throwaway CSV in the CEFR-J column order and returns its path. */
function fixture(body: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cefrj-'));
  const p = path.join(dir, 'rows.csv');
  fs.writeFileSync(p, 'headword,pos,CEFR,CoreInventory 1,CoreInventory 2,Threshold\n' + body);
  return p;
}

describe('readCefrRows', () => {
  test('keeps only the first spelling of a variant entry', () => {
    // The real file has rows like `a.m./A.M./am/AM` — one word, four
    // spellings. Teaching four flashcards for it would be wrong.
    const rows = readCefrRows(fixture('a.m./A.M./am/AM,adverb,A1,,,\n'));
    assert.equal(rows[0].headword, 'a.m.');
  });

  test('prefers the Threshold topic over CoreInventory when both are set', () => {
    const rows = readCefrRows(fixture('menu,noun,A2,Objects and rooms,,Food and drink\n'));
    assert.equal(rows[0].topic, 'Food and drink');
  });

  test('falls back to CoreInventory when Threshold is blank', () => {
    const rows = readCefrRows(fixture('desk,noun,A1,Objects and rooms,,\n'));
    assert.equal(rows[0].topic, 'Objects and rooms');
  });

  test('reports no topic when neither column is set', () => {
    const rows = readCefrRows(fixture('absolute,adjective,B1,,,\n'));
    assert.equal(rows[0].topic, '');
  });

  test('handles a quoted field containing a comma', () => {
    const rows = readCefrRows(fixture('house,noun,A1,,,"House and home, environment"\n'));
    assert.equal(rows[0].topic, 'House and home, environment');
  });

  test('strips a UTF-8 BOM rather than mangling the first column name', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cefrj-bom-'));
    const p = path.join(dir, 'bom.csv');
    fs.writeFileSync(p, '﻿headword,pos,CEFR,CoreInventory 1,CoreInventory 2,Threshold\ncat,noun,A1,,,\n');
    assert.equal(readCefrRows(p)[0].headword, 'cat');
  });

  test('drops blank rows instead of emitting empty headwords', () => {
    const rows = readCefrRows(fixture('cat,noun,A1,,,\n\n,,,,,\n'));
    assert.deepEqual(rows.map((r) => r.headword), ['cat']);
  });
});

describe('teachablePool', () => {
  const rows = readCefrRows(
    fixture(
      [
        'cat,noun,A1,,,',
        'happy,adjective,A2,,,',
        'run,verb,B1,,,',
        'quickly,adverb,A2,,,',
        'the,determiner,A1,,,', // function word — not flashcard material
        'and,conjunction,A1,,,',
        'abandon,verb,B2,,,', // above the range these grades cover
      ].join('\n') + '\n',
    ),
  );

  test('keeps content words and drops function words', () => {
    assert.deepEqual(teachablePool(rows).map((r) => r.headword).sort(), ['cat', 'happy', 'quickly', 'run']);
  });

  test('drops B2, which is past what grades 5-6 are being taught', () => {
    assert.equal(teachablePool(rows).some((r) => r.cefr === 'B2'), false);
  });
});

describe('TOPICS', () => {
  test('is the Threshold scheme plus exactly one escape hatch', () => {
    assert.equal(TOPICS.length, 15);
    assert.equal(TOPICS.at(-1), 'General');
    assert.equal(new Set(TOPICS).size, TOPICS.length, 'no duplicates');
  });

  test('every topic the wordlist already uses in Threshold is one we classify into', () => {
    // If the shipped data ever gains a Threshold category this list lacks,
    // the tagged and classified halves would end up on different taxonomies.
    for (const t of ['Personal identification', 'Food and drink', 'House and home, environment', 'Weather']) {
      assert.ok((TOPICS as readonly string[]).includes(t), `${t} missing from TOPICS`);
    }
  });
});
