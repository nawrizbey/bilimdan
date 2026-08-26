import type { Prisma } from '@prisma/client';

/**
 * Which accounts are demo/seed accounts, in one place.
 *
 * Working agreement #6 (TASK.md): demo/seed accounts must never be counted in
 * a metric that feeds the grant application. A3 seeds demo users behind a
 * `demo_` username prefix so this filter can find them — plus the single
 * legacy `demo` account from the original seed.ts (predates that convention,
 * still used by the login screen's "Demo retinde kóriw" button), matched
 * explicitly since it doesn't carry the prefix.
 *
 * Extracted from lib/metrics.ts so the leaderboard can apply the same
 * definition. Keep every arm below in sync if the naming ever changes.
 */
export const DEMO_USERNAME_FILTER: Prisma.UserWhereInput = {
  OR: [{ username: { startsWith: 'demo_' } }, { username: 'demo' }],
};

/** The inverse: drop into any `User` where-clause to leave demo accounts out. */
export const NON_DEMO_USERNAME_FILTER: Prisma.UserWhereInput = {
  username: { notIn: ['demo'], not: { startsWith: 'demo_' } },
};

export function isDemoUsername(username: string): boolean {
  return username === 'demo' || username.startsWith('demo_');
}
