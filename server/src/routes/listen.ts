import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { awardProgress } from '../lib/progress';
import { recordActivity } from '../lib/activity';
import { badRequest, notFound } from '../lib/errors';

export const listenRouter = Router();

const QUESTION_MINUTES = 1;
const LISTEN_CORRECT_XP = 12;

listenRouter.get('/', requireAuth, async (_req, res, next) => {
  try {
    const questions = await prisma.listenQuestion.findMany({ orderBy: { order: 'asc' } });
    res.json({ questions });
  } catch (err) {
    next(err);
  }
});

listenRouter.post('/answer', requireAuth, rateLimit(30, 60_000), async (req, res, next) => {
  try {
    const { questionId, picked } = req.body ?? {};
    const questionIdNum = Number(questionId);
    if (!questionIdNum || typeof picked !== 'number') throw badRequest("Javob noto'g'ri");

    const question = await prisma.listenQuestion.findUnique({ where: { id: questionIdNum } });
    if (!question) throw notFound('Savol topilmadi');

    const correct = picked === question.correctIndex;
    const user = await awardProgress(req.userId!, {
      minutes: QUESTION_MINUTES,
      xpGain: correct ? LISTEN_CORRECT_XP : 0,
    });
    // Usage analytics (TASK.md C1) — see quiz.ts's /answer for why this
    // reuses QUESTION_MINUTES rather than a new timing measurement.
    await recordActivity(req.userId!, { answerCount: 1, activeMs: QUESTION_MINUTES * 60_000 });

    res.json({ correct, user });
  } catch (err) {
    next(err);
  }
});
