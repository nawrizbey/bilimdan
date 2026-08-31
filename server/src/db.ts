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
