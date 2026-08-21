import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { speak } from '../../lib/speech';
import { getAiExample, isAiExamplesEnabled } from '../../lib/aiApi';
import { ExerciseCard, PromptHeader, type ExerciseProps } from './shared';
import { useResponseTimer } from './useResponseTimer';
import type { AiExampleSentence } from '../../types/api';

function highlightWord(example: string, en: string): React.ReactNode {
  if (!example?.trim()) return null;
  const pattern = new RegExp(`(\\b${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b)`, 'gi');
  const parts = example.split(pattern);
  return parts.map((part, i) =>
    pattern.test(part) ? (
      <span key={i} className="font-display font-extrabold text-[#15803D]">
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

/** First-ever exposure to a word: presentation only, ungraded — always
 * resolves onAnswer(true, ...) when the student taps through.
 *
 * TASK.md D1 — this is the one surface in the app that shows a word's
 * example sentence as plain readable text (not blanked out for a quiz, like
 * FillBlankExercise), so it's the natural home for "✨ Basqa mısal": a
 * presentation-only card has no quiz mechanic a regenerated sentence could
 * break. The button hides entirely when the server has no ANTHROPIC_API_KEY
 * (`isAiExamplesEnabled`) and never blocks the "Túsindim" continue button. */
export function IntroCard({ item, onAnswer }: ExerciseProps) {
  const { t } = useTranslation();
  const getElapsed = useResponseTimer(item.wordId);
  const { word } = item;

  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [alt, setAlt] = useState<AiExampleSentence[]>([]);
  const [altIndex, setAltIndex] = useState(0);

  const shown = alt.length > 0 ? alt[altIndex] : { en: word.example, gloss: null };

  useEffect(() => {
    speak(word.en);
  }, [word.en]);

  useEffect(() => {
    let cancelled = false;
    void isAiExamplesEnabled().then((enabled) => {
      if (!cancelled) setAiEnabled(enabled);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAnotherExample = async () => {
    if (aiLoading) return;
    if (alt.length > 0) {
      setAltIndex((i) => (i + 1) % alt.length);
      return;
    }
    setAiLoading(true);
    try {
      const res = await getAiExample(item.wordId);
      setAlt(res.examples);
      setAltIndex(0);
    } catch {
      // Silent — the button just stays available to try again; a failed
      // fetch here must never interrupt the learn session.
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="max-w-[520px] mx-auto text-center select-none">
      <PromptHeader label={`${word.emoji} ${t('nav.learn')}`} />
      <ExerciseCard>
        <div className="text-[64px] mb-2 leading-none">{word.emoji}</div>
        <button
          onClick={() => speak(word.en)}
          className="font-display font-extrabold text-[30px] text-text bg-transparent border-none cursor-pointer inline-flex items-center gap-2"
        >
          {word.en} <span className="text-[20px]">🔊</span>
        </button>
        <div className="text-[14px] font-bold text-text-softer mt-1">{word.ipa}</div>
        <div className="text-[18px] font-extrabold text-secondary mt-3">{word.kaa}</div>

        <div className="bg-[#F8FAFC] border border-border-2 rounded-[20px] p-4 mt-5 text-left">
          <p className="font-bold text-[15px] text-text leading-relaxed m-0">{highlightWord(shown.en, word.en)}</p>
          {shown.gloss && <p className="font-bold text-[13px] text-text-softer leading-relaxed mt-2 mb-0">{shown.gloss}</p>}
        </div>

        {aiEnabled && (
          <button
            onClick={handleAnotherExample}
            disabled={aiLoading}
            className="mt-3 bg-transparent text-primary border-none font-display font-bold text-[13.5px] cursor-pointer disabled:opacity-50 disabled:cursor-wait"
          >
            {aiLoading ? t('learn.aiExampleLoading') : t('learn.aiExampleBtn')}
          </button>
        )}

        <button
          onClick={() => onAnswer({ correct: true }, getElapsed(), 0)}
          className="w-full mt-6 bg-primary text-white font-display font-extrabold text-[16px] border-none rounded-[16px] py-[14px] cursor-pointer"
          style={{ boxShadow: '0 6px 0 #16A34A' }}
        >
          {t('learn.gotIt')}
        </button>
      </ExerciseCard>
    </div>
  );
}
