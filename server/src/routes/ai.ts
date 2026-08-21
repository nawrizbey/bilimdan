import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { badRequest, notFound } from '../lib/errors';
import { generateWordExamples, isAiEnabled, type ExampleSentence } from '../lib/aiExamples';
import { isWordLang, resolveWordText, type WordLang } from '../lib/wordText';

export const aiRouter = Router();

// No auth needed — this is a cheap boolean feature flag the client checks
// once at load time to decide whether to render the "✨ Basqa mısal" button
// at all (TASK.md D1: "if the key is absent the feature hides itself
// entirely rather than erroring"), not a way to reach the actual endpoint.
aiRouter.get('/status', (_req, res) => {
  res.json({ enabled: isAiEnabled() });
});

aiRouter.post('/example', requireAuth, rateLimit(20, 60_000), async (req, res, next) => {
  try {
    const userId = req.userId!;
    const { wordId } = req.body ?? {};
    const wordIdNum = Number(wordId);
    if (!wordIdNum) throw badRequest('Sóz identifikatorı qáte');

    const word = await prisma.word.findUnique({ where: { id: wordIdNum } });
    if (!word) throw notFound('Sóz tabılmadı');

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { uiLang: true } });
    const lang: WordLang = isWordLang(user?.uiLang) ? user!.uiLang : 'kaa';

    const progress = await prisma.userWordProgress.findUnique({ where: { userId_wordId: { userId, wordId: wordIdNum } } });
    const level = progress?.level ?? 0;

    const staticFallback: ExampleSentence[] = [{ en: word.example, gloss: resolveWordText(word, lang) }];

    if (!isAiEnabled()) {
      // Defensive — the client hides the button in this case, so this route
      // shouldn't normally be reached, but the learn flow must never break
      // even if it is.
      res.json({ examples: staticFallback, source: 'fallback' });
      return;
    }

    const cached = await prisma.wordExample.findUnique({ where: { wordId_level_lang: { wordId: wordIdNum, level, lang } } });
    if (cached) {
      res.json({ examples: cached.sentences as unknown as ExampleSentence[], source: 'cache' });
      return;
    }

    try {
      const examples = await generateWordExamples(word.en, level, lang);
      await prisma.wordExample.create({ data: { wordId: wordIdNum, level, lang, sentences: examples as unknown as Prisma.InputJsonValue } });
      res.json({ examples, source: 'ai' });
    } catch (err) {
      // Guardrail: an API error or a response that never passed validation
      // never reaches the student as a 500 — the learn flow must never
      // break because an AI call failed.
      console.error('AI example generation failed, falling back to static example:', err);
      res.json({ examples: staticFallback, source: 'fallback' });
    }
  } catch (err) {
    next(err);
  }
});
