import { useEffect, useRef, useState } from 'react';
import { adminFetch } from './adminApi';

interface ReviewUnit {
  id: number;
  title: string;
  titleEn: string | null;
  titleUz: string | null;
  emoji: string;
  order: number;
  pending: number;
  reviewed: number;
}

interface ReviewWord {
  id: number;
  en: string;
  ipa: string;
  kaa: string;
  uz: string | null;
  example: string;
  emoji: string;
  order: number;
  reviewed: boolean;
}

type Draft = Pick<ReviewWord, 'ipa' | 'kaa' | 'example' | 'emoji'> & { uz: string };
type RowState = 'clean' | 'dirty' | 'saving' | 'saved' | 'error';

function toDraft(w: ReviewWord): Draft {
  return { ipa: w.ipa, kaa: w.kaa, uz: w.uz ?? '', example: w.example, emoji: w.emoji };
}

const INPUT =
  'w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500';

/**
 * Translation review — the screen that turns imported vocabulary into
 * vocabulary students can see.
 *
 * Words arrive from a graded wordlist with an English headword, a CEFR level
 * and nothing else; a person supplies the Karakalpak and Uzbek and approves
 * the result, which is what lifts `reviewed` and puts the word in front of a
 * class. There are over a thousand of them, so this is a data-entry surface
 * before it is anything else: every field is reachable by Tab, edits save when
 * a field loses focus, and Ctrl+Enter approves the row and jumps to the next
 * one that still needs work.
 */
