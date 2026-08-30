import { type FormEvent, useDeferredValue, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ContentLoader } from '../../components/ContentLoader';
import { LoadError } from '../../components/LoadError';
import { ModalCard } from '../../components/ModalCard';
import { describeError } from '../../lib/errorMessage';
import { inputClass, selectClass } from '../../lib/formStyles';
import {
  ADMIN_CREATED_PASSWORD_MIN,
  BULK_STUDENT_LIMIT,
  compareGroups,
  formatGroupName,
  GRADES,
  parseBulkNames,
} from '../../lib/groups';
import {
  createSchoolStudent,
  createSchoolStudentsBulk,
  deleteSchoolStudent,
  getSchoolGroups,
  getSchoolStudents,
  updateSchoolStudent,
} from '../../lib/schoolApi';
import type { GeneratedCredential, SchoolGroup, SchoolStudent, SchoolStudentsPage } from '../../types/api';
import { CredentialsDialog } from './CredentialsDialog';
import {
  Card,
  EmptyState,
  Eyebrow,
  FieldLabel,
  FormError,
  GHOST_BTN,
  InfoBanner,
  PRIMARY_BTN,
  ROW_DANGER,
  ROW_LINK,
  TableScroll,
  TD,
  TD_KEY,
  TD_MUTED,
  TH,
} from './shared';

const PAGE_SIZE = 25;

function formatLastActive(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString();
}

interface CredentialsView {
  credentials: GeneratedCredential[];
  groupName: string;
}

