import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/useAppStore';
import type { SkillBands } from '../types/api';

const SKILL_EMOJI: Record<keyof SkillBands, string> = {
  listening: '🎧',
  reading: '📖',
  writing: '✍️',
  speaking: '🗣️',
};

function isSkillKey(value: string | undefined): value is keyof SkillBands {
  return value === 'listening' || value === 'reading' || value === 'writing' || value === 'speaking';
}

export function SkillScreen() {
  const { t } = useTranslation();
  const { skill } = useParams<{ skill: string }>();
  const skills = useAppStore((s) => s.skills);
  const skillsProgress = useAppStore((s) => s.skillsProgress);

  if (!isSkillKey(skill)) {
    return null;
  }

  const band = skills[skill];
  const progress = skillsProgress[skill];
  const name = t(`skill.${skill}`);

  return (
    <div className="animate-pop max-w-[640px] mx-auto flex flex-col items-center text-center py-16 gap-3">
      <div className="w-16 h-16 rounded-[20px] bg-[#F0FDFA] flex items-center justify-center text-[30px]">
        {SKILL_EMOJI[skill]}
      </div>
      <h2 className="font-display font-extrabold text-[22px] text-text">{t('skill.title', { name })}</h2>
      {band != null ? (
        <div className="font-display font-extrabold text-[48px] text-text">{band.toFixed(1)}</div>
      ) : (
        <p className="text-[14px] font-bold text-text-softer">
          {t('skill.notEnoughData')} ({progress.total}/5)
        </p>
      )}
      <p className="text-[13px] font-bold text-text-softer max-w-[420px]">{t('skill.basedOn')}</p>
      {progress.total > 0 && (
        <p className="text-[12px] font-bold text-text-softer">
          {t('skill.progress', { correct: progress.correct, total: progress.total })}
        </p>
      )}
    </div>
  );
}
