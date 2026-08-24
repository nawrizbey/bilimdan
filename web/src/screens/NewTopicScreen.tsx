import { useTranslation } from 'react-i18next';

// Placeholder — nav entry shipped ahead of the feature; content/behavior to
// be specified and built in a later pass.
export function NewTopicScreen() {
  const { t } = useTranslation();

  return (
    <div className="animate-pop max-w-[640px] mx-auto flex flex-col items-center text-center py-20 gap-3">
      <div className="w-16 h-16 rounded-[20px] bg-[#F0FDFA] flex items-center justify-center text-[30px]">🌱</div>
      <h2 className="font-display font-extrabold text-[22px] text-text">{t('newTopic.title')}</h2>
      <p className="text-[14px] font-bold text-text-softer">{t('newTopic.comingSoon')}</p>
    </div>
  );
}
