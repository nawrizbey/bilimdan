import { useEffect, useMemo, useState } from 'react';
import { adminFetch } from './adminApi';

// TASK.md C2. Admin panel is English/technical (not routed through the
// student i18n bundle, per the task's own instruction) and stays inside the
// existing Tailwind slate/blue admin chrome for visual consistency with
// AdminStats.tsx etc. Chart MARKS (lines, dots) use the dataviz skill's
// validated categorical palette instead of arbitrary Tailwind colors, since
// those are the pixels that actually need CVD/contrast validation — see the
// `--series-*` custom properties below, taken from the skill's reference
// palette (slot 1 blue / slot 2 orange), each pair passing the skill's
// validator in both light and dark.

interface AdminMetrics {
  range: { from: string; to: string };
  dau: { dateKey: string; count: number }[];
  wau: { weekStart: string; count: number }[];
  mau: { month: string; count: number }[];
  retention: {
    weekly: { cohortWeekStart: string; nextWeekStart: string; cohortSize: number; returned: number; retentionPct: number | null }[];
  };
  sessionDuration: { sampleCount: number; avgMs: number | null; medianMs: number | null };
  wordsLearnedPerDay: { dateKey: string; count: number }[];
  totals: { registered: number; everActive: number };
  bySchool: { schoolId: number; schoolName: string; registered: number; activeInRange: number }[];
  byGrade: { grade: string; registered: number; activeInRange: number }[];
  meta: {
    generatedAt: string;
    excludedDemoUsers: number;
    definitions: Record<string, string>;
    historicalDataCaveat: string;
  };
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysKey(dateKey: string, days: number): string {
  const d = new Date(dateKey + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatMs(ms: number | null): string {
  if (ms == null) return '—';
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${s}s`;
}

function csvEscape(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const body = rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
  // Leading BOM so Excel opens UTF-8 (Karakalpak/Uzbek diacritics, school
  // names) correctly instead of guessing a legacy codepage — TASK.md C2's
  // own accept criterion.
  const blob = new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// --- DAU/WAU line chart ------------------------------------------------

const CHART_W = 760;
const CHART_H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 40 };

function DauWauChart({ dau, wau }: { dau: AdminMetrics['dau']; wau: AdminMetrics['wau'] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const plotW = CHART_W - PAD.left - PAD.right;
  const plotH = CHART_H - PAD.top - PAD.bottom;

  const maxY = Math.max(1, ...dau.map((d) => d.count));
  const x = (i: number) => PAD.left + (dau.length <= 1 ? 0 : (i / (dau.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / maxY) * plotH;

  // WAU is weekly-bucketed; align each day to its week's value so both
  // series share the same X axis (one axis — never a second scale).
  const wauByWeek = useMemo(() => new Map(wau.map((w) => [w.weekStart, w.count])), [wau]);
  function weekStartOf(dateKey: string): string {
    const d = new Date(dateKey + 'T00:00:00Z');
    const dow = d.getUTCDay();
    const diff = (dow + 6) % 7;
    d.setUTCDate(d.getUTCDate() - diff);
    return d.toISOString().slice(0, 10);
  }
  const wauSeries = dau.map((d) => wauByWeek.get(weekStartOf(d.dateKey)) ?? 0);

  const dauPath = dau.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(d.count)}`).join(' ');
  const wauPath = wauSeries.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(v)}`).join(' ');

  const gridLines = [0, 0.25, 0.5, 0.75, 1];
  const tickEvery = Math.max(1, Math.ceil(dau.length / 6));

  function handleMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const rel = (px - PAD.left) / plotW;
    const idx = Math.round(rel * (dau.length - 1));
    setHoverIdx(Math.max(0, Math.min(dau.length - 1, idx)));
  }

  const hovered = hoverIdx != null ? dau[hoverIdx] : null;

  return (
    <div className="admin-metrics-chart">
      <style>{`
        .admin-metrics-chart {
          --surface: #ffffff;
          --grid: #e2e8f0;
          --axis: #cbd5e1;
          --ink-muted: #64748b;
          --series-dau: #2a78d6;
          --series-wau: #eb6834;
        }
        @media (prefers-color-scheme: dark) {
          .admin-metrics-chart {
            --surface: #1a1a19;
            --grid: #2c2c2a;
            --axis: #383835;
            --ink-muted: #c3c2b7;
            --series-dau: #3987e5;
            --series-wau: #d95926;
          }
        }
      `}</style>
      <div className="flex items-center gap-4 mb-2 text-xs font-medium">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-[2px]" style={{ background: 'var(--series-dau)' }} />
          <span style={{ color: 'var(--ink-muted)' }}>Daily active users (DAU)</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-[2px]" style={{ background: 'var(--series-wau)' }} />
          <span style={{ color: 'var(--ink-muted)' }}>Weekly active users (WAU), aligned per day</span>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="w-full h-auto"
        style={{ background: 'var(--surface)' }}
        onPointerMove={handleMove}
        onPointerLeave={() => setHoverIdx(null)}
      >
        {gridLines.map((g) => (
          <line
            key={g}
            x1={PAD.left}
            x2={CHART_W - PAD.right}
            y1={PAD.top + plotH * g}
            y2={PAD.top + plotH * g}
            stroke="var(--grid)"
            strokeWidth={1}
          />
        ))}
        <text x={4} y={PAD.top + 4} fontSize={10} fill="var(--ink-muted)">
          {maxY}
        </text>
        <text x={4} y={PAD.top + plotH} fontSize={10} fill="var(--ink-muted)">
          0
        </text>

        {dau.map((d, i) =>
          i % tickEvery === 0 ? (
            <text key={d.dateKey} x={x(i)} y={CHART_H - 8} fontSize={9} fill="var(--ink-muted)" textAnchor="middle">
              {d.dateKey.slice(5)}
            </text>
          ) : null,
        )}

        <path d={wauPath} fill="none" stroke="var(--series-wau)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <path d={dauPath} fill="none" stroke="var(--series-dau)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

        {dau.length > 0 && (
          <>
            <circle cx={x(dau.length - 1)} cy={y(dau[dau.length - 1].count)} r={4} fill="var(--series-dau)" stroke="var(--surface)" strokeWidth={2} />
            <circle
              cx={x(dau.length - 1)}
              cy={y(wauSeries[wauSeries.length - 1])}
              r={4}
              fill="var(--series-wau)"
              stroke="var(--surface)"
              strokeWidth={2}
            />
          </>
        )}

        {hoverIdx != null && (
          <line x1={x(hoverIdx)} x2={x(hoverIdx)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--axis)" strokeWidth={1} />
        )}
      </svg>
      {hovered && (
        <div className="text-xs mt-1 flex items-center gap-3" style={{ color: 'var(--ink-muted)' }}>
          <span className="font-semibold text-slate-700">{hovered.dateKey}</span>
          <span>
            <span className="inline-block w-2 h-[2px] mr-1 align-middle" style={{ background: 'var(--series-dau)' }} />
            DAU <strong className="text-slate-800">{hovered.count}</strong>
          </span>
          <span>
            <span className="inline-block w-2 h-[2px] mr-1 align-middle" style={{ background: 'var(--series-wau)' }} />
            WAU <strong className="text-slate-800">{wauSeries[hoverIdx!]}</strong>
          </span>
        </div>
      )}
    </div>
  );
}

// --- Screen --------------------------------------------------------------

export function AdminMetrics() {
  const [from, setFrom] = useState(() => addDaysKey(todayKey(), -29));
  const [to, setTo] = useState(() => todayKey());
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [error, setError] = useState('');
  // Derived from which range the data in state actually covers, rather than a
  // stored flag flipped synchronously at the top of the effect. The cancelled
  // flag matters here more than anywhere else in the admin panel: changing the
  // date pickers quickly fires overlapping requests, and without it a slower
  // earlier response could land last and overwrite the newer range's numbers.
  const [loadedRange, setLoadedRange] = useState<string | null>(null);
  const loading = loadedRange !== `${from}..${to}`;

  useEffect(() => {
    let cancelled = false;
    adminFetch(`/metrics?from=${from}&to=${to}`)
      .then((data) => {
        if (cancelled) return;
        if (data) setMetrics(data as AdminMetrics);
        setError('');
        setLoadedRange(`${from}..${to}`);
      })
      .catch(() => {
        if (cancelled) return;
        setError('Failed to load metrics');
        setLoadedRange(`${from}..${to}`);
      });
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  function handleExportCsv() {
    if (!metrics) return;
    const rows: (string | number)[][] = [];
    rows.push(['Bilimdan admin metrics export', `generated ${metrics.meta.generatedAt}`, `range ${metrics.range.from}..${metrics.range.to}`]);
    rows.push([]);
    rows.push(['DAU by day']);
    rows.push(['date', 'dau']);
    for (const d of metrics.dau) rows.push([d.dateKey, d.count]);
    rows.push([]);
    rows.push(['WAU by week']);
    rows.push(['weekStart', 'wau']);
    for (const w of metrics.wau) rows.push([w.weekStart, w.count]);
    rows.push([]);
    rows.push(['Weekly retention']);
    rows.push(['cohortWeekStart', 'nextWeekStart', 'cohortSize', 'returned', 'retentionPct']);
    for (const r of metrics.retention.weekly) rows.push([r.cohortWeekStart, r.nextWeekStart, r.cohortSize, r.returned, r.retentionPct ?? '']);
    rows.push([]);
    rows.push(['Words learned per day']);
    rows.push(['date', 'wordsLearned']);
    for (const w of metrics.wordsLearnedPerDay) rows.push([w.dateKey, w.count]);
    rows.push([]);
    rows.push(['By school']);
    rows.push(['school', 'registered', 'activeInRange']);
    for (const s of metrics.bySchool) rows.push([s.schoolName, s.registered, s.activeInRange]);
    rows.push([]);
    rows.push(['By grade']);
    rows.push(['grade', 'registered', 'activeInRange']);
    for (const g of metrics.byGrade) rows.push([g.grade, g.registered, g.activeInRange]);

    downloadCsv(`bilimdan-metrics-${metrics.range.from}_${metrics.range.to}.csv`, rows);
  }

  const latestDau = metrics?.dau[metrics.dau.length - 1]?.count ?? null;
  const latestRetention = metrics?.retention.weekly[metrics.retention.weekly.length - 1] ?? null;
  const totalWordsLearned = metrics?.wordsLearnedPerDay.reduce((sum, d) => sum + d.count, 0) ?? null;

  const summaryText = metrics
    ? [
        `Ariza ushın sanlar — ${metrics.range.from} .. ${metrics.range.to}`,
        `Ro'yxatdan o'tgan foydalanuvchilar (jami): ${metrics.totals.registered}`,
        `Hech bo'lmasa bir marta faol bo'lgan (jami): ${metrics.totals.everActive}`,
        `Kunlik faol foydalanuvchi (DAU, so'nggi kun): ${latestDau ?? '—'} — ${metrics.meta.definitions.dau}`,
        `Haftalik faol foydalanuvchi (WAU, so'nggi hafta): ${metrics.wau[metrics.wau.length - 1]?.count ?? '—'} — ${metrics.meta.definitions.wau}`,
        `Haftalik retention (so'nggi to'liq kogorta): ${latestRetention?.retentionPct != null ? latestRetention.retentionPct + '%' : '—'} — ${metrics.meta.definitions.weeklyRetention}`,
        `O'rtacha sessiya davomiyligi: ${formatMs(metrics.sessionDuration.avgMs)} (n=${metrics.sessionDuration.sampleCount}) — ${metrics.meta.definitions.sessionDuration}`,
        `Diapazonda o'rganilgan so'zlar (jami): ${totalWordsLearned ?? '—'} — ${metrics.meta.definitions.wordsLearnedPerDay}`,
        ``,
        `Eslatma: ${metrics.meta.historicalDataCaveat}`,
        `Demo hisoblar chetlatildi: ${metrics.meta.excludedDemoUsers}`,
      ].join('\n')
    : '';

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
        <h2 className="text-lg font-bold text-slate-800">Metrics</h2>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="border border-slate-300 rounded px-2 py-1 text-sm"
          />
          <span className="text-slate-400 text-sm">to</span>
          <input
            type="date"
            value={to}
            min={from}
            max={todayKey()}
            onChange={(e) => setTo(e.target.value)}
            className="border border-slate-300 rounded px-2 py-1 text-sm"
          />
          <button
            onClick={handleExportCsv}
            disabled={!metrics}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium px-3 py-1.5 rounded"
          >
            CSV yúklep alıw
          </button>
        </div>
      </div>

      {error && <p className="text-red-600 text-sm mb-4">{error}</p>}
      {loading && <p className="text-slate-500 text-sm">Loading…</p>}

      {metrics && (
        <>
          <div className="bg-white rounded-lg border border-slate-200 p-5 mb-6 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-800">Ariza ushın sanlar</h3>
              <button
                onClick={() => navigator.clipboard.writeText(summaryText)}
                className="text-xs font-medium text-blue-600 hover:text-blue-800"
              >
                Copy
              </button>
            </div>
            <pre className="text-xs text-slate-600 whitespace-pre-wrap font-sans leading-relaxed">{summaryText}</pre>
          </div>

          <div className="grid grid-cols-4 gap-4 mb-6">
            {[
              { label: 'Registered', value: metrics.totals.registered },
              { label: 'Ever active', value: metrics.totals.everActive },
              { label: 'Avg session', value: formatMs(metrics.sessionDuration.avgMs) },
              { label: 'Words learned (range)', value: totalWordsLearned ?? 0 },
            ].map((c) => (
              <div key={c.label} className="bg-white rounded-lg border border-slate-200 p-4 text-center shadow-sm">
                <div className="text-2xl font-bold text-blue-600">{c.value}</div>
                <div className="text-xs text-slate-500 mt-1">{c.label}</div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-5 mb-6 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 mb-3">DAU / WAU</h3>
            <DauWauChart dau={metrics.dau} wau={metrics.wau} />
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-5 mb-6 shadow-sm overflow-x-auto">
            <h3 className="text-sm font-bold text-slate-800 mb-3">
              Weekly retention <span className="font-normal text-slate-400">— {metrics.meta.definitions.weeklyRetention}</span>
            </h3>
            {metrics.retention.weekly.length === 0 ? (
              <p className="text-sm text-slate-500">Not enough data yet for a full cohort pair.</p>
            ) : (
              <table className="w-full text-sm min-w-[480px]">
                <thead>
                  <tr className="text-left text-xs font-semibold text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-3">Cohort week</th>
                    <th className="py-2 pr-3">Next week</th>
                    <th className="py-2 pr-3">Cohort size</th>
                    <th className="py-2 pr-3">Returned</th>
                    <th className="py-2 pr-3">Retention</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.retention.weekly.map((r) => (
                    <tr key={r.cohortWeekStart} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-2 pr-3 font-mono text-xs">{r.cohortWeekStart}</td>
                      <td className="py-2 pr-3 font-mono text-xs">{r.nextWeekStart}</td>
                      <td className="py-2 pr-3">{r.cohortSize}</td>
                      <td className="py-2 pr-3">{r.returned}</td>
                      <td className="py-2 pr-3 font-semibold">
                        {r.retentionPct != null ? (
                          <span className={r.retentionPct >= 40 ? 'text-green-600' : 'text-amber-600'}>{r.retentionPct}%</span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm overflow-x-auto">
            <h3 className="text-sm font-bold text-slate-800 mb-3">By school</h3>
            {metrics.bySchool.length === 0 ? (
              <p className="text-sm text-slate-500">No non-demo users registered yet.</p>
            ) : (
              <table className="w-full text-sm min-w-[420px]">
                <thead>
                  <tr className="text-left text-xs font-semibold text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-3">School</th>
                    <th className="py-2 pr-3">Registered</th>
                    <th className="py-2 pr-3">Active in range</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.bySchool.map((s) => (
                    <tr key={s.schoolId} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-2 pr-3">{s.schoolName}</td>
                      <td className="py-2 pr-3">{s.registered}</td>
                      <td className="py-2 pr-3">{s.activeInRange}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <p className="text-xs text-slate-400 mt-4">
            Generated {new Date(metrics.meta.generatedAt).toLocaleString()} · {metrics.meta.excludedDemoUsers} demo account(s) excluded ·{' '}
            {metrics.meta.historicalDataCaveat}
          </p>
        </>
      )}
    </div>
  );
}
