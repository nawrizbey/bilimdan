import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/useAppStore';
import { ContentLoader } from '../components/ContentLoader';
import { playCorrect, playIncorrect } from '../lib/sound';
import type {
  ApiTopicExercise,
  EventOrderData,
  FillBlankBoxData,
  MatchPairsData,
  McqWordData,
  SentenceOrderData,
  TransformData,
  TrueFalseData,
  TypeAnswerData,
} from '../types/api';
import { McqWordExercise } from './topic/McqWordExercise';
import { FillBlankBoxExercise } from './topic/FillBlankBoxExercise';
import { SentenceOrderExercise } from './topic/SentenceOrderExercise';
import { MatchPairsExercise } from './topic/MatchPairsExercise';
import { TrueFalseExercise } from './topic/TrueFalseExercise';
import { TransformExercise } from './topic/TransformExercise';
import { TypeAnswerExercise } from './topic/TypeAnswerExercise';
import { EventOrderExercise } from './topic/EventOrderExercise';
import { TopicIntroCard } from './topic/TopicIntroCard';
import { TOPIC_ACCENT, localizedText } from './topic/topicKit';

/** How long the verdict stays on screen before the next exercise mounts —
 * matches the learn module's reveal pacing. Wrong answers linger longer so
 * there is time to read the expected answer. */
const REVEAL_CORRECT_MS = 1000;
const REVEAL_WRONG_MS = 1900;

/** Renders whichever exercise component matches `exercise.type`. The data
 * payloads are a discriminated union in the API types, so each branch narrows
 * it before handing it to a component. */
function ExerciseBody({
  exercise,
  disabled,
  onAnswer,
}: {
  exercise: ApiTopicExercise;
  disabled: boolean;
  onAnswer: (response: unknown) => void;
}) {
  const shared = { prompt: localizedText(exercise.prompt), disabled, onAnswer };
  switch (exercise.type) {
    case 'mcq_word':
      return <McqWordExercise data={exercise.data as McqWordData} {...shared} />;
    case 'fill_blank_box':
      return <FillBlankBoxExercise data={exercise.data as FillBlankBoxData} {...shared} />;
    case 'sentence_order':
      return <SentenceOrderExercise data={exercise.data as SentenceOrderData} {...shared} />;
    case 'match_pairs':
      return <MatchPairsExercise data={exercise.data as MatchPairsData} {...shared} />;
    case 'true_false':
      return <TrueFalseExercise data={exercise.data as TrueFalseData} {...shared} />;
    case 'transform':
      return <TransformExercise data={exercise.data as TransformData} {...shared} />;
    case 'type_answer':
      return <TypeAnswerExercise data={exercise.data as TypeAnswerData} {...shared} />;
    case 'event_order':
      return <EventOrderExercise data={exercise.data as EventOrderData} {...shared} />;
  }
}

