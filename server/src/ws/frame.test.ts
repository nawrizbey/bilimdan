import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrame } from './frame';

test('parseFrame', async (t) => {
  await t.test('returns the object for a normal frame', () => {
    assert.deepEqual(parseFrame('{"type":"auth","token":"abc"}'), { type: 'auth', token: 'abc' });
  });

  await t.test('returns null for the literal `null` -- the frame that used to kill the process', () => {
    // JSON.parse('null') does not throw, it returns null. Reading `.type` off
    // that result threw a TypeError out of the message handler and took the
    // whole server down, from an unauthenticated socket. This is the regression.
    assert.equal(parseFrame('null'), null);
  });

  await t.test('returns null for every non-object JSON value', () => {
    for (const frame of ['1', '"auth"', 'true', 'false', '[]', '[{"type":"auth"}]']) {
      assert.equal(parseFrame(frame), null, `expected null for ${frame}`);
    }
  });

  await t.test('returns null for malformed JSON and for an empty frame', () => {
    for (const frame of ['', '{', '{"type":', 'undefined', ' ']) {
      assert.equal(parseFrame(frame), null, `expected null for ${JSON.stringify(frame)}`);
    }
  });

  await t.test('accepts a Buffer, which is what ws actually hands the handler', () => {
    assert.deepEqual(parseFrame(Buffer.from('{"type":"queue:join"}')), { type: 'queue:join' });
    assert.equal(parseFrame(Buffer.from('null')), null);
  });

  await t.test('an unknown `type` is the handler problem, not a parse failure', () => {
    assert.deepEqual(parseFrame('{"type":"nonsense"}'), { type: 'nonsense' });
    assert.deepEqual(parseFrame('{}'), {});
  });
});
