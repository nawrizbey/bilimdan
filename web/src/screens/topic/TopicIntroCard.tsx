import { useTranslation } from 'react-i18next';
import type { ApiTopicDetail } from '../../types/api';
import { TOPIC_ACCENT, localizedText } from './topicKit';

/** The ungraded opener: the topic's grammar points and its pronunciation
 * focus, shown once before the exercises start. Reading only — nothing here is
 * scored, so there is no answer path out of it besides "I understand". */
export function TopicIntroCard({ detail, onStart }: { detail: ApiTopicDetail; onStart: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="animate-pop max-w-[560px] mx-auto">
      <div className="text-center mb-5">
        <div className="text-[46px] leading-none mb-1">{detail.emoji}</div>
        <h2 className="font-display font-extrabold text-[24px] text-text m-0">{detail.title}</h2>
      </div>

      <div className="flex flex-col gap-3">
        <div className="text-[11.5px] font-extrabold tracking-wide uppercase text-text-softer px-1">
          {t('newTopic.grammarTitle')}
        </div>

        {detail.grammar.map((g, i) => (
          <div
            key={i}
            className="bg-white border border-border-2 rounded-[20px] p-5"
            style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}
          >
            <div className="font-display font-extrabold text-[16px] mb-2" style={{ color: TOPIC_ACCENT }}>
              {g.focus}
            </div>
            <p className="text-[14px] font-bold text-text-soft leading-relaxed m-0 mb-3">{localizedText(g.explain)}</p>
            <div className="flex flex-col gap-2">
              {g.examples.map((ex, j) => (
                <div
                  key={j}
                  className="text-[15px] font-bold text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] rounded-[12px] py-[9px] px-3 text-left"
                >
                  {ex}
                </div>
              ))}
            </div>
          </div>
        ))}

        <div className="text-[11.5px] font-extrabold tracking-wide uppercase text-text-softer px-1 mt-2">
          {t('newTopic.sayItTitle')}
        </div>

        <div
          className="bg-white border border-border-2 rounded-[20px] p-5"
          style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}
        >
          <div className="font-display font-extrabold text-[16px] text-[#7C3AED] mb-2">🔊 {detail.sayIt.focus}</div>
          <p className="text-[14px] font-bold text-text-soft leading-relaxed m-0 mb-3">{localizedText(detail.sayIt.explain)}</p>
          <div className="flex gap-2 flex-wrap">
            {detail.sayIt.items.map((item, i) => (
              <span
                key={i}
                className="text-[15px] font-extrabold text-[#6D28D9] bg-[#F3E8FF] border border-[#DDD6FE] rounded-[12px] py-[7px] px-3"
              >
                {item}
              </span>
            ))}
          </div>
        </div>

        {detail.reading.length > 0 && (
          <>
            <div className="text-[11.5px] font-extrabold tracking-wide uppercase text-text-softer px-1 mt-2">
              {t('newTopic.readingTitle')}
            </div>
            {detail.reading.map((r, i) => (
              <div
                key={i}
                className="bg-white border border-border-2 rounded-[20px] p-5"
                style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}
              >
                <div className="font-display font-extrabold text-[16px] mb-2" style={{ color: TOPIC_ACCENT }}>
                  📖 {r.title}
                </div>
                <p className="text-[14.5px] font-bold text-text-soft leading-relaxed m-0 whitespace-pre-line">{r.passage}</p>
              </div>
            ))}
          </>
        )}
      </div>

      <button
        onClick={onStart}
        className="w-full mt-6 text-white font-display font-extrabold text-[16px] border-none rounded-[16px] py-[15px] cursor-pointer"
        style={{ background: TOPIC_ACCENT, boxShadow: '0 4px 0 #0F766E' }}
      >
        {t('newTopic.understood')}
      </button>
    </div>
  );
}
