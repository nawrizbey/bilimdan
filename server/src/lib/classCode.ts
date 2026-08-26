import { prisma } from '../db';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

/** Generates a unique 6-char class join code (excludes ambiguous chars like
 * 0/O, 1/I, matching the same alphabet battle.ts uses for room codes). */
export async function generateJoinCode(): Promise<string> {
  for (;;) {
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    const existing = await prisma.class.findUnique({ where: { joinCode: code }, select: { id: true } });
    if (!existing) return code;
  }
}

/** Next "N-guruh" number for a new class at this school — one past the
 * current max, shared by every place a Class row gets created (a teacher's
 * own `POST /teacher/classes`, an administrator's `POST /school/groups`,
 * seedDemo.ts). The `@@unique([schoolId, groupNumber])` constraint on Class
 * turns a same-instant race between two creators into a 409 rather than a
 * silent duplicate. */
export async function nextGroupNumber(schoolId: number): Promise<number> {
  const last = await prisma.class.findFirst({ where: { schoolId }, orderBy: { groupNumber: 'desc' }, select: { groupNumber: true } });
  return (last?.groupNumber ?? 0) + 1;
}
