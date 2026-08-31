import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildUnits } from './buildCefrjCorpus';
import type { CefrRow } from './classifyWordTopics';

function row(headword: string, cefr: string, threshold: string, topic = threshold, pos = 'noun'): CefrRow {
  return { headword, pos, cefr, threshold, topic };
}

/** n distinct words in one (topic, level) bucket. */
function bucket(topic: string, cefr: string, n: number, prefix = 'w'): CefrRow[] {
  return Array.from({ length: n }, (_, i) => row(`${prefix}${i}`, cefr, topic));
}

describe('buildUnits', () => {
  test('ignores a CoreInventory-only topic, even one named like a Threshold category', () => {
    // `topic` falls back to CoreInventory, whose category names partly overlap
    // Threshold's. Reading it would put two taxonomies in one corpus.
    const rows = [
      ...bucket('Food and drink', 'A1', 12),
      row('desk', 'A1', '', 'Food and drink'),
    ];
    const words = buildUnits(rows).flatMap((u) => u.words.map((w) => w.en));
    assert.equal(words.includes('desk'), false);
  });

  test('folds an undersized level into the topic\'s largest one', () => {
    // Two words is not a lesson; they belong with their topic's real unit.
    const units = buildUnits([...bucket('Places', 'A2', 19), ...bucket('Places', 'A1', 2, 'x')]);
    assert.deepEqual(units.map((u) => u.level), ['A2']);
    assert.equal(units[0].words.length, 21);
  });

  test('keeps an undersized level when it is the topic\'s only one', () => {
    // Nothing to fold into — dropping it would silently lose the words.
    const units = buildUnits(bucket('Weather', 'B1', 3));
    assert.equal(units.length, 1);
    assert.equal(units[0].words.length, 3);
  });

  test('loses no word to folding', () => {
    const rows = [...bucket('Travel', 'B1', 30), ...bucket('Travel', 'A1', 4, 'a'), ...bucket('Travel', 'A2', 5, 'b')];
    const total = buildUnits(rows).reduce((n, u) => n + u.words.length, 0);
    assert.equal(total, 39);
  });

  test('drops a duplicate headword within a unit', () => {
    // The list has one row per part of speech, so "water" appears as both noun
    // and verb — one flashcard, not two.
    const units = buildUnits([...bucket('Food and drink', 'A1', 12), row('water', 'A1', 'Food and drink'), row('water', 'A1', 'Food and drink', 'Food and drink', 'verb')]);
    assert.equal(units[0].words.filter((w) => w.en === 'water').length, 1);
  });

  test('orders every A1 unit before any A2 unit', () => {
    const units = buildUnits([...bucket('Travel', 'A2', 40), ...bucket('Shopping', 'A1', 12, 's')]);
    assert.deepEqual(units.map((u) => u.level), ['A1', 'A2']);
    assert.deepEqual(units.map((u) => u.order), [1, 2]);
  });

  test('gives every unit a distinct key and a contiguous order', () => {
    const units = buildUnits([...bucket('Travel', 'A1', 12), ...bucket('Travel', 'A2', 12, 't'), ...bucket('Shopping', 'A1', 12, 's')]);
    assert.equal(new Set(units.map((u) => u.key)).size, units.length);
    assert.deepEqual(units.map((u) => u.order), [1, 2, 3]);
  });

  test('labels every unit in all three languages', () => {
    for (const u of buildUnits(bucket('Health and body care', 'A1', 12))) {
      for (const f of [u.title, u.titleEn, u.titleUz, u.emoji]) assert.ok(f.length > 0);
      assert.equal(u.source.cefr, u.level);
    }
  });

  test('skips levels outside A1-B1', () => {
    assert.deepEqual(buildUnits(bucket('Travel', 'B2', 12)), []);
  });
});
