import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ContentLoader } from '../../components/ContentLoader';
import { LoadError } from '../../components/LoadError';
import { ModalCard } from '../../components/ModalCard';
import { describeError } from '../../lib/errorMessage';
import { inputClass } from '../../lib/formStyles';
import { ADMIN_CREATED_PASSWORD_MIN, compareGroups, formatGroupName } from '../../lib/groups';
import { createSchoolTeacher, deleteSchoolTeacher, getSchoolGroups, getSchoolTeachers, updateSchoolTeacher } from '../../lib/schoolApi';
import type { SchoolGroup, SchoolTeacher } from '../../types/api';
import {
  Card,
  EmptyState,
  Eyebrow,
  FieldLabel,
  FormError,
  InfoBanner,
  PRIMARY_BTN,
  ROW_DANGER,
  ROW_DISABLED,
  ROW_LINK,
  TableNote,
  TableScroll,
  TD,
  TD_KEY,
  TH,
} from './shared';

interface Loaded {
  teachers: SchoolTeacher[];
  groups: SchoolGroup[];
}

export function TeachersSection() {
  const { t } = useTranslation();
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<unknown>(null);

  const [editing, setEditing] = useState<SchoolTeacher | null>(null);
  const [deleting, setDeleting] = useState<SchoolTeacher | null>(null);

  // `getSchoolTeachers`/`getSchoolGroups` are module-level imports, so the
  // only real dependency is the reload counter. Nothing is written from the
  // effect body — the promise callbacks do it, guarded by `cancelled`, and
  // the raw error is kept unformatted so `t` (whose identity changes on every
  // language switch) never has to be a dependency.
  useEffect(() => {
    let cancelled = false;
    Promise.all([getSchoolTeachers(), getSchoolGroups()])
      .then(([teachers, groups]) => {
        if (cancelled) return;
        setData({ teachers, groups });
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  const canSubmit =
    fullName.trim().length > 0 && username.trim().length > 0 && password.length >= ADMIN_CREATED_PASSWORD_MIN && !submitting;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await createSchoolTeacher({ fullName: fullName.trim(), username: username.trim(), password });
      setFullName('');
      setUsername('');
      setPassword('');
      setFormError(null);
      reload();
    } catch (err) {
      setFormError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (data === null && loadError !== null) {
    return <LoadError message={describeError(t, loadError)} onRetry={() => setReloadKey((k) => k + 1)} />;
  }
  if (data === null) return <ContentLoader />;

  const groupsByTeacher = new Map<number, SchoolGroup[]>();
  for (const g of data.groups) {
    const list = groupsByTeacher.get(g.teacher.id);
    if (list) list.push(g);
    else groupsByTeacher.set(g.teacher.id, [g]);
  }
  const anyTeacherBlocked = data.teachers.some((tc) => (groupsByTeacher.get(tc.id)?.length ?? 0) > 0);

  return (
    <>
      <InfoBanner>{t('school.teachersIntro')}</InfoBanner>

      <Card>
        <Eyebrow>{t('school.addTeacherTitle')}</Eyebrow>
        <form onSubmit={submit} className="flex flex-col lg:flex-row gap-3 lg:items-end">
          <div className="flex-1">
            <FieldLabel>{t('school.fieldFullName')}</FieldLabel>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={inputClass(false, 'compact')}
              placeholder={t('school.fullNamePlaceholder')}
            />
          </div>
          <div className="flex-1">
            <FieldLabel>{t('school.fieldUsername')}</FieldLabel>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="off"
              className={inputClass(false, 'compact')}
              placeholder={t('school.teacherUsernamePlaceholder')}
            />
          </div>
          <div className="flex-1">
            <FieldLabel>{t('school.fieldPasswordMin', { min: ADMIN_CREATED_PASSWORD_MIN })}</FieldLabel>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              className={inputClass(false, 'compact')}
              placeholder="••••••••"
            />
          </div>
          <button type="submit" disabled={!canSubmit} className={PRIMARY_BTN}>
            {submitting ? t('common.submitting') : t('school.addTeacherBtn')}
          </button>
        </form>
        {formError !== null && <FormError message={describeError(t, formError)} />}
      </Card>

      <Card>
        <Eyebrow>{t('school.teachersListTitle', { count: data.teachers.length })}</Eyebrow>
        {data.teachers.length === 0 ? (
          <EmptyState emoji="🧑‍🏫" title={t('school.teachersEmptyTitle')} hint={t('school.teachersEmptyHint')} />
        ) : (
          <>
            <TableScroll minWidth={720}>
              <thead>
                <tr className="border-b border-border-3">
                  <th className={TH}>{t('school.colName')}</th>
                  <th className={TH}>{t('school.colUsername')}</th>
                  <th className={TH}>{t('school.colOwnGroups')}</th>
                  <th className={TH}>{t('school.colStudents')}</th>
                  <th className={TH} style={{ width: 178 }} />
                </tr>
              </thead>
              <tbody>
                {data.teachers.map((teacher) => {
                  const owned = (groupsByTeacher.get(teacher.id) ?? []).sort(compareGroups);
                  const students = owned.reduce((sum, g) => sum + g.studentCount, 0);
                  return (
                    <tr key={teacher.id} className="border-b border-border-3 last:border-b-0">
                      <td className={TD_KEY}>{teacher.fullName}</td>
                      <td className={TD}>{teacher.username}</td>
                      <td className="py-[11px] pr-3">
                        {owned.length === 0 ? (
                          <span className="text-[12.5px] font-bold text-text-softer">{t('school.teacherNoGroups')}</span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            {owned.map((g) => (
                              <span
                                key={g.id}
                                className="inline-block px-[9px] py-[3px] rounded-[20px] text-[11.5px] font-extrabold bg-[#F0F9FF] text-[#0369A1]"
                              >
                                {formatGroupName(t, g)}
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className={TD}>{students}</td>
                      <td className="py-[11px] pr-3 text-right whitespace-nowrap">
                        <button type="button" className={ROW_LINK} onClick={() => setEditing(teacher)}>
                          {t('common.edit')}
                        </button>
                        <button
                          type="button"
                          className={`ml-3 ${owned.length > 0 ? ROW_DISABLED : ROW_DANGER}`}
                          onClick={() => setDeleting(teacher)}
                        >
                          {t('common.delete')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableScroll>
            {anyTeacherBlocked && <TableNote>{t('school.teacherDeleteBlockedNote')}</TableNote>}
          </>
        )}
      </Card>

      {editing && (
        <EditTeacherDialog
          teacher={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}

      {deleting && (
        <DeleteTeacherDialog
          teacher={deleting}
          ownedGroups={(groupsByTeacher.get(deleting.id) ?? []).sort(compareGroups)}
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

function EditTeacherDialog({ teacher, onClose, onSaved }: { teacher: SchoolTeacher; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState(teacher.fullName);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const passwordInvalid = password.length > 0 && password.length < ADMIN_CREATED_PASSWORD_MIN;
  const canSave = fullName.trim().length > 0 && !passwordInvalid && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      await updateSchoolTeacher(teacher.id, {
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
      title={t('school.editTeacherTitle')}
      subtitle={teacher.username}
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

function DeleteTeacherDialog({
  teacher,
  ownedGroups,
  onClose,
  onDeleted,
}: {
  teacher: SchoolTeacher;
  ownedGroups: SchoolGroup[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // The client knows the block before asking, but the server is still the
  // authority: a group could have been reassigned to this teacher in another
  // tab between the load and the click, so a 409 coming back is rendered in
  // the same place as the predicted block rather than swallowed.
  const blockedReason =
    ownedGroups.length > 0
      ? t('school.teacherDeleteBlocked', {
          count: ownedGroups.length,
          groups: ownedGroups.map((g) => formatGroupName(t, g)).join(', '),
        })
      : null;

  async function remove() {
    setBusy(true);
    try {
      await deleteSchoolTeacher(teacher.id);
      onDeleted();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      title={t('school.teacherDeleteTitle')}
      subject={`${teacher.fullName} · ${teacher.username}`}
      body={t('school.teacherDeleteBody')}
      confirmLabel={t('school.teacherDeleteConfirm')}
      blockedReason={blockedReason}
      busy={busy}
      error={error !== null ? describeError(t, error) : null}
      onConfirm={remove}
      onCancel={onClose}
    />
  );
}
