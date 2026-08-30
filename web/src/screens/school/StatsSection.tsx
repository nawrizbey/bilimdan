import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContentLoader } from '../../components/ContentLoader';
import { LoadError } from '../../components/LoadError';
import { describeError } from '../../lib/errorMessage';
import { compareGroups, formatGroupName } from '../../lib/groups';
import { getSchoolOverview } from '../../lib/schoolApi';
import type { SchoolOverview } from '../../types/api';
import { Card, EmptyState, Eyebrow, TableScroll, TD, TD_KEY, TD_MUTED, TH } from './shared';

const SPARK_W = 900;
const SPARK_H = 72;
const SPARK_PAD = 6;

/** A compact, non-interactive trend line — the spec asks for a 30-day
 * activity sparkline, not the hoverable chart AdminMetrics.tsx has, so this
 * stays a tiny self-contained renderer rather than pulling that in. */
function Sparkline({ points }: { points: SchoolOverview['sparkline'] }) {
  const max = Math.max(1, ...points.map((p) => p.activeCount));
  const stepX = points.length > 1 ? (SPARK_W - SPARK_PAD * 2) / (points.length - 1) : 0;
  const y = (v: number) => SPARK_H - SPARK_PAD - (v / max) * (SPARK_H - SPARK_PAD * 2);
  const line = points.map((p, i) => `${SPARK_PAD + i * stepX},${y(p.activeCount)}`).join(' ');
  const area = `${line} ${SPARK_PAD + (points.length - 1) * stepX},${SPARK_H} ${SPARK_PAD},${SPARK_H}`;

  return (
    <svg viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} preserveAspectRatio="none" className="w-full h-[72px] block" aria-hidden="true">
      <polyline points={area} fill="#0EA5E9" opacity=".07" stroke="none" />
      <polyline points={line} fill="none" stroke="#0EA5E9" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Kpi({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="bg-white border border-border-2 rounded-[18px] p-4" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
      <div className="text-[11px] font-extrabold text-text-softer tracking-[.04em] mb-1">{label}</div>
      <div className="font-display font-extrabold text-[24px]" style={{ color: accent ?? '#0F172A' }}>
        {value}
      </div>
    </div>
  );
}

export function StatsSection() {
  const { t } = useTranslation();
  const [overview, setOverview] = useState<SchoolOverview | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getSchoolOverview()
      .then((data) => {
        if (cancelled) return;
        setOverview(data);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  if (overview === null && loadError !== null) {
    return <LoadError message={describeError(t, loadError)} onRetry={() => setReloadKey((k) => k + 1)} />;
  }
  if (overview === null) return <ContentLoader />;

  const groups = [...overview.groups].sort(compareGroups);

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-5">
        <Kpi label={t('school.statTeachers')} value={overview.totals.teachers} />
        <Kpi label={t('school.statGroups')} value={overview.totals.groups} />
        <Kpi label={t('school.statStudents')} value={overview.totals.students} />
        <Kpi label={t('school.statActiveToday')} value={overview.totals.activeToday} accent="#16A34A" />
        <Kpi label={t('school.statActiveWeek')} value={overview.totals.activeWeek} />
      </div>

      <Card>
        <Eyebrow>{t('school.sparklineTitle')}</Eyebrow>
        {overview.sparkline.length === 0 ? (
          <div className="text-[13.5px] font-bold text-text-softer">{t('school.sparklineEmpty')}</div>
        ) : (
          <Sparkline points={overview.sparkline} />
        )}
      </Card>

      <Card>
        <Eyebrow>{t('school.groupBreakdownTitle')}</Eyebrow>
        {groups.length === 0 ? (
          <EmptyState emoji="📊" title={t('school.statsEmptyTitle')} hint={t('school.statsEmptyHint')} />
        ) : (
          <TableScroll minWidth={620}>
            <thead>
              <tr className="border-b border-border-3">
                <th className={TH}>{t('school.colGroup')}</th>
                <th className={TH}>{t('school.colTeacher')}</th>
                <th className={TH}>{t('school.colStudents')}</th>
                <th className={TH}>{t('school.colAvgXp')}</th>
                <th className={TH}>{t('school.colActiveWeek')}</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const empty = g.studentCount === 0;
                return (
                  <tr key={g.id} className="border-b border-border-3 last:border-b-0">
                    <td className={TD_KEY}>{formatGroupName(t, g)}</td>
                    <td className={TD}>{g.teacherName}</td>
                    <td className={empty ? TD_MUTED : TD}>{g.studentCount}</td>
                    <td className={empty ? TD_MUTED : TD}>{empty ? '—' : g.avgXp}</td>
                    <td className={empty ? TD_MUTED : TD}>{empty ? '—' : g.activeWeek}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableScroll>
        )}
      </Card>
    </>
  );
}