export function StudentsSection() {
  const { t } = useTranslation();

  const [groups, setGroups] = useState<SchoolGroup[] | null>(null);
  const [groupsError, setGroupsError] = useState<unknown>(null);
  const [page, setPage] = useState<SchoolStudentsPage | null>(null);
  const [pageError, setPageError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [query, setQuery] = useState('');
  // React defers the value instead of a debounce timer, so the filter stays
  // derived from what is typed — no setState-in-a-timeout syncing a second
  // copy of the same string.
  const deferredQuery = useDeferredValue(query.trim());
  const [gradeFilter, setGradeFilter] = useState('');
  const [groupFilter, setGroupFilter] = useState<number | ''>('');
  const [offset, setOffset] = useState(0);

  const [credentialsView, setCredentialsView] = useState<CredentialsView | null>(null);
  const [addingOne, setAddingOne] = useState(false);
  const [editing, setEditing] = useState<SchoolStudent | null>(null);
  const [moving, setMoving] = useState<SchoolStudent | null>(null);
  const [deleting, setDeleting] = useState<SchoolStudent | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSchoolGroups()
      .then((res) => {
        if (cancelled) return;
        setGroups(res);
        setGroupsError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setGroupsError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let cancelled = false;
    getSchoolStudents({
      limit: PAGE_SIZE,
      offset,
      ...(groupFilter !== '' ? { groupId: groupFilter } : {}),
      ...(gradeFilter ? { grade: gradeFilter } : {}),
      ...(deferredQuery ? { q: deferredQuery } : {}),
    })
      .then((res) => {
        if (cancelled) return;
        setPage(res);
        setPageError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setPageError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey, offset, groupFilter, gradeFilter, deferredQuery]);

  const reload = () => setReloadKey((k) => k + 1);

  // A filter change that keeps the old offset would land on an empty page —
  // reset to the first page whenever the query itself changes.
  const applyFilter = (change: () => void) => {
    setOffset(0);
    change();
  };

  const firstLoadFailed = (groups === null || page === null) && (groupsError !== null || pageError !== null);
  if (firstLoadFailed) {
    return (
      <LoadError message={describeError(t, groupsError ?? pageError)} onRetry={() => setReloadKey((k) => k + 1)} />
    );
  }
  if (groups === null || page === null) return <ContentLoader />;

  const sortedGroups = [...groups].sort(compareGroups);
  const filtered = deferredQuery !== '' || gradeFilter !== '' || groupFilter !== '';
  const from = page.total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + page.students.length, page.total);

  return (
    <>
      {sortedGroups.length === 0 ? (
        <InfoBanner tone="warn">{t('school.studentsNeedGroup')}</InfoBanner>
      ) : (
        <BulkAddCard
          groups={sortedGroups}
          onCreated={(credentials, groupName) => {
            setCredentialsView({ credentials, groupName });
            reload();
          }}
        />
      )}

      <Card>
        <div className="flex gap-[10px] items-center flex-wrap mb-4">
          <input
            value={query}
            onChange={(e) => applyFilter(() => setQuery(e.target.value))}
            className={`${inputClass(false, 'compact')} flex-1 min-w-[200px]`}
            placeholder={t('school.searchPlaceholder')}
            aria-label={t('school.searchPlaceholder')}
          />
          <select
            value={gradeFilter}
            onChange={(e) => applyFilter(() => setGradeFilter(e.target.value))}
            aria-label={t('school.filterGradeAll')}
            className={`${selectClass(false, 'compact')} w-auto min-w-[120px]`}
          >
            <option value="">{t('school.filterGradeAll')}</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {t('school.filterGrade', { grade: g })}
              </option>
            ))}
          </select>
          <select
            value={groupFilter}
            onChange={(e) => applyFilter(() => setGroupFilter(e.target.value ? Number(e.target.value) : ''))}
            aria-label={t('school.filterGroupAll')}
            className={`${selectClass(false, 'compact')} w-auto min-w-[180px]`}
          >
            <option value="">{t('school.filterGroupAll')}</option>
            {sortedGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {formatGroupName(t, g)}
              </option>
            ))}
          </select>
          <button type="button" className={GHOST_BTN} disabled={sortedGroups.length === 0} onClick={() => setAddingOne(true)}>
            {t('school.addOneBtn')}
          </button>
        </div>

        {pageError !== null && <FormError message={describeError(t, pageError)} />}

        {page.students.length === 0 ? (
          filtered ? (
            <EmptyState emoji="🔍" title={t('school.studentsNoMatchTitle')} hint={t('school.studentsNoMatchHint')} />
          ) : (
            <EmptyState emoji="🧑‍🎓" title={t('school.studentsEmptyTitle')} hint={t('school.studentsEmptyHint')} />
          )
        ) : (
          <>
            <TableScroll minWidth={860}>
              <thead>
                <tr className="border-b border-border-3">
                  <th className={TH}>{t('school.colName')}</th>
                  <th className={TH}>{t('school.colUsername')}</th>
                  <th className={TH}>{t('school.colGroup')}</th>
                  <th className={TH}>{t('school.colXp')}</th>
                  <th className={TH}>{t('school.colWordsKnown')}</th>
                  <th className={TH}>{t('school.colLastActive')}</th>
                  <th className={TH} style={{ width: 230 }} />
                </tr>
              </thead>
              <tbody>
                {page.students.map((s) => {
                  const lastActive = formatLastActive(s.lastActiveDate);
                  return (
                    <tr key={s.id} className="border-b border-border-3 last:border-b-0">
                      <td className={TD_KEY}>{s.fullName}</td>
                      <td className={`${TD} font-mono`}>{s.username}</td>
                      <td className="py-[11px] pr-3">
                        {s.group ? (
                          <span className="inline-block px-[9px] py-[3px] rounded-[20px] text-[11.5px] font-extrabold bg-[#F0F9FF] text-[#0369A1]">
                            {formatGroupName(t, s.group)}
                          </span>
                        ) : (
                          <span className="text-[12.5px] font-bold text-text-softer">{t('school.studentNoGroup')}</span>
                        )}
                      </td>
                      <td className={s.xp === 0 ? TD_MUTED : TD}>{s.xp}</td>
                      <td className={s.wordsKnownCount === 0 ? TD_MUTED : TD}>{s.wordsKnownCount}</td>
                      <td className={lastActive ? TD : TD_MUTED}>{lastActive ?? t('school.lastActiveNever')}</td>
                      <td className="py-[11px] pr-3 text-right whitespace-nowrap">
                        <button type="button" className={ROW_LINK} onClick={() => setEditing(s)}>
                          {t('common.edit')}
                        </button>
                        <button type="button" className={`ml-3 ${ROW_LINK}`} onClick={() => setMoving(s)}>
                          {t('school.moveAction')}
                        </button>
                        <button type="button" className={`ml-3 ${ROW_DANGER}`} onClick={() => setDeleting(s)}>
                          {t('common.delete')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableScroll>

            <div className="flex items-center justify-between gap-3 flex-wrap mt-4">
              <div className="text-[12.5px] font-bold text-text-softer">
                {t('school.paginationRange', { from, to, total: page.total })}
              </div>
              <div className="flex gap-[6px]">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
                  className="py-[7px] px-[13px] rounded-[11px] border-2 border-border bg-white text-text font-display font-extrabold text-[12.5px] cursor-pointer disabled:text-[#CBD5E1] disabled:border-border-2 disabled:cursor-not-allowed"
                >
                  {t('school.prevPage')}
                </button>
                <button
                  type="button"
                  disabled={to >= page.total}
                  onClick={() => setOffset((o) => o + PAGE_SIZE)}
                  className="py-[7px] px-[13px] rounded-[11px] border-2 border-border bg-white text-text font-display font-extrabold text-[12.5px] cursor-pointer disabled:text-[#CBD5E1] disabled:border-border-2 disabled:cursor-not-allowed"
                >
                  {t('school.nextPage')}
                </button>
              </div>
            </div>
          </>
        )}
      </Card>

      {credentialsView && (
        <CredentialsDialog
          credentials={credentialsView.credentials}
          groupName={credentialsView.groupName}
          onClose={() => setCredentialsView(null)}
        />
      )}

      {addingOne && (
        <AddOneDialog
          groups={sortedGroups}
          onClose={() => setAddingOne(false)}
          onCreated={(credential, groupName) => {
            setAddingOne(false);
            setCredentialsView({ credentials: [credential], groupName });
            reload();
          }}
        />
      )}

      {editing && (
        <EditStudentDialog
          student={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}

      {moving && (
        <MoveStudentDialog
          student={moving}
          groups={sortedGroups}
          onClose={() => setMoving(null)}
          onSaved={() => {
            setMoving(null);
            reload();
          }}
        />
      )}

      {deleting && (
        <DeleteStudentDialog
          student={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            reload();
          }}
        />
      )}
    </>
  );
}

/** Paste one name per line. This is the workflow the panel exists for — a
 * school enrols ~30 at once, and thirty single-form submissions is a task
 * nobody finishes (spec §3.4). */
function BulkAddCard({
  groups,
  onCreated,
}: {
  groups: SchoolGroup[];
  onCreated: (credentials: GeneratedCredential[], groupName: string) => void;
}) {
  const { t } = useTranslation();
  const [raw, setRaw] = useState('');
  const [groupId, setGroupId] = useState<number>(groups[0].id);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const names = parseBulkNames(raw);
  const tooMany = names.length > BULK_STUDENT_LIMIT;
  const canSubmit = names.length > 0 && !tooMany && !submitting;
  const group = groups.find((g) => g.id === groupId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || !group) return;
    setSubmitting(true);
    try {
      const { created } = await createSchoolStudentsBulk({ groupId, fullNames: names });
      setRaw('');
      setError(null);
      onCreated(created, formatGroupName(t, group));
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <Eyebrow>{t('school.bulkTitle')}</Eyebrow>
      <form onSubmit={submit} className="flex flex-col lg:flex-row gap-5 items-start">
        <div className="flex-1 w-full">
          <FieldLabel>{t('school.bulkNamesLabel')}</FieldLabel>
          <textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            rows={6}
            className={`${inputClass(tooMany, 'compact')} leading-[1.75] resize-y`}
            placeholder={t('school.bulkNamesPlaceholder')}
          />
        </div>
        <div className="w-full lg:w-[250px]">
          <FieldLabel>{t('school.bulkGroupLabel')}</FieldLabel>
          <select
            value={groupId}
            onChange={(e) => setGroupId(Number(e.target.value))}
            className={`${selectClass(false, 'compact')} mb-[14px]`}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {formatGroupName(t, g)}
              </option>
            ))}
          </select>

          <div className="bg-primary-light border border-[#BBF7D0] rounded-[14px] px-[13px] py-3 mb-[14px]">
            <div className="text-[11px] font-extrabold text-primary-darker tracking-[.04em] mb-[5px]">{t('school.bulkAutoTitle')}</div>
            <div className="text-[12.5px] font-bold text-[#166534] leading-[1.5]">{t('school.bulkAutoBody')}</div>
          </div>

          <button type="submit" disabled={!canSubmit} className={`${PRIMARY_BTN} w-full text-center`}>
            {submitting
              ? t('common.submitting')
              : names.length === 0
                ? t('school.bulkSubmitEmpty')
                : t('school.bulkSubmit', { count: names.length })}
          </button>
        </div>
      </form>
      {tooMany && <FormError message={t('school.bulkTooMany', { max: BULK_STUDENT_LIMIT, count: names.length })} />}
      {error !== null && <FormError message={describeError(t, error)} />}
    </Card>
  );
}

function AddOneDialog({
  groups,
  onClose,
  onCreated,
}: {
  groups: SchoolGroup[];
  onClose: () => void;
  onCreated: (credential: GeneratedCredential, groupName: string) => void;
}) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState('');
  const [groupId, setGroupId] = useState<number>(groups[0].id);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const group = groups.find((g) => g.id === groupId);
  const canSubmit = fullName.trim().length > 0 && !submitting && group !== undefined;

  async function submit() {
    if (!canSubmit || !group) return;
    setSubmitting(true);
    try {
      const created = await createSchoolStudent({ fullName: fullName.trim(), groupId });
      onCreated(created, formatGroupName(t, group));
    } catch (err) {
      setError(err);
      setSubmitting(false);
    }
  }

  return (
    <ModalCard
      title={t('school.addOneTitle')}
      onClose={onClose}
      footer={
        <button type="button" onClick={submit} disabled={!canSubmit} className={PRIMARY_BTN}>
          {submitting ? t('common.submitting') : t('school.addOneSubmit')}
        </button>
      }
    >
      <div className="mb-3">
        <FieldLabel>{t('school.fieldFullName')}</FieldLabel>
        <input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className={inputClass(false, 'compact')}
          placeholder={t('school.fullNamePlaceholder')}
        />
      </div>
      <div>
        <FieldLabel>{t('school.bulkGroupLabel')}</FieldLabel>
        <select value={groupId} onChange={(e) => setGroupId(Number(e.target.value))} className={selectClass(false, 'compact')}>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {formatGroupName(t, g)}
            </option>
          ))}
        </select>
      </div>
      <div className="text-[12.5px] font-bold text-text-softer mt-3 leading-[1.5]">{t('school.bulkAutoBody')}</div>
      {error !== null && <FormError message={describeError(t, error)} />}
    </ModalCard>
  );
}