export function AdminReview() {
  const [units, setUnits] = useState<ReviewUnit[] | null>(null);
  const [unitsVersion, setUnitsVersion] = useState(0);
  const [unitId, setUnitId] = useState<number | null>(null);
  // Carries the query it belongs to, so switching unit shows "loading" by
  // comparison instead of a synchronous reset inside the effect.
  const [loaded, setLoaded] = useState<{ key: string; list: ReviewWord[] } | null>(null);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [rowState, setRowState] = useState<Record<number, RowState>>({});
  const [rowError, setRowError] = useState<Record<number, string>>({});
  const [showApproved, setShowApproved] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const rowRefs = useRef<Record<number, HTMLTableRowElement | null>>({});

  useEffect(() => {
    let cancelled = false;
    adminFetch('/review/units').then((res) => {
      if (cancelled || !res) return;
      const list: ReviewUnit[] = res.units ?? [];
      setUnits(list);
      // Open on the first unit that still has work, so a reviewer arrives
      // where the queue is rather than at unit 1 every time.
      setUnitId((current) => current ?? list.find((u) => u.pending > 0)?.id ?? list[0]?.id ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [unitsVersion]);

  const wordsKey = `${unitId}:${showApproved}`;
  useEffect(() => {
    if (unitId == null) return;
    let cancelled = false;
    const key = `${unitId}:${showApproved}`;
    adminFetch(`/units/${unitId}/words?state=${showApproved ? 'reviewed' : 'pending'}`).then((res) => {
      if (cancelled || !res) return;
      if (!Array.isArray(res.words)) {
        setLoadError('Sózlerdi júklew ámelge aspadı');
        return;
      }
      const list: ReviewWord[] = res.words;
      setLoaded({ key, list });
      setLoadError(null);
      setDrafts(Object.fromEntries(list.map((w) => [w.id, toDraft(w)])));
      setRowState({});
      setRowError({});
    });
    return () => {
      cancelled = true;
    };
  }, [unitId, showApproved]);

  const words = loaded?.key === wordsKey ? loaded.list : null;

  const setField = (id: number, key: keyof Draft, value: string) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));
    setRowState((prev) => ({ ...prev, [id]: 'dirty' }));
  };

  /** Sends one row. `approve` also flips the review flag, which is what makes
   * the word visible to students. Returns whether it succeeded. */
  const save = async (id: number, approve: boolean): Promise<boolean> => {
    const draft = drafts[id];
    if (!draft) return false;
    if (approve && draft.kaa.trim() === '') {
      setRowState((prev) => ({ ...prev, [id]: 'error' }));
      setRowError((prev) => ({ ...prev, [id]: 'Qaraqalpaqsha awdarma kerek' }));
      return false;
    }
    setRowState((prev) => ({ ...prev, [id]: 'saving' }));
    const res = await adminFetch(`/words/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(approve ? { ...draft, reviewed: true } : draft),
    });
    if (!res || res.error) {
      setRowState((prev) => ({ ...prev, [id]: 'error' }));
      setRowError((prev) => ({ ...prev, [id]: res?.error?.message ?? 'Saqlanbadı' }));
      return false;
    }
    setRowState((prev) => ({ ...prev, [id]: 'saved' }));
    setRowError((prev) => ({ ...prev, [id]: '' }));
    if (approve) {
      // Drop the row: this list is the queue of what still needs doing, and an
      // approved word leaving it is the visible sign of progress.
      setLoaded((prev) => (prev ? { ...prev, list: prev.list.filter((w) => w.id !== id) } : prev));
      setUnitsVersion((v) => v + 1);
    }
    return true;
  };

  const approveAndAdvance = async (id: number) => {
    const list = words ?? [];
    const next = list[list.findIndex((w) => w.id === id) + 1];
    const ok = await save(id, true);
    if (ok && next) {
      const row = rowRefs.current[next.id];
      row?.querySelector<HTMLInputElement>('input[data-first]')?.focus();
    }
  };

  const unit = units?.find((u) => u.id === unitId) ?? null;
  const totalPending = units?.reduce((n, u) => n + u.pending, 0) ?? 0;
  const totalReviewed = units?.reduce((n, u) => n + u.reviewed, 0) ?? 0;

  return (
    <div>
      <div className="flex items-baseline justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-800">Awdarma tekseriw</h1>
        {units && (
          <div className="text-sm text-slate-600">
            <span className="font-bold text-slate-800">{totalPending}</span> gezekte
            <span className="mx-2 text-slate-300">·</span>
            <span className="font-bold text-green-700">{totalReviewed}</span> tastıyıqlanǵan
          </div>
        )}
      </div>

      <div className="flex gap-6 items-start">
        <aside className="w-72 flex-none bg-white rounded border border-slate-200 max-h-[75vh] overflow-y-auto">
          {units === null ? (
            <div className="p-4 text-sm text-slate-500">Júklenbekte…</div>
          ) : (
            units.map((u) => {
              const done = u.pending === 0;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUnitId(u.id)}
                  className={`w-full text-left px-4 py-3 border-b border-slate-100 flex items-center gap-3 ${
                    u.id === unitId ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="text-lg flex-none">{u.emoji}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-slate-800 truncate">{u.titleEn ?? u.title}</span>
                    <span className="block text-xs text-slate-500">
                      {u.reviewed} / {u.reviewed + u.pending}
                    </span>
                  </span>
                  {!done && (
                    <span className="flex-none text-xs font-bold text-amber-700 bg-amber-100 rounded-full px-2 py-0.5">
                      {u.pending}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </aside>

        <section className="flex-1 min-w-0">
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm text-slate-600">
              {unit ? (
                <>
                  <span className="font-medium text-slate-800">{unit.titleEn ?? unit.title}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  {showApproved ? `${unit.reviewed} tastıyıqlanǵan` : `${unit.pending} gezekte`}
                </>
              ) : (
                '—'
              )}
            </div>
            <label className="text-sm text-slate-600 flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={showApproved} onChange={(e) => setShowApproved(e.target.checked)} />
              Tastıyıqlanǵanlardı kórsetiw
            </label>
          </div>

          <div className="bg-white rounded border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 w-40">English</th>
                  <th className="px-3 py-2 w-24">IPA</th>
                  <th className="px-3 py-2">Qaraqalpaqsha *</th>
                  <th className="px-3 py-2">O&apos;zbekcha</th>
                  <th className="px-3 py-2">Mısal gáp</th>
                  <th className="px-3 py-2 w-16">Emoji</th>
                  <th className="px-3 py-2 w-28"></th>
                </tr>
              </thead>
              <tbody>
                {words === null && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-slate-500">
                      Júklenbekte…
                    </td>
                  </tr>
                )}
                {loadError && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-red-600">
                      {loadError}
                    </td>
                  </tr>
                )}
                {words?.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-slate-500">
                      {showApproved ? 'Bul temada tastıyıqlanǵan sóz joq.' : 'Bul tema tolıq tekserilgen.'}
                    </td>
                  </tr>
                )}
                {words?.map((w) => {
                  const d = drafts[w.id];
                  const state = rowState[w.id] ?? 'clean';
                  if (!d) return null;
                  return (
                    <tr
                      key={w.id}
                      ref={(el) => {
                        rowRefs.current[w.id] = el;
                      }}
                      className={state === 'error' ? 'bg-red-50' : state === 'saved' ? 'bg-green-50' : ''}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          approveAndAdvance(w.id);
                        }
                      }}
                    >
                      <td className="px-3 py-2 align-top">
                        <div className="font-medium text-slate-800">{w.en}</div>
                        {rowError[w.id] && <div className="text-xs text-red-600 mt-1">{rowError[w.id]}</div>}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          className={INPUT}
                          value={d.ipa}
                          onChange={(e) => setField(w.id, 'ipa', e.target.value)}
                          onBlur={() => state === 'dirty' && save(w.id, false)}
                        />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          data-first
                          className={INPUT}
                          value={d.kaa}
                          onChange={(e) => setField(w.id, 'kaa', e.target.value)}
                          onBlur={() => state === 'dirty' && save(w.id, false)}
                        />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          className={INPUT}
                          value={d.uz}
                          onChange={(e) => setField(w.id, 'uz', e.target.value)}
                          onBlur={() => state === 'dirty' && save(w.id, false)}
                        />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          className={INPUT}
                          value={d.example}
                          onChange={(e) => setField(w.id, 'example', e.target.value)}
                          onBlur={() => state === 'dirty' && save(w.id, false)}
                        />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          className={`${INPUT} text-center`}
                          value={d.emoji}
                          onChange={(e) => setField(w.id, 'emoji', e.target.value)}
                          onBlur={() => state === 'dirty' && save(w.id, false)}
                        />
                      </td>
                      <td className="px-3 py-2 align-top text-right">
                        {showApproved ? (
                          <button
                            type="button"
                            onClick={() => save(w.id, false)}
                            disabled={state === 'saving'}
                            className="text-xs text-slate-600 hover:text-slate-900 disabled:opacity-50"
                          >
                            {state === 'saving' ? '…' : state === 'saved' ? 'Saqlandı' : 'Saqlaw'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => approveAndAdvance(w.id)}
                            disabled={state === 'saving' || d.kaa.trim() === ''}
                            className="text-xs font-bold rounded px-3 py-1.5 bg-green-600 text-white hover:bg-green-700 disabled:bg-slate-200 disabled:text-slate-400"
                          >
                            {state === 'saving' ? '…' : 'Tastıyıqlaw'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-slate-500 mt-3">
            Maydan fokustan shıqqanda avtomat saqlanadı. Ctrl+Enter — qatardı tastıyıqlap, keyingisine ótedi.
            Tastıyıqlanǵan sóz sol waqıtta oqıwshılarǵa kórinedi.
          </p>
        </section>
      </div>
    </div>
  );
}
