import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContentLoader } from '../components/ContentLoader';
import { LoadError } from '../components/LoadError';
import { RosterTable } from '../components/RosterTable';
import { SIGNUP_GRADES, type SignupGrade } from '../store/useAppStore';
import { ApiError } from '../lib/api';
import { getErrorMessage } from '../lib/errorMessage';
import { inputClass as sharedInputClass, selectClass as sharedSelectClass } from '../lib/formStyles';
import {
  createSchoolGroup,
  getSchoolClassRoster,
  getSchoolClasses,
  getSchoolOverview,
  getSchoolTeachers,
  registerSchoolStudent,
  registerSchoolTeacher,
} from '../lib/schoolApi';
import type { ClassRosterEntry, SchoolClassSummary, SchoolOverview, SchoolTeacherSummary } from '../types/api';

const SPARK_W = 560;
const SPARK_H = 56;
const SPARK_PAD = 4;
type Tab = 'overview' | 'teachers' | 'groups';
// Matches server/src/routes/school.ts's ADMIN_CREATED_PASSWORD_MIN — these
// are long-lived accounts a school hands out, not a self-signup.
const ADMIN_CREATED_PASSWORD_MIN = 8;

const inputClass = (hasError = false) => sharedInputClass(hasError, 'compact');
const selectClass = (hasError = false) => sharedSelectClass(hasError, 'compact');

/** A compact, non-interactive trend line — B3 asks for a "30-day activity
 * sparkline", not the full hoverable chart AdminMetrics.tsx has, so this
 * stays a tiny self-contained renderer rather than reusing that component. */
function Sparkline({ points }: { points: SchoolOverview['sparkline'] }) {
  const max = Math.max(1, ...points.map((p) => p.activeCount));
  const stepX = points.length > 1 ? (SPARK_W - SPARK_PAD * 2) / (points.length - 1) : 0;
  const y = (v: number) => SPARK_H - SPARK_PAD - (v / max) * (SPARK_H - SPARK_PAD * 2);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${SPARK_PAD + i * stepX} ${y(p.activeCount)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} className="w-full h-auto" preserveAspectRatio="none">
      <path d={path} fill="none" stroke="#0EA5E9" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Best-effort guess at a group's grade from its name ("5-A" -> "5"). Class
 * has no explicit grade column (docs/new-topic-spec.md's design: the grade
 * stays implicit in the name, same as it always has) — this is purely a
 * soft warning so an administrator notices before registering a 6th-grader
 * into a group named "5-A", not a hard rule the server enforces. */
function inferGradeFromGroupName(name: string): SignupGrade | null {
  const match = name.trim().match(/^([56])/);
  return match ? (match[1] as SignupGrade) : null;
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white border border-border-2 rounded-[22px] p-[18px] mb-5" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
      {children}
    </div>
  );
}

