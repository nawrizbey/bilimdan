import { Router } from 'express';
import { prisma } from '../db';
import { signToken, verifyPassword } from '../lib/auth';
import { badRequest, notFound, unauthorized } from '../lib/errors';
import { serializeUser } from '../lib/serialize';
import { requireAuth } from '../middleware/auth';
import { rateLimitByIp } from '../middleware/rateLimit';

export const authRouter = Router();

const userInclude = { region: true, district: true, school: true } as const;

// Public self-signup was removed on 2026-08-30 (docs/admin-panel-spec.md §0
// decision #1): student and teacher accounts are created by the school's
// administrator (POST /api/school/students, /api/school/teachers), which is
// what makes a roster trustworthy — every account belongs to a school that
// vouched for it. Accounts that signed up publicly before this keep working;
// this closes the door, it does not evict anyone.

authRouter.post('/login', rateLimitByIp(10, 60_000), async (req, res, next) => {
  try {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      throw badRequest("Foydalanuvchi nomi va parolni kiriting", 'INVALID_CREDENTIALS');
    }

    const user = await prisma.user.findUnique({ where: { username: username.trim() }, include: userInclude });
    if (!user) {
      throw unauthorized("Foydalanuvchi nomi yoki parol noto'g'ri", 'INVALID_CREDENTIALS');
    }
    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      throw unauthorized("Foydalanuvchi nomi yoki parol noto'g'ri", 'INVALID_CREDENTIALS');
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      include: userInclude,
    });

    const token = signToken({ userId: updated.id });
    res.json({ token, user: serializeUser(updated) });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId }, include: userInclude });
    if (!user) throw notFound('Foydalanuvchi topilmadi');
    res.json({ user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});
