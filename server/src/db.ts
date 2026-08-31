import { PrismaClient } from '@prisma/client';

/**
 * The raw client, with no review filter. One instance, one connection pool —
 * `prisma` below wraps this same client rather than opening a second one.
 *
 * Only two things may use it directly: the platform admin's word CRUD
 * (`routes/admin.ts`), which edits content whatever state it is in, and the
 * review queue, whose entire job is to show what has NOT been approved.
 */
export const prismaUnfiltered = new PrismaClient();

/**
 * Adds `reviewed: true` to every `words` relation loaded inside someone else's
 * query, recursively, in both `include` and `select`.
 *
 * The top-level filter below does nothing for `unit.findMany({ include: {
 * words: ... } })`: a relation load is part of the PARENT operation, so it
 * never passes through the `word` handlers. That is not theoretical — it is
 * how `/units` and the learn queue read words, and it was leaking every
 * unreviewed word straight into a student's path until this was added.
 *
 * `words: true` becomes `{ where: { reviewed: true } }`, which in both include
 * and select position returns the same scalar fields `true` would have.
 *
 * Exported for its own tests: this is the rule that keeps unreviewed content
 * away from students, and it is worth asserting without standing up a database.
 */
export function gateNestedWords(node: Record<string, unknown> | undefined): void {
  if (!node || typeof node !== 'object') return;
  for (const key of ['include', 'select'] as const) {
    const container = node[key] as Record<string, unknown> | undefined;
    if (!container || typeof container !== 'object') continue;
    for (const [relation, value] of Object.entries(container)) {
      if (value === false || value === undefined) continue;
      if (relation === 'words') {
        const args = (value === true ? {} : value) as Record<string, unknown>;
        const where = (args.where ?? {}) as Record<string, unknown>;
        container.words = { ...args, where: { ...where, reviewed: true } };
      }
      // Recurse whichever object we ended up with: a `words` relation can be
      // nested under another relation, and the one we just rewrote can itself
      // include more.
      const child = container[relation];
      if (child && typeof child === 'object') gateNestedWords(child as Record<string, unknown>);
    }
  }
}

/**
 * The client every other route uses. `Word` reads through it are filtered to
 * reviewed rows.
 *
 * Why a client extension rather than a `where` clause per call site: words are
 * read from routes/learn.ts (several separate queries), routes/units.ts,
 * routes/ai.ts and routes/teacher.ts, and more will be added. A rule that has
 * to be remembered at each of them is a rule that eventually is not — and the
 * failure is silent and student-facing: a machine-translated word nobody has
 * checked appears in a lesson as though it were verified content. Putting it
 * in the client makes forgetting impossible rather than merely unlikely.
 *
 * `findUnique` is deliberately NOT extended: its `where` takes a unique
 * selector, so `reviewed` cannot be added to it, and silently post-filtering
 * the result would depend on the caller having selected the column. Callers
 * that look a word up by id on a student-facing path use `findFirst` instead,
 * which this does filter.
 */
export const prisma = prismaUnfiltered.$extends({
  query: {
    // Every model, every read: the `words` relation is gated wherever it is
    // reached from, so a route added later cannot reintroduce the leak by
    // loading words through a parent this file has never heard of.
    $allModels: {
      async $allOperations({ args, query }) {
        gateNestedWords(args as Record<string, unknown>);
        return query(args);
      },
    },
    word: {
      async findMany({ args, query }) {
        args.where = { ...args.where, reviewed: true };
        return query(args);
      },
      async findFirst({ args, query }) {
        args.where = { ...args.where, reviewed: true };
        return query(args);
      },
      async count({ args, query }) {
        args.where = { ...args.where, reviewed: true };
        return query(args);
      },
    },
  },
});