export function SchoolScreen() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<SchoolOverview | null>(null);
  const [classes, setClasses] = useState<SchoolClassSummary[] | null>(null);
  const [teachers, setTeachers] = useState<SchoolTeacherSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [roster, setRoster] = useState<ClassRosterEntry[] | null>(null);
  const [loadedFor, setLoadedFor] = useState<number | null>(null);
  const rosterLoading = selectedId != null && loadedFor !== selectedId;
  const [error, setError] = useState('');

  const loadAll = () => {
    Promise.all([getSchoolOverview(), getSchoolClasses(), getSchoolTeachers()])
      .then(([o, c, tc]) => {
        setOverview(o);
        setClasses(c.classes);
        setTeachers(tc.teachers);
      })
      .catch((err) => setError(err instanceof ApiError ? getErrorMessage(t, err) : String(err)));
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Same shape as TeacherScreen's roster effect: `loadedFor` makes "still
  // loading" derived instead of stored, and the cancelled flag stops a slow
  // response for a class the admin has already clicked away from from
  // overwriting a newer one. `t` is left out of the deps on purpose — it is
  // only read in the catch, and its identity changes on every language
  // switch, which would refetch the roster for no reason.
  useEffect(() => {
    if (selectedId == null) return;
    let cancelled = false;
    getSchoolClassRoster(selectedId)
      .then((r) => {
        if (cancelled) return;
        setRoster(r.roster);
        setLoadedFor(selectedId);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? getErrorMessage(t, err) : String(err));
        setLoadedFor(selectedId);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // Order matters: a failed initial load leaves these null forever, so
  // checking only for null below would spin the loader for good with the
  // error message stranded in a banner further down the tree that never
  // renders.
  if ((overview === null || classes === null || teachers === null) && error) {
    return (
      <LoadError
        message={error}
        onRetry={() => {
          setError('');
          loadAll();
        }}
      />
    );
  }

  if (overview === null || classes === null || teachers === null) {
    return <ContentLoader />;
  }

  const tabs: { key: Tab; labelKey: string }[] = [
    { key: 'overview', labelKey: 'school.tabOverview' },
    { key: 'teachers', labelKey: 'school.tabTeachers' },
    { key: 'groups', labelKey: 'school.tabGroups' },
  ];

  return (
    <div className="animate-pop max-w-[900px] mx-auto">
      <h2 className="font-display font-extrabold text-[25px] mb-[18px] text-text">{t('school.title')}</h2>

      {error && (
        <div className="bg-danger-light text-danger-dark border border-[#FECACA] rounded-[14px] p-3 mb-4 text-[13.5px] font-bold">{error}</div>
      )}

      <div className="flex gap-2 mb-5">
        {tabs.map((tb) => (
          <button
            key={tb.key}
            type="button"
            onClick={() => setTab(tb.key)}
            className={`py-[9px] px-[16px] rounded-[13px] font-display font-extrabold text-[13.5px] cursor-pointer border-2 ${
              tab === tb.key ? 'border-[#0EA5E9] bg-[#F0F9FF] text-[#0369A1]' : 'border-border-2 bg-white text-text-softer'
            }`}
          >
            {t(tb.labelKey)}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
            {[
              { label: t('school.statStudents'), value: overview.totals.studentsRegistered },
              { label: t('school.statActiveWeek'), value: overview.totals.activeThisWeek },
              { label: t('school.statWordsLearned'), value: overview.totals.wordsLearnedSchoolWide },
              { label: t('school.statAvgStreak'), value: overview.totals.averageStreak },
            ].map((s) => (
              <div key={s.label} className="bg-white border border-border-2 rounded-[18px] p-4" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
                <div className="text-[11px] font-extrabold text-text-softer tracking-[.04em] mb-1">{s.label}</div>
                <div className="font-display font-extrabold text-[24px] text-text">{s.value}</div>
              </div>
            ))}
          </div>

          <Card>
            <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('school.sparklineTitle')}</div>
            <Sparkline points={overview.sparkline} />
          </Card>
        </>
      )}

      {tab === 'teachers' && (
        <TeachersTab teachers={teachers} onRegistered={loadAll} onError={setError} />
      )}

      {tab === 'groups' && (
        <GroupsTab
          classes={classes}
          teachers={teachers}
          selectedId={selectedId}
          roster={roster}
          rosterLoading={rosterLoading}
          onSelect={setSelectedId}
          onChanged={loadAll}
          onError={setError}
        />
      )}
    </div>
  );
}

function TeachersTab({
  teachers,
  onRegistered,
  onError,
}: {
  teachers: SchoolTeacherSummary[];
  onRegistered: () => void;
  onError: (msg: string) => void;
}) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      await registerSchoolTeacher({ fullName: fullName.trim(), username: username.trim(), password });
      setFullName('');
      setUsername('');
      setPassword('');
      onRegistered();
    } catch (err) {
      const msg = err instanceof ApiError ? getErrorMessage(t, err) : String(err);
      setFormError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card>
        <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('school.addTeacherTitle')}</div>
        <form onSubmit={submit} className="flex flex-col sm:flex-row gap-3 items-end">
          <div className="flex-1 w-full">
            <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('signup.fullName')}</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass()} placeholder={t('signup.fullNamePlaceholder') ?? undefined} />
          </div>
          <div className="flex-1 w-full">
            <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('signup.username')}</label>
            <input value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass()} placeholder={t('signup.usernamePlaceholder') ?? undefined} />
          </div>
          <div className="flex-1 w-full">
            <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('signup.password')}</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass()} placeholder="••••••••" />
          </div>
          <button
            type="submit"
            disabled={submitting || !fullName.trim() || !username.trim() || password.length < ADMIN_CREATED_PASSWORD_MIN}
            className="py-[11px] px-[18px] rounded-[13px] font-display font-extrabold text-[14px] text-white bg-[#0EA5E9] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {submitting ? t('common.submitting') : t('school.addTeacherBtn')}
          </button>
        </form>
        {formError && <div className="text-[12.5px] font-bold text-danger-dark mt-3">{formError}</div>}
      </Card>

      <Card>
        <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('school.tabTeachers')}</div>
        {teachers.length === 0 ? (
          <div className="text-[13.5px] font-bold text-text-softer">{t('school.teachersEmpty')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px] min-w-[520px]">
              <thead>
                <tr className="text-left text-[11px] font-extrabold text-text-softer tracking-[.04em] border-b border-border-3">
                  <th className="py-2 pr-3">{t('signup.fullName')}</th>
                  <th className="py-2 pr-3">{t('signup.username')}</th>
                  <th className="py-2 pr-3">{t('school.classesTitle')}</th>
                  <th className="py-2 pr-3">{t('school.classesMembers')}</th>
                  <th className="py-2 pr-3">{t('school.classesAvgWords')}</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((tc) => (
                  <tr key={tc.id} className="border-b border-border-3 last:border-b-0">
                    <td className="py-[10px] pr-3 font-bold text-text">{tc.fullName}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{tc.username}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{tc.classCount}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{tc.studentCount}</td>
                    <td className="py-[10px] pr-3 font-bold text-text-softer">{tc.averageWordsKnown}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function GroupsTab({
  classes,
  teachers,
  selectedId,
  roster,
  rosterLoading,
  onSelect,
  onChanged,
  onError,
}: {
  classes: SchoolClassSummary[];
  teachers: SchoolTeacherSummary[];
  selectedId: number | null;
  roster: ClassRosterEntry[] | null;
  rosterLoading: boolean;
  onSelect: (id: number) => void;
  onChanged: () => void;
  onError: (msg: string) => void;
}) {
  const { t } = useTranslation();

  const [groupName, setGroupName] = useState('');
  const [groupTeacherId, setGroupTeacherId] = useState<number | ''>('');
  const [groupSubmitting, setGroupSubmitting] = useState(false);
  const [groupError, setGroupError] = useState('');

  const [studentFullName, setStudentFullName] = useState('');
  const [studentUsername, setStudentUsername] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [studentGrade, setStudentGrade] = useState<SignupGrade>(SIGNUP_GRADES[0]);
  const [studentGroupId, setStudentGroupId] = useState<number | ''>('');
  const [studentSubmitting, setStudentSubmitting] = useState(false);
  const [studentError, setStudentError] = useState('');

  const selectedGroup = studentGroupId ? classes.find((c) => c.id === studentGroupId) : undefined;
  const inferredGroupGrade = selectedGroup ? inferGradeFromGroupName(selectedGroup.name) : null;
  const gradeGroupMismatch = inferredGroupGrade != null && inferredGroupGrade !== studentGrade;

  const submitGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!groupTeacherId) return;
    setGroupError('');
    setGroupSubmitting(true);
    try {
      await createSchoolGroup({ name: groupName.trim(), teacherId: groupTeacherId });
      setGroupName('');
      setGroupTeacherId('');
      onChanged();
    } catch (err) {
      const msg = err instanceof ApiError ? getErrorMessage(t, err) : String(err);
      setGroupError(msg);
      onError(msg);
    } finally {
      setGroupSubmitting(false);
    }
  };

  const submitStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!studentGroupId) return;
    setStudentError('');
    setStudentSubmitting(true);
    try {
      await registerSchoolStudent({
        fullName: studentFullName.trim(),
        username: studentUsername.trim(),
        password: studentPassword,
        grade: studentGrade,
        groupId: studentGroupId,
      });
      setStudentFullName('');
      setStudentUsername('');
      setStudentPassword('');
      onChanged();
    } catch (err) {
      const msg = err instanceof ApiError ? getErrorMessage(t, err) : String(err);
      setStudentError(msg);
      onError(msg);
    } finally {
      setStudentSubmitting(false);
    }
  };

  return (
    <>
      <Card>
        <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('school.addGroupTitle')}</div>
        <form onSubmit={submitGroup} className="flex flex-col sm:flex-row gap-3 items-end">
          <div className="flex-1 w-full">
            <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('school.groupNameLabel')}</label>
            <input value={groupName} onChange={(e) => setGroupName(e.target.value)} className={inputClass()} placeholder={t('school.groupNamePlaceholder') ?? undefined} />
          </div>
          <div className="flex-1 w-full relative">
            <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('school.groupTeacherLabel')}</label>
            <select value={groupTeacherId} onChange={(e) => setGroupTeacherId(e.target.value ? Number(e.target.value) : '')} className={selectClass()}>
              <option value="">{t('school.groupTeacherPlaceholder')}</option>
              {teachers.map((tc) => (
                <option key={tc.id} value={tc.id}>
                  {tc.fullName}
                </option>
              ))}
            </select>
            <span className="absolute right-[13px] bottom-[13px] pointer-events-none text-text-softer text-[11px]">▼</span>
          </div>
          <button
            type="submit"
            disabled={groupSubmitting || !groupName.trim() || !groupTeacherId}
            className="py-[11px] px-[18px] rounded-[13px] font-display font-extrabold text-[14px] text-white bg-[#0EA5E9] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {groupSubmitting ? t('common.submitting') : t('school.addGroupBtn')}
          </button>
        </form>
        {teachers.length === 0 && <div className="text-[12.5px] font-bold text-text-softer mt-3">{t('school.groupNeedsTeacherHint')}</div>}
        {groupError && <div className="text-[12.5px] font-bold text-danger-dark mt-3">{groupError}</div>}
      </Card>

      <Card>
        <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('school.addStudentTitle')}</div>
        <form onSubmit={submitStudent} className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('signup.fullName')}</label>
              <input value={studentFullName} onChange={(e) => setStudentFullName(e.target.value)} className={inputClass()} placeholder={t('signup.fullNamePlaceholder') ?? undefined} />
            </div>
            <div className="flex-1">
              <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('signup.username')}</label>
              <input value={studentUsername} onChange={(e) => setStudentUsername(e.target.value)} className={inputClass()} placeholder={t('signup.usernamePlaceholder') ?? undefined} />
            </div>
            <div className="flex-1">
              <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('signup.password')}</label>
              <input type="password" value={studentPassword} onChange={(e) => setStudentPassword(e.target.value)} className={inputClass()} placeholder="••••••••" />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('signup.gradeLabel')}</label>
              <div className="flex gap-2">
                {SIGNUP_GRADES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={studentGrade === g}
                    onClick={() => setStudentGrade(g)}
                    className={`flex-1 py-[11px] rounded-[12px] border-2 font-display font-extrabold text-[14px] cursor-pointer ${
                      studentGrade === g ? 'border-primary bg-primary-light text-primary-dark' : 'border-border bg-[#F8FAFC] text-text-softer'
                    }`}
                  >
                    {t('signup.grade', { grade: g })}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex-1 w-full relative">
              <label className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{t('school.studentGroupLabel')}</label>
              <select value={studentGroupId} onChange={(e) => setStudentGroupId(e.target.value ? Number(e.target.value) : '')} className={selectClass()}>
                <option value="">{t('school.studentGroupPlaceholder')}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({t('school.groupNumberLabel', { n: c.groupNumber })})
                  </option>
                ))}
              </select>
              <span className="absolute right-[13px] bottom-[13px] pointer-events-none text-text-softer text-[11px]">▼</span>
            </div>
            <button
              type="submit"
              disabled={
                studentSubmitting ||
                !studentFullName.trim() ||
                !studentUsername.trim() ||
                studentPassword.length < ADMIN_CREATED_PASSWORD_MIN ||
                !studentGroupId
              }
              className="py-[11px] px-[18px] rounded-[13px] font-display font-extrabold text-[14px] text-white bg-[#0EA5E9] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {studentSubmitting ? t('common.submitting') : t('school.addStudentBtn')}
            </button>
          </div>
          {gradeGroupMismatch && (
            <div className="text-[12.5px] font-bold text-[#B45309] bg-[#FFF7ED] border border-[#FED7AA] rounded-[10px] px-3 py-2">
              {t('school.gradeGroupMismatchWarning', { grade: studentGrade, group: selectedGroup?.name ?? '' })}
            </div>
          )}
        </form>
        {classes.length === 0 && <div className="text-[12.5px] font-bold text-text-softer mt-3">{t('school.studentNeedsGroupHint')}</div>}
        {studentError && <div className="text-[12.5px] font-bold text-danger-dark mt-3">{studentError}</div>}
      </Card>

      <Card>
        <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('school.classesTitle')}</div>
        {classes.length === 0 ? (
          <div className="text-[13.5px] font-bold text-text-softer">{t('school.classesEmpty')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px] min-w-[640px]">
              <thead>
                <tr className="text-left text-[11px] font-extrabold text-text-softer tracking-[.04em] border-b border-border-3">
                  <th className="py-2 pr-3">{t('school.classesName')}</th>
                  <th className="py-2 pr-3">{t('school.groupNumberColumn')}</th>
                  <th className="py-2 pr-3">{t('school.classesTeacher')}</th>
                  <th className="py-2 pr-3">{t('school.classesMembers')}</th>
                  <th className="py-2 pr-3">{t('school.classesAvgWords')}</th>
                  <th className="py-2 pr-3">{t('school.classesActiveShare')}</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => {
                  const active = selectedId === c.id;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelect(c.id)}
                      className="border-b border-border-3 last:border-b-0 cursor-pointer transition-colors"
                      style={active ? { background: '#F0F9FF' } : undefined}
                    >
                      <td className="py-[10px] pr-3 font-bold text-text">{c.name}</td>
                      <td className="py-[10px] pr-3 font-bold text-text-softer">{c.groupNumber}</td>
                      <td className="py-[10px] pr-3 font-bold text-text-softer">{c.teacherName}</td>
                      <td className="py-[10px] pr-3 font-bold text-text-softer">{c.memberCount}</td>
                      <td className="py-[10px] pr-3 font-bold text-text-softer">{c.averageWordsKnown}</td>
                      <td className="py-[10px] pr-3 font-bold text-text-softer">{Math.round(c.activeThisWeekShare * 100)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selectedId != null && <RosterTable roster={roster} loading={rosterLoading} />}
    </>
  );
}