export function TopicSessionScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { unit } = useParams<{ unit: string }>();
  const unitNum = Number(unit);

  const topicSession = useAppStore((s) => s.topicSession);
  const startTopic = useAppStore((s) => s.startTopic);
  const answerTopicExercise = useAppStore((s) => s.answerTopicExercise);
  const advanceTopic = useAppStore((s) => s.advanceTopic);
  const completeTopic = useAppStore((s) => s.completeTopic);
  const resetTopicSession = useAppStore((s) => s.resetTopicSession);
  const settings = useAppStore((s) => s.settings);

  // Derived, not stored: `loading` is simply "the unit in the URL is not the
  // one we have finished loading". Storing it meant flipping it to true
  // synchronously inside the effect below on every unit change, which costs an
  // extra render and is what react-hooks/set-state-in-effect flags.
  const [loadedUnit, setLoadedUnit] = useState<number | null>(null);
  const loading = loadedUnit !== unitNum;
  const [verdict, setVerdict] = useState<null | { correct: boolean; expected?: string; almost?: boolean }>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!Number.isFinite(unitNum)) {
      navigate('/app/new-topic', { replace: true });
      return;
    }
    startTopic(unitNum)
      .then(() => setLoadedUnit(unitNum))
      .catch((err) => {
        console.error('Topic start failed:', err);
        navigate('/app/new-topic', { replace: true });
      });
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitNum]);

  const handleExit = () => {
    resetTopicSession();
    navigate('/app/new-topic', { replace: true });
  };

  if (loading || !topicSession) return <ContentLoader />;

  const { detail, stage, cursor, correctCount, xpAwarded } = topicSession;
  const total = detail.exercises.length;

  // ---- Intro: grammar + pronunciation, ungraded --------------------------
  if (stage === 'intro') {
    return (
      <div className="max-w-[640px] mx-auto">
        <SessionTopBar onExit={handleExit} progressPct={0} />
        <TopicIntroCard detail={detail} onStart={() => advanceTopic()} />
      </div>
    );
  }

  // ---- Summary ------------------------------------------------------------
  if (stage === 'summary') {
    const emoji = correctCount >= total - 1 ? '🌟' : correctCount >= total / 2 ? '👍' : '💪';
    return (
      <div className="animate-pop max-w-[560px] mx-auto">
        <div
          className="bg-white border border-border-2 rounded-[24px] p-10 text-center"
          style={{ boxShadow: '0 8px 26px rgba(15,23,42,.06)' }}
        >
          <div className="text-[64px]">{emoji}</div>
          <h2 className="font-display font-extrabold text-[28px] my-2 mb-1 text-text">{t('newTopic.finishedTitle')}</h2>
          <p className="text-[15px] font-bold text-text-softer mb-4">
            {t('newTopic.scoreLine', { score: correctCount, total })}
          </p>

          {xpAwarded > 0 && (
            <div className="inline-flex items-center gap-2 bg-[#FEFCE8] border border-[#FEF08A] rounded-[14px] py-[10px] px-[18px] mb-6">
              <span className="font-extrabold text-[#A16207]">{t('newTopic.xpEarned', { xp: xpAwarded })}</span>
            </div>
          )}

          <div className="flex gap-3 justify-center">
            <button
              onClick={() => {
                setVerdict(null);
                startTopic(unitNum).catch((err) => console.error('Topic restart failed:', err));
              }}
              className="text-white border-none rounded-[15px] py-[14px] px-[26px] font-display font-extrabold text-[16px] cursor-pointer"
              style={{ background: TOPIC_ACCENT, boxShadow: '0 4px 0 #0F766E' }}
            >
              {t('newTopic.retry')}
            </button>
            <button
              onClick={handleExit}
              className="bg-border-3 text-[#475569] border-none rounded-[15px] py-[14px] px-[26px] font-display font-bold text-[16px] cursor-pointer"
            >
              {t('common.home')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---- Exercises ----------------------------------------------------------
  const exercise = detail.exercises[cursor];
  if (!exercise) return <ContentLoader />;

  const handleAnswer = async (response: unknown) => {
    if (verdict) return;
    try {
      const res = await answerTopicExercise(exercise.id, response);
      setVerdict(res);
      if (settings.sfx) (res.correct ? playCorrect : playIncorrect)();

      timerRef.current = setTimeout(
        () => {
          setVerdict(null);
          const finished = advanceTopic();
          if (finished) void completeTopic();
        },
        res.correct ? REVEAL_CORRECT_MS : REVEAL_WRONG_MS,
      );
    } catch (err) {
      console.error('Topic answer failed:', err);
    }
  };

  const progressPct = Math.round((cursor / total) * 100);

  return (
    <div className="max-w-[640px] mx-auto">
      <SessionTopBar onExit={handleExit} progressPct={progressPct} />

      <div className="text-center text-[13px] font-extrabold text-text-softer mb-4">
        {cursor + 1} / {total}
      </div>

      <ExerciseBody
        key={exercise.id}
        exercise={exercise}
        disabled={verdict !== null}
        onAnswer={handleAnswer}
      />

      {verdict && (
        <div className="max-w-[520px] mx-auto text-center mt-4 animate-pop">
          {verdict.correct && verdict.almost ? (
            <div className="text-[14px] font-extrabold text-[#B45309]">
              {t('learn.almostCorrect', { answer: verdict.expected ?? '' })}
            </div>
          ) : verdict.correct ? (
            <div className="text-[15px] font-extrabold text-[#15803D]">{t('newTopic.correct')}</div>
          ) : (
            <div className="text-[14px] font-extrabold text-text-soft">
              {t('newTopic.wrong')}
              {verdict.expected && (
                <div className="mt-1 text-[14px]">
                  {t('newTopic.expectedWas')}{' '}
                  <span className="font-display text-[15px] text-[#15803D]">{verdict.expected}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SessionTopBar({ onExit, progressPct }: { onExit: () => void; progressPct: number }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-4 mb-4">
      <button
        onClick={onExit}
        aria-label={t('common.home') ?? undefined}
        className="flex-none w-9 h-9 rounded-full bg-white border border-border-2 flex items-center justify-center text-text-softer cursor-pointer"
      >
        ✕
      </button>
      <div className="flex-1 h-3 bg-border-3 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${progressPct}%`, background: TOPIC_ACCENT }}
        />
      </div>
    </div>
  );
}
