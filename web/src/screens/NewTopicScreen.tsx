import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/useAppStore';
import { ContentLoader } from '../components/ContentLoader';
import { LoadError } from '../components/LoadError';

// Cycled per card for visual variety — same palette the learn path uses.
const TOPIC_COLORS = ['#14B8A6', '#3B82F6', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6', '#22C55E'];

/** Topic list for "Taza tema úyreniw". The server (`GET /api/topics`) filters
 * this to the student's own registered grade by default (2026-08-26), so in
 * practice this renders one grade heading. The grouping-by-grade-run
 * rendering below is kept as-is rather than simplified to "just render the
 * list" — a direct topic link still works regardless of grade (see
 * routes/topics.ts), so a student who somehow lands on a mixed list (e.g. a
 * future opt-in to see other grades) still gets a correct heading per run. */
export function NewTopicScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const topics = useAppStore((s) => s.topics);
  const loadTopics = useAppStore((s) => s.loadTopics);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    loadTopics().catch((err) => {
      console.error('Topic list load failed:', err);
      setFailed(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  if (failed) {
    return (
      <LoadError
        onRetry={() => {
          setFailed(false);
          setReloadKey((k) => k + 1);
        }}
      />
    );
  }

  if (!topics) return <ContentLoader />;

  return (
    <div className="animate-pop max-w-[640px] mx-auto pb-10">
      <h2 className="font-display font-extrabold text-[25px] text-text mb-1">{t('newTopic.listTitle')}</h2>
      <p className="text-[13.5px] font-bold text-text-softer mb-6">{t('newTopic.listSubtitle')}</p>

      {topics.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-[40px] mb-2">🌱</div>
          <p className="text-[14px] font-bold text-text-softer">{t('newTopic.empty')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {topics.map((topic, idx) => {
            const color = TOPIC_COLORS[idx % TOPIC_COLORS.length];
            // A heading each time the grade changes — the list is already in
            // unit order, so grades arrive as contiguous runs.
            const startsGrade = idx === 0 || topics[idx - 1].grade !== topic.grade;
            const done = topic.completedAt != null;
            const pct = topic.totalCount > 0 ? Math.round((topic.correctCount / topic.totalCount) * 100) : 0;

            return (
              <div key={topic.unit} className="contents">
              {startsGrade && (
                <h3 className="font-display font-extrabold text-[13px] tracking-[.08em] uppercase text-text-softer mt-4 first:mt-0">
                  {t('newTopic.gradeLabel', { grade: topic.grade })}
                </h3>
              )}
              <button
                onClick={() => navigate(`/app/new-topic/${topic.unit}`)}
                className="w-full text-left bg-white border-2 rounded-[20px] p-[18px] cursor-pointer transition-all hover:-translate-y-[1px]"
                style={{ borderColor: done ? color : '#E8EDF3', boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}
              >
                <div className="flex items-center gap-4">
                  <div
                    className="w-12 h-12 flex-none rounded-[14px] flex items-center justify-center text-[24px]"
                    style={{ background: `${color}1A` }}
                  >
                    {topic.emoji}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="font-display font-extrabold text-[16px] text-text truncate">{topic.title}</div>
                    <div className="text-[12.5px] font-bold text-text-softer">
                      {t('newTopic.exerciseCount', { count: topic.exerciseCount })}
                    </div>
                  </div>

                  {done ? (
                    <span className="flex-none text-[11px] font-extrabold text-white py-[4px] px-[10px] rounded-[20px]" style={{ background: color }}>
                      ✓ {t('newTopic.doneLabel')}
                    </span>
                  ) : (
                    <span
                      className="flex-none text-[12.5px] font-extrabold py-[7px] px-[14px] rounded-[20px]"
                      style={{ background: `${color}1A`, color }}
                    >
                      {topic.totalCount > 0 ? t('newTopic.continueBtn') : t('newTopic.startBtn')}
                    </span>
                  )}
                </div>

                {topic.totalCount > 0 && (
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex-1 h-2 bg-border-3 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
                    </div>
                    <span className="text-[11.5px] font-extrabold text-text-softer flex-none">
                      {topic.correctCount}/{topic.totalCount}
                    </span>
                  </div>
                )}
              </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
