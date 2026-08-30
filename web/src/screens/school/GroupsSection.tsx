import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ContentLoader } from '../../components/ContentLoader';
import { LoadError } from '../../components/LoadError';
import { ModalCard } from '../../components/ModalCard';
import { RosterTable } from '../../components/RosterTable';
import { describeError, errorCode } from '../../lib/errorMessage';
import { selectClass } from '../../lib/formStyles';
import {
  compareGroups,
  formatGroupName,
  GRADES,
  GROUP_NUMBERS,
  LETTERS,
  type Grade,
  type GroupNumber,
  type Letter,
} from '../../lib/groups';
import {
  createSchoolGroup,
  deleteSchoolGroup,
  getSchoolGroupRoster,
  getSchoolGroups,
  getSchoolTeachers,
  reassignSchoolGroup,
} from '../../lib/schoolApi';
import type { ClassRosterEntry, SchoolGroup, SchoolTeacher } from '../../types/api';
import {
  Card,
  ChipGroup,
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
  TD_MUTED,
  TH,
} from './shared';

interface Loaded {
  groups: SchoolGroup[];
  teachers: SchoolTeacher[];
}

export function GroupsSection() {
  const { t } = useTranslation();
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [grade, setGrade] = useState<Grade>(GRADES[0]);
  const [letter, setLetter] = useState<Letter>(LETTERS[0]);
  const [groupNumber, setGroupNumber] = useState<GroupNumber>(GROUP_NUMBERS[0]);
  const [teacherId, setTeacherId] = useState<number | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<unknown>(null);

  const [reassigning, setReassigning] = useState<SchoolGroup | null>(null);
  const [deleting, setDeleting] = useState<SchoolGroup | null>(null);
  const [openRosterId, setOpenRosterId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getSchoolGroups(), getSchoolTeachers()])
      .then(([groups, teachers]) => {
        if (cancelled) return;
        setData({ groups, teachers });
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

  if (data === null && loadError !== null) {
    return <LoadError message={describeError(t, loadError)} onRetry={() => setReloadKey((k) => k + 1)} />;
  }
  if (data === null) return <ContentLoader />;

  const groups = [...data.groups].sort(compareGroups);
  const preview = formatGroupName(t, { grade, letter, groupNumber });
  // The duplicate is predictable from what is already on screen, so the
  // preview goes red *before* the submit rather than only after the server's
  // 409 GROUP_EXISTS — which is still handled below, since another admin
  // session could have taken the slot in the meantime.
  const duplicate = groups.some((g) => g.grade === grade && g.letter === letter && g.groupNumber === groupNumber);
  const noTeachers = data.teachers.length === 0;
  const canSubmit = teacherId !== '' && !duplicate && !submitting;
  const anyNonEmpty = groups.some((g) => g.studentCount > 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (teacherId === '' || duplicate || submitting) return;
    setSubmitting(true);
    try {
      await createSchoolGroup({ grade, letter, groupNumber, teacherId });
      setFormError(null);
      reload();
    } catch (err) {
      setFormError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {noTeachers && <InfoBanner tone="warn">{t('school.groupNeedsTeacher')}</InfoBanner>}

      <Card>
        <Eyebrow>{t('school.newGroupTitle')}</Eyebrow>
        <form onSubmit={submit}>
          <div className="flex flex-wrap gap-x-7 gap-y-4 items-start">
            <ChipGroup label={t('school.stepGrade')} options={GRADES} value={grade} onChange={setGrade} />
            {/* A select, not chips: the letter set is the whole alphabet, and
                26 chips would dwarf every other control in this row. */}
            <div className="w-[132px]">
              <FieldLabel>{t('school.stepLetter')}</FieldLabel>
              <select
                value={letter}
                onChange={(e) => setLetter(e.target.value as Letter)}
                className={selectClass(false, 'compact')}
              >
                {LETTERS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <ChipGroup
              label={t('school.stepGroupNumber')}
              options={GROUP_NUMBERS}
              value={groupNumber}
              onChange={setGroupNumber}
              renderOption={(n) => t('school.groupNumberChip', { number: n })}
              minChipWidth={78}
            />
            <div className="min-w-[220px] flex-1">
              <FieldLabel>{t('school.stepTeacher')}</FieldLabel>
              <select
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value ? Number(e.target.value) : '')}
                disabled={noTeachers}
                className={selectClass(false, 'compact')}
              >
                <option value="">{t('school.teacherPlaceholder')}</option>
                {data.teachers.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 flex-wrap mt-[18px] pt-4 border-t border-border-3">
            <div className="flex items-baseline gap-[10px] flex-wrap">
              <span className="text-[12px] font-extrabold text-text-softer tracking-[.04em]">{t('school.groupPreviewLabel')}</span>
              <span
                className="font-display font-extrabold text-[19px]"
                style={{ color: duplicate ? '#DC2626' : '#0369A1' }}
                aria-live="polite"
              >
                {preview}
              </span>
            </div>
            <button type="submit" disabled={!canSubmit} className={PRIMARY_BTN}>
              {submitting ? t('common.submitting') : t('school.createGroupBtn')}
            </button>
          </div>
        </form>
        {duplicate && <FormError message={t('school.groupExistsInline', { group: preview })} />}
        {formError !== null && (
          <FormError
            message={
              errorCode(formError) === 'GROUP_EXISTS'
                ? t('school.groupExistsInline', { group: preview })
                : describeError(t, formError)
            }
          />
        )}
      </Card>

      <Card>
        <Eyebrow>{t('school.groupsListTitle', { count: groups.length })}</Eyebrow>
        {groups.length === 0 ? (
          <EmptyState emoji="🏷️" title={t('school.groupsEmptyTitle')} hint={t('school.groupsEmptyHint')} />
        ) : (
          <>
            <TableScroll minWidth={620}>
              <thead>
                <tr className="border-b border-border-3">
                  <th className={TH}>{t('school.colGroup')}</th>
                  <th className={TH}>{t('school.colTeacher')}</th>
                  <th className={TH}>{t('school.colStudents')}</th>
                  <th className={TH} style={{ width: 200 }} />
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const empty = g.studentCount === 0;
                  const open = openRosterId === g.id;
                  return (
                    <tr key={g.id} className="border-b border-border-3 last:border-b-0">
                      <td className={TD_KEY}>
                        <button
                          type="button"
                          onClick={() => setOpenRosterId(open ? null : g.id)}
                          disabled={empty}
                          aria-expanded={open}
                          className="bg-transparent border-none p-0 font-bold text-[13.5px] text-text cursor-pointer disabled:cursor-default disabled:text-text"
                        >
                          {formatGroupName(t, g)}
                          {!empty && <span className="text-text-softer ml-1">{open ? '▾' : '▸'}</span>}
                        </button>
                      </td>
                      <td className={TD}>{g.teacher.fullName}</td>
                      <td className={empty ? TD_MUTED : TD}>{g.studentCount}</td>
                      <td className="py-[11px] pr-3 text-right whitespace-nowrap">
                        <button type="button" className={ROW_LINK} onClick={() => setReassigning(g)}>
                          {t('school.reassignAction')}
                        </button>
                        <button
                          type="button"
                          className={`ml-3 ${empty ? ROW_DANGER : ROW_DISABLED}`}
                          onClick={() => setDeleting(g)}
                        >
                          {t('common.delete')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableScroll>
            {anyNonEmpty && <TableNote>{t('school.groupDeleteBlockedNote')}</TableNote>}
          </>
        )}
      </Card>

      {openRosterId !== null && <GroupRoster groupId={openRosterId} />}

      {reassigning && (
        <ReassignDialog
          group={reassigning}
          teachers={data.teachers}
          onClose={() => setReassigning(null)}
          onSaved={() => {
            setReassigning(null);
            reload();
          }}
        />
      )}

      {deleting && (
        <DeleteGroupDialog
          group={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            if (openRosterId === deleting.id) setOpenRosterId(null);
            reload();
          }}
        />
      )}
    </>
  );
}

/** Drill-down for one group, reusing the same roster table the teacher's own
 * dashboard renders (`GET /groups/:id/roster` keeps its shape per spec §3.3). */
function GroupRoster({ groupId }: { groupId: number }) {
  const { t } = useTranslation();
  const [roster, setRoster] = useState<ClassRosterEntry[] | null>(null);
  const [loadedFor, setLoadedFor] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  // Derived, not stored: "still loading" is exactly "what we hold is not this
  // group's roster yet", which also rules out showing the previous group's
  // students under the new group's name.
  const loading = loadedFor !== groupId && loadError === null;

  useEffect(() => {
    let cancelled = false;
    getSchoolGroupRoster(groupId)
      .then((res) => {
        if (cancelled) return;
        setRoster(res.roster);
        setLoadedFor(groupId);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  if (loadError !== null) {
    return (
      <Card>
        <FormError message={describeError(t, loadError)} />
      </Card>
    );
  }

  return <RosterTable roster={loading ? null : roster} loading={loading} />;
}

function ReassignDialog({
  group,
  teachers,
  onClose,
  onSaved,
}: {
  group: SchoolGroup;
  teachers: SchoolTeacher[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [teacherId, setTeacherId] = useState<number>(group.teacher.id);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await reassignSchoolGroup(group.id, teacherId);
      onSaved();
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  }

  return (
    <ModalCard
      title={t('school.reassignTitle')}
      subtitle={formatGroupName(t, group)}
      onClose={onClose}
      footer={
        <button type="button" onClick={save} disabled={saving || teacherId === group.teacher.id} className={PRIMARY_BTN}>
          {saving ? t('common.submitting') : t('school.reassignBtn')}
        </button>
      }
    >
      <p className="text-[13.5px] font-bold text-text-soft leading-[1.6] mb-4">{t('school.reassignBody')}</p>
      <FieldLabel>{t('school.stepTeacher')}</FieldLabel>
      <select value={teacherId} onChange={(e) => setTeacherId(Number(e.target.value))} className={selectClass(false, 'compact')}>
        {teachers.map((tc) => (
          <option key={tc.id} value={tc.id}>
            {tc.fullName}
          </option>
        ))}
      </select>
      <div className="text-[12px] font-bold text-text-softer mt-3 leading-[1.5]">{t('school.groupIdentityImmutable')}</div>
      {error !== null && <FormError message={describeError(t, error)} />}
    </ModalCard>
  );
}

function DeleteGroupDialog({ group, onClose, onDeleted }: { group: SchoolGroup; onClose: () => void; onDeleted: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const blockedReason = group.studentCount > 0 ? t('school.groupDeleteBlocked', { count: group.studentCount }) : null;

  async function remove() {
    setBusy(true);
    try {
      await deleteSchoolGroup(group.id);
      onDeleted();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      title={t('school.groupDeleteTitle')}
      subject={formatGroupName(t, group)}
      body={t('school.groupDeleteBody')}
      confirmLabel={t('school.groupDeleteConfirm')}
      blockedReason={blockedReason}
      busy={busy}
      error={error !== null ? describeError(t, error) : null}
      onConfirm={remove}
      onCancel={onClose}
    />
  );
}
