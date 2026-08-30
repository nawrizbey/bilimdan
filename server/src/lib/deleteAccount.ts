/**
 * Hard-deletes a user account and everything that points at it, in one
 * transaction (docs/admin-panel-spec.md §3.6).
 *
 * Why a hard delete rather than the `User.active` soft delete the spec offers
 * as the alternative: a soft delete is only correct if EVERY read excludes
 * inactive rows, and this codebase reads users from a dozen places — the four
 * leaderboard scopes, rosterQuery, the admin metrics aggregations, the battle
 * matchmaker, the school panel itself. One missed `where` and a deleted
 * student reappears in a ranking, which is exactly the kind of quiet wrongness
 * that is hardest to notice. The dependent rows are enumerable and finite, so
 * removing them costs one function that is obviously complete, rather than an
 * invariant every future query has to remember.
 *
 * None of these relations cascade in schema.prisma — routes/admin.ts's unit
 * delete already hand-cascades for the same reason — so the order below is the
 * FK order and is load-bearing.
 */
import { prisma } from '../db';
import { conflict } from './errors';

export async function deleteUserAccount(userId: number): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // A group's teacher FK is ON DELETE RESTRICT, so this would fail at the
    // final delete anyway — checked here so it surfaces as the 409 the spec
    // asks for ("reassign first") instead of a raw constraint error.
    const ownedGroups = await tx.class.count({ where: { teacherId: userId } });
    if (ownedGroups > 0) {
      throw conflict('Bul oqıtıwshıda guruh bar, aldın onı basqa oqıtıwshıǵa beriń', 'TEACHER_HAS_GROUPS');
    }

    await tx.userWordProgress.deleteMany({ where: { userId } });
    await tx.learnSession.deleteMany({ where: { userId } });
    await tx.learnBlockProgress.deleteMany({ where: { userId } });
    await tx.dailyQuestProgress.deleteMany({ where: { userId } });
    await tx.activityDay.deleteMany({ where: { userId } });
    await tx.topicProgress.deleteMany({ where: { userId } });
    await tx.userBadge.deleteMany({ where: { userId } });
    await tx.classMember.deleteMany({ where: { userId } });

    // Battle matches are deleted, not orphaned. `player1Id` is NOT NULL so a
    // match this student started cannot survive them at all; nulling only the
    // `player2Id` side would leave the opponent's match rows half-anonymous
    // and, worse, `winnerId` (an Int with no FK) pointing at a user id that
    // no longer resolves. The opponent's record is not lost with it: wins,
    // losses and draws are counters on User, not derived from these rows.
    await tx.battleMatch.deleteMany({ where: { OR: [{ player1Id: userId }, { player2Id: userId }] } });

    await tx.user.delete({ where: { id: userId } });
  });
}
