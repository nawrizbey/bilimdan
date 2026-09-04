/** Parses one client WebSocket frame, or returns null if it is anything other
 * than a JSON object.
 *
 * The `typeof === 'object'` check belongs here, next to the parse, rather than
 * at the use site: `JSON.parse('null')` does not throw, it returns null, so a
 * guard written as `if (data.type !== 'auth') return` sitting outside the
 * try/catch threw a TypeError on the literal four bytes `null`. In battle.ts's
 * auth handler that surfaced as an unhandled rejection and in the post-auth
 * handler as an uncaughtException -- either way the process exited and every
 * match in progress on the box died with it, reachable from an unauthenticated
 * socket. `JSON.parse` of a bare number, string, boolean or array is the same
 * class of input, so all of them are rejected too.
 *
 * Its own module, with no imports, so the regression test can cover it without
 * pulling in the Prisma client or requiring JWT_SECRET.
 */
export function parseFrame(raw: unknown): Record<string, unknown> | null {
  let data: unknown;
  try {
    data = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  return data as Record<string, unknown>;
}
