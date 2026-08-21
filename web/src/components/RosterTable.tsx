import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContentLoader } from './ContentLoader';
import type { ClassRosterEntry, RiskFlag } from '../types/api';

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString();
}

const RISK_DOT_COLOR: Record<ClassRosterEntry['risk']['level'], string> = {
  high: '#EF4444',
  watch: '#F59E0B',
  none: 'transparent',
};

const RISK_FLAG_KEY: Record<RiskFlag, string> = {
  inactive: 'teacher.riskInactive',
  struggling: 'teacher.riskStruggling',
  behind: 'teacher.riskBehind',
  streakBroken: 'teacher.riskStreakBroken',
};

/** The class-roster table + at-risk panel, shared by TeacherScreen (a
 * teacher's own class) and SchoolScreen (TASK.md B3, a director drilling
 * into any class in their school) — same data shape (`ClassRosterEntry`
 * from `getClassRoster`), same presentation, so it lives in one place
 * instead of drifting between the two dashboards. */
export function RosterTable({ roster, loading }: { roster: ClassRosterEntry[] | null; loading: boolean }) {
  const { t } = useTranslation();
  const [showOnlyAtRisk, setShowOnlyAtRisk] = useState(false);

  return (
    <>
      {!loading && roster && (
        <div
          className="bg-[#FFFBEB] border border-[#FDE68A] rounded-[22px] p-[18px] mb-5"
          style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}
        >
          <div className="font-display font-extrabold text-[15px] text-[#92400E] mb-3">{t('teacher.riskPanelTitle')}</div>
          {roster.filter((r) => r.risk.level === 'high').length === 0 ? (
            <div className="text-[13.5px] font-bold text-[#92400E]/80">{t('teacher.riskPanelEmpty')}</div>
          ) : (
            <div className="flex flex-col gap-2">
              {roster
                .filter((r) => r.risk.level === 'high')
                .map((r) => (
                  <div key={r.userId} className="flex items-center gap-2 flex-wrap text-[13.5px]">
                    <span className="font-extrabold text-text">{r.fullName}</span>
                    <span className="text-[#92400E] font-bold">{r.risk.flags.map((f) => t(RISK_FLAG_KEY[f])).join(' · ')}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      <div className="bg-white border border-border-2 rounded-[22px] p-[18px] mb-5 overflow-x-auto" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em]">{t('teacher.rosterTitle')}</div>
          {!loading && roster && roster.length > 0 && (
            <label className="flex items-center gap-[6px] text-[12.5px] font-bold text-text-softer cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showOnlyAtRisk}
                onChange={(e) => setShowOnlyAtRisk(e.target.checked)}
                className="w-[15px] h-[15px] cursor-pointer accent-[#F59E0B]"
              />
              {t('teacher.riskFilterToggle')}
            </label>
          )}
        </div>
        {loading && <ContentLoader />}
        {!loading && roster && roster.length === 0 && <div className="text-[13.5px] font-bold text-text-softer">{t('teacher.rosterEmpty')}</div>}
        {!loading && roster && roster.length > 0 && (
          <table className="w-full text-[13.5px] min-w-[560px]">
            <thead>
              <tr className="text-left text-[11px] font-extrabold text-text-softer tracking-[.04em] border-b border-border-3">
                <th className="py-2 pr-2 w-4"></th>
                <th className="py-2 pr-3">{t('teacher.rosterName')}</th>
                <th className="py-2 pr-3">{t('teacher.rosterWords')}</th>
                <th className="py-2 pr-3">{t('teacher.rosterXp')}</th>
                <th className="py-2 pr-3">{t('teacher.rosterStreak')}</th>
                <th className="py-2 pr-3">{t('teacher.rosterBlocksWeek')}</th>
                <th className="py-2 pr-3">{t('teacher.rosterLastActive')}</th>
              </tr>
            </thead>
            <tbody>
              {roster
                .filter((r) => !showOnlyAtRisk || r.risk.level !== 'none')
                .map((r) => (
                  <tr key={r.userId} className="border-b border-border-3 last:border-b-0">
                    <td className="py-[10px] pr-2">
                      {r.risk.level !== 'none' && (
                        <span
                          role="img"
                          aria-label={t('teacher.riskDotAria', { level: r.risk.level }) ?? undefined}
                          className="inline-block w-[9px] h-[9px] rounded-full"
                          style={{ background: RISK_DOT_COLOR[r.risk.level] }}
                        />
                      )}
                    </td>
                    <td className="py-[10px] pr-3 font-bold text-text">{r.fullName}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{r.wordsKnownCount}</td>
                    <td className="py-[10px] pr-3 font-extrabold text-[#EAB308]">{r.xp}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{r.streak}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{r.blocksThisWeek}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{formatDate(r.lastActiveDate) ?? t('teacher.rosterNever')}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
