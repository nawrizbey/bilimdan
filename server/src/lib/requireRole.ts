import { prisma } from '../db';
import { forbidden } from './errors';
import type { UserRole } from '@prisma/client';

/** Shared "does this authenticated user have this role" check, used by every
 * role-gated router (school.ts's administrator routes, teacher.ts). Each
 * router used to run this exact query — fetch the user, check one role field,
 * throw a role-specific forbidden — as its own copy; factored out once both
 * copies were confirmed to want the same shape (region/district/school ids),
 * so a call site that only needs `schoolId` isn't forced to add fields the
 * others don't use. */
export async function requireRole(userId: number, role: UserRole, message: string, code: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, schoolId: true, regionId: true, districtId: true },
  });
  if (!user || user.role !== role) throw forbidden(message, code);
  return user;
}
