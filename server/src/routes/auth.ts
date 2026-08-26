import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { hashPassword, signToken, verifyPassword } from '../lib/auth';
import { badRequest, conflict, notFound, unauthorized } from '../lib/errors';
import { serializeUser } from '../lib/serialize';
import { requireAuth } from '../middleware/auth';
import { rateLimitByIp } from '../middleware/rateLimit';

export const authRouter = Router();

const userInclude = { region: true, district: true, school: true } as const;

// The two school years this platform's content covers (Cambridge "Guess
// What!" Grade 5 and Grade 6). Asked for at signup rather than assumed:
// every account used to be written as grade '5' regardless, which made the
// admin metrics screen's per-grade registration breakdown report a number
// that was never collected.
const GRADES = ['5', '6'];

authRouter.post('/signup', rateLimitByIp(5, 60_000), async (req, res, next) => {
  try {
    const { fullName, username, password, grade, regionId, districtId, schoolId } = req.body ?? {};

    if (typeof fullName !== 'string' || fullName.trim().split(/\s+/).length < 2) {
      throw badRequest("Ism va familiyangizni to'liq kiriting", 'INVALID_FULL_NAME');
    }
    if (typeof username !== 'string' || username.trim().length < 3) {
      throw badRequest("Foydalanuvchi nomi kamida 3 ta belgidan iborat bo'lsin", 'INVALID_USERNAME');
    }
    if (typeof password !== 'string' || password.length < 6) {
      throw badRequest("Parol kamida 6 ta belgidan iborat bo'lsin", 'INVALID_PASSWORD');
    }
    if (typeof grade !== 'string' || !GRADES.includes(grade)) {
      throw badRequest('Sinfni tanlang', 'INVALID_GRADE');
    }
    const regionIdNum = Number(regionId);
    const districtIdNum = Number(districtId);
    const schoolIdNum = Number(schoolId);
    if (!regionIdNum || !districtIdNum || !schoolIdNum) {
      throw badRequest('Hudud va maktabni tanlang', 'INVALID_LOCATION');
    }

    const [region, district, school] = await Promise.all([
      prisma.region.findUnique({ where: { id: regionIdNum } }),
      prisma.district.findUnique({ where: { id: districtIdNum } }),
      prisma.school.findUnique({ where: { id: schoolIdNum } }),
    ]);
    if (!region || !district || !school) {
      throw badRequest("Hudud yoki maktab ma'lumotlari noto'g'ri", 'INVALID_LOCATION');
    }
    if (district.regionId !== region.id) {
      throw badRequest('Tanlangan tuman ushbu viloyatga tegishli emas', 'INVALID_LOCATION');
    }
    if (school.districtId !== district.id) {
      throw badRequest('Tanlangan maktab ushbu tumanga tegishli emas', 'INVALID_LOCATION');
    }

    // Fast, friendly rejection for the common case — but this read-then-write
    // is not what makes usernames unique; the `@unique` constraint below is.
    // Two signups for the same username submitted close enough together both
    // pass this check and race to `create()`.
    const existing = await prisma.user.findUnique({ where: { username: username.trim() } });
    if (existing) {
      throw conflict('Bu foydalanuvchi nomi band');
    }

    const passwordHash = await hashPassword(password);
    let user;
    try {
      user = await prisma.user.create({
        data: {
          username: username.trim(),
          passwordHash,
          fullName: fullName.trim(),
          grade,
          regionId: regionIdNum,
          districtId: districtIdNum,
          schoolId: schoolIdNum,
          lastLoginAt: new Date(),
        },
        include: userInclude,
      });
    } catch (err) {
      // The loser of that race hits the unique constraint here — P2002 is
      // Prisma's code for it. Without this catch it was an uncaught
      // PrismaClientKnownRequestError, which the generic error handler turns
      // into a 500 instead of the 409 CONFLICT this is actually meant to be.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw conflict('Bu foydalanuvchi nomi band');
      }
      throw err;
    }

    const token = signToken({ userId: user.id });
    res.status(201).json({ token, user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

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