function EditStudentDialog({ student, onClose, onSaved }: { student: SchoolStudent; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState(student.fullName);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const passwordInvalid = password.length > 0 && password.length < ADMIN_CREATED_PASSWORD_MIN;
  const canSave = fullName.trim().length > 0 && !passwordInvalid && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      await updateSchoolStudent(student.id, {
        fullName: fullName.trim(),
        ...(password.length > 0 ? { password } : {}),
      });
      onSaved();
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  }

  return (
    <ModalCard
      title={t('school.studentEditTitle')}
      subtitle={student.username}
      onClose={onClose}
      footer={
        <button type="button" onClick={save} disabled={!canSave} className={PRIMARY_BTN}>
          {saving ? t('common.submitting') : t('common.save')}
        </button>
      }
    >
      <div className="mb-3">
        <FieldLabel>{t('school.fieldFullName')}</FieldLabel>
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass(false, 'compact')} />
      </div>
      <div>
        <FieldLabel>{t('school.fieldNewPasswordOptional', { min: ADMIN_CREATED_PASSWORD_MIN })}</FieldLabel>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          className={inputClass(passwordInvalid, 'compact')}
          placeholder="••••••••"
        />
        <div className="text-[12px] font-bold text-text-softer mt-2 leading-[1.5]">{t('school.passwordResetHint')}</div>
      </div>
      {error !== null && <FormError message={describeError(t, error)} />}
    </ModalCard>
  );
}

