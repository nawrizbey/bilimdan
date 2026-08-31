import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { notFound } from '../lib/errors';
import { parseWordLang, resolveWordText } from '../lib/wordText';
import { getUiLang, resolveUnitTitle } from '../lib/unitTitle';

export const unitsRouter = Router();

unitsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const uiLang = await getUiLang(req.userId!);
    const units = await prisma.unit.findMany({
      orderBy: { order: 'asc' },
      include: { words: { select: { id: true } } },
    });
    const knownProgress = await prisma.userWordProgress.findMany({
      where: { userId: req.userId, known: true },
      select: { wordId: true },
    });
    const knownWordIds = new Set(knownProgress.map((p) => p.wordId));

    // `u.words` is already gated to reviewed rows by the client extension, so
    // a unit whose whole corpus is still awaiting review counts zero here and
    // drops out below — the same rule /learn/path applies. An imported unit
    // becomes visible one review at a time, never as an empty shell.
    const result = units.map((u) => {
      const wordIds = u.words.map((w) => w.id);
      const wordsCount = wordIds.length;
      const knownCount = wordIds.filter((id) => knownWordIds.has(id)).length;
      const pct = wordsCount > 0 ? Math.round((knownCount / wordsCount) * 100) : 0;
      return { id: u.id, title: resolveUnitTitle(u, uiLang), order: u.order, emoji: u.emoji, wordsCount, pct };
    });

    res.json({ units: result.filter((u) => u.wordsCount > 0) });
  } catch (err) {
    next(err);
  }
});

unitsRouter.get('/:id/words', requireAuth, async (req, res, next) => {
  try {
    const lang = parseWordLang(req.query.lang);
    const uiLang = await getUiLang(req.userId!);
    const unitId = Number(req.params.id);
    const unit = await prisma.unit.findUnique({ where: { id: unitId } });
    if (!unit) throw notFound('Mavzu topilmadi');

    const words = await prisma.word.findMany({ where: { unitId }, orderBy: { order: 'asc' } });
    const progress = await prisma.userWordProgress.findMany({
      where: { userId: req.userId, wordId: { in: words.map((w) => w.id) } },
    });
    const knownMap = new Map(progress.map((p) => [p.wordId, p.known]));

    res.json({
      unit: { id: unit.id, title: resolveUnitTitle(unit, uiLang), emoji: unit.emoji },
      words: words.map((w) => ({
        id: w.id,
        en: w.en,
        ipa: w.ipa,
        // Wire key stays `uz` for backward compatibility with existing
        // clients (Oyınlar) even when it's carrying kaa or (later) other
        // languages — see the identical note on learn.ts's publicWord.
        uz: resolveWordText(w, lang),
        example: w.example,
        emoji: w.emoji,
        known: knownMap.get(w.id) ?? false,
      })),
    });
  } catch (err) {
    next(err);
  }
});