function MoveStudentDialog({
  student,
  groups,
  onClose,
  onSaved,
}: {
  student: SchoolStudent;
  groups: SchoolGroup[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [groupId, setGroupId] = useState<number>(student.group?.id ?? groups[0].id);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const target = groups.find((g) => g.id === groupId);
  const changesGrade = target !== undefined && target.grade !== student.grade;

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await updateSchoolStudent(student.id, { groupId });
      onSaved();
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  }

  return (
    <ModalCard
      title={t('school.moveTitle')}
      subtitle={student.fullName}
      onClose={onClose}
      footer={
        <button type="button" onClick={save} disabled={saving || groupId === student.group?.id} className={PRIMARY_BTN}>
          {saving ? t('common.submitting') : t('school.moveBtn')}
        </button>
      }
    >
      <FieldLabel>{t('school.bulkGroupLabel')}</FieldLabel>
      <select value={groupId} onChange={(e) => setGroupId(Number(e.target.value))} className={selectClass(false, 'compact')}>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {formatGroupName(t, g)}
          </option>
        ))}
      </select>
      {/* The student's own grade follows the group they sit in — worth saying
          out loud, because it changes what the platform-wide statistics count
          them as, not just which roster they appear on. */}
      {changesGrade && target && (
        <div className="mt-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-[14px] px-[13px] py-3 text-[12.5px] font-bold text-[#92400E] leading-[1.55]">
          {t('school.moveGradeChanges', { from: student.grade, to: target.grade })}
        </div>
      )}
      {error !== null && <FormError message={describeError(t, error)} />}
    </ModalCard>
  );
}

function DeleteStudentDialog({
  student,
  onClose,
  onDeleted,
}: {
  student: SchoolStudent;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function remove() {
    setBusy(true);
    try {
      await deleteSchoolStudent(student.id);
      onDeleted();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      title={t('school.studentDeleteTitle')}
      subject={`${student.fullName} · ${student.username}`}
      body={t('school.studentDeleteBody')}
      confirmLabel={t('school.studentDeleteConfirm')}
      busy={busy}
      error={error !== null ? describeError(t, error) : null}
      onConfirm={remove}
      onCancel={onClose}
    />
  );
}
