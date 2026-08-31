import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogoMark } from '../components/LogoMark';
import { MascotIcon } from '../components/MascotIcon';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { useAppStore } from '../store/useAppStore';
import { ApiError } from '../lib/api';
import { getErrorMessage } from '../lib/errorMessage';
import { APP_NAME, CONTACT_TELEGRAM } from '../lib/brand';
import type { BlockKey } from '../types/api';

// Same 6-block order the Learn module actually runs (see BLOCK_ORDER in
// server/src/lib/learnQueue.ts and LearnScreen.tsx) — kept as real product
// labels rather than a marketing-invented "5 exercise types" count so this
// page never claims something the app doesn't do.
const HOW_BLOCKS: { key: BlockKey; icon: string; labelKey: string }[] = [
  { key: 'intro', icon: '📖', labelKey: 'learn.blockIntro' },
  { key: 'listen', icon: '🎧', labelKey: 'learn.blockListen' },
  { key: 'translate', icon: '🌐', labelKey: 'learn.blockTranslate' },
  { key: 'letters', icon: '🔤', labelKey: 'learn.blockLetters' },
  { key: 'speak', icon: '🎤', labelKey: 'learn.blockSpeak' },
  { key: 'write', icon: '⌨️', labelKey: 'learn.blockWrite' },
];

/** Illustrative teacher-roster mockup — not a screenshot. This environment has
 * no reachable Postgres to log into the real app and capture one (see A2
 * verification notes in the commit message); the bars are decorative and
 * intentionally carry no numbers, so nothing here can be mistaken for a real
 * metric. Swap for a real 1280×800 screenshot in web/public/marketing/ once
 * one can be captured against a running demo class. */
function TeacherRosterMock() {
  const { t } = useTranslation();
  const rows = [
    { name: 'Oqıwshı 1', words: 78, xp: 64, streak: 3 },
    { name: 'Oqıwshı 2', words: 55, xp: 46, streak: 5 },
    { name: 'Oqıwshı 3', words: 92, xp: 80, streak: 2 },
  ];
  return (
    <div className="bg-white border border-border-2 rounded-[22px] p-5 w-full" style={{ boxShadow: '0 10px 26px rgba(15,23,42,.08)' }}>
      <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{t('landing.teacherMockTitle')}</div>
      <div className="grid grid-cols-[1.3fr_1fr_0.7fr_0.7fr] gap-2 text-[11px] font-extrabold text-text-softer mb-2 px-1">
        <span>{t('landing.teacherMockCol1')}</span>
        <span>{t('landing.teacherMockCol2')}</span>
        <span>{t('landing.teacherMockCol3')}</span>
        <span>{t('landing.teacherMockCol4')}</span>
      </div>
      <div className="flex flex-col gap-2">
        {rows.map((r) => (
          <div key={r.name} className="grid grid-cols-[1.3fr_1fr_0.7fr_0.7fr] gap-2 items-center bg-[#F8FAFC] rounded-[12px] px-3 py-[9px]">
            <span className="text-[13px] font-extrabold text-text truncate">{r.name}</span>
            <span className="h-[7px] rounded-full bg-[#DCFCE7] overflow-hidden">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${r.words}%` }} />
            </span>
            <span className="h-[7px] rounded-full bg-[#FEF9C3] overflow-hidden">
              <span className="block h-full rounded-full bg-xp" style={{ width: `${r.xp}%` }} />
            </span>
            <span className="flex gap-[3px]">
              {Array.from({ length: 5 }).map((_, i) => (
                <span key={i} className="text-[11px]" style={{ opacity: i < r.streak ? 1 : 0.18 }}>
                  🔥
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LessonRowMock() {
  const { t } = useTranslation();
  return (
    <div className="bg-white border border-border-2 rounded-[22px] p-5 w-full" style={{ boxShadow: '0 10px 26px rgba(15,23,42,.08)' }}>
      <div className="flex items-center gap-2 mb-4">
        <span className="text-[20px]">🌍</span>
        <span className="font-display font-extrabold text-[14px] text-text">1-tema — Dúnya boylap</span>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {HOW_BLOCKS.map((b, i) => (
          <div
            key={b.key}
            className="flex-1 min-w-[64px] flex flex-col items-center gap-1 rounded-[14px] py-3"
            style={{ background: i === 0 ? '#F0FDF4' : '#F8FAFC', border: i === 0 ? '2px solid #22C55E' : '2px solid #EAF0F6' }}
          >
            <span className="text-[18px]">{b.icon}</span>
            <span className="text-[9px] font-extrabold text-text-softer text-center leading-tight px-1">{t(b.labelKey)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ProblemCardProps {
  icon: string;
  titleKey: string;
  bodyKey: string;
}

function ProblemCard({ icon, titleKey, bodyKey }: ProblemCardProps) {
  const { t } = useTranslation();
  return (
    <div className="bg-white border border-border-2 rounded-[20px] p-6" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
      <div className="w-[46px] h-[46px] rounded-[14px] bg-danger-light flex items-center justify-center text-[22px] mb-4">{icon}</div>
      <h3 className="font-display font-extrabold text-[17px] text-text mb-2">{t(titleKey)}</h3>
      <p className="text-[13.5px] font-bold text-text-soft leading-relaxed">{t(bodyKey)}</p>
    </div>
  );
}

interface HowCardProps {
  icon: string;
  bg: string;
  titleKey: string;
  bodyKey: string;
  children?: React.ReactNode;
}

function HowCard({ icon, bg, titleKey, bodyKey, children }: HowCardProps) {
  const { t } = useTranslation();
  return (
    <div className="bg-white border border-border-2 rounded-[20px] p-6" style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}>
      <div className="w-[46px] h-[46px] rounded-[14px] flex items-center justify-center text-[22px] mb-4" style={{ background: bg }}>
        {icon}
      </div>
      <h3 className="font-display font-extrabold text-[17px] text-text mb-2">{t(titleKey)}</h3>
      <p className="text-[13.5px] font-bold text-text-soft leading-relaxed">{t(bodyKey)}</p>
      {children}
    </div>
  );
}

export function LandingScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const authStatus = useAppStore((s) => s.authStatus);
  const login = useAppStore((s) => s.login);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  // Decision #8 (TASK.md §0.1): an authenticated visitor who lands on "/"
  // (e.g. a bookmark, or coming back after logging in elsewhere) should not
  // see the marketing page — send them straight into the app.
  if (authStatus === 'authenticated') {
    return <Navigate to="/app/dashboard" replace />;
  }

  const handleDemo = async () => {
    if (demoLoading) return;
    setDemoError(null);
    setDemoLoading(true);
    try {
      // demo_student, not the older `demo`: it belongs to the demo school
      // in Chimboy alongside demo_teacher and demo_admin, so a visitor who
      // clicks here and a visitor handed the teacher login are looking at
      // the same school rather than two unrelated ones.
      await login('demo_student', 'demo1234');
      navigate('/app/dashboard');
    } catch (err) {
      setDemoError(err instanceof ApiError ? getErrorMessage(t, err) : t('landing.ctaDemoError'));
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-app-bg">
      {/* HEADER */}
      <header className="max-w-[1180px] mx-auto flex items-center justify-between px-5 sm:px-8 py-5">
        <div className="flex items-center gap-3">
          <LogoMark size={38} />
          <span className="font-display font-extrabold text-[19px] text-text">{APP_NAME}</span>
        </div>
        <div className="flex items-center gap-3">
          <LanguageSwitcher variant="compact" className="!bg-border-3 text-text" />
          <a
            href="/login"
            className="font-display font-extrabold text-[14px] text-primary-darker px-4 py-2 rounded-[12px] hover:bg-primary-light"
          >
            {t('landing.navLogin')}
          </a>
        </div>
      </header>

      {/* HERO */}
      <section
        className="relative overflow-hidden text-white"
        style={{ background: 'linear-gradient(150deg,#22C55E 0%,#16A34A 55%,#15803D 100%)' }}
      >
        <div className="absolute -right-[80px] -top-[80px] w-[340px] h-[340px] rounded-full bg-white/[.08]" />
        <div className="absolute -left-[60px] bottom-[-60px] w-[240px] h-[240px] rounded-full bg-white/[.07]" />
        <div className="relative z-10 max-w-[1180px] mx-auto px-5 sm:px-8 py-14 sm:py-20 flex flex-col lg:flex-row items-center gap-10">
          <div className="flex-1 min-w-0 text-center lg:text-left">
            <div className="inline-block bg-white/20 text-white font-extrabold text-[12px] px-3 py-[6px] rounded-[20px] mb-4">
              {t('landing.heroBadge')}
            </div>
            <h1 className="font-display font-extrabold text-[34px] sm:text-[46px] leading-[1.05] mb-4">{APP_NAME}</h1>
            <p className="text-[16px] sm:text-[17px] font-bold text-white/92 max-w-[480px] mx-auto lg:mx-0 mb-6">
              {t('landing.heroTagline')}
            </p>

            <div className="flex flex-wrap gap-2 justify-center lg:justify-start mb-7">
              {(['heroChipSrs', 'heroChipExercises', 'heroChipGame'] as const).map((k) => (
                <span key={k} className="text-[12px] font-extrabold bg-white/15 border border-white/25 rounded-[20px] px-3 py-[6px]">
                  {t(`landing.${k}`)}
                </span>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 justify-center lg:justify-start">
              <button
                type="button"
                onClick={handleDemo}
                disabled={demoLoading}
                className="w-full sm:w-auto bg-white text-primary-darker font-display font-extrabold text-[16px] rounded-[15px] px-7 py-[14px] cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
                style={{ boxShadow: '0 6px 0 rgba(0,0,0,.14)' }}
              >
                {demoLoading ? t('landing.ctaDemoLoading') : t('landing.ctaDemo')}
              </button>
              <a
                href="/login"
                className="w-full sm:w-auto text-center bg-white/15 text-white font-display font-extrabold text-[15px] rounded-[15px] px-7 py-[13px] border-2 border-white/40"
              >
                {t('landing.ctaLogin')}
              </a>
            </div>
            {demoError && (
              <div className="mt-4 bg-white/95 text-danger-dark text-[13px] font-bold rounded-[12px] p-3 max-w-[400px] mx-auto lg:mx-0" role="alert">
                {demoError}
              </div>
            )}
          </div>

          <div className="flex-none animate-floaty">
            <MascotIcon size={200} />
          </div>
        </div>
      </section>

      {/* PROBLEM */}
      <section className="max-w-[1180px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
        <div className="text-center max-w-[560px] mx-auto mb-10">
          <div className="text-[12px] font-extrabold text-danger-dark tracking-[.08em] mb-2">{t('landing.problemEyebrow')}</div>
          <h2 className="font-display font-extrabold text-[26px] sm:text-[30px] text-text">{t('landing.problemTitle')}</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <ProblemCard icon="🌐" titleKey="landing.problemLangTitle" bodyKey="landing.problemLangBody" />
          <ProblemCard icon="🔁" titleKey="landing.problemMethodTitle" bodyKey="landing.problemMethodBody" />
          <ProblemCard icon="📊" titleKey="landing.problemTeacherTitle" bodyKey="landing.problemTeacherBody" />
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-white border-y border-border-2">
        <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="text-center max-w-[560px] mx-auto mb-10">
            <div className="text-[12px] font-extrabold text-primary-darker tracking-[.08em] mb-2">{t('landing.howEyebrow')}</div>
            <h2 className="font-display font-extrabold text-[26px] sm:text-[30px] text-text">{t('landing.howTitle')}</h2>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <HowCard icon="🧠" bg="#F0FDF4" titleKey="landing.howSrsTitle" bodyKey="landing.howSrsBody" />
              <HowCard icon="🏆" bg="#FFFBEB" titleKey="landing.howGameTitle" bodyKey="landing.howGameBody" />
              <div className="sm:col-span-2">
                <HowCard icon="📚" bg="#EFF6FF" titleKey="landing.howExercisesTitle" bodyKey="landing.howExercisesBody" />
              </div>
            </div>
            <LessonRowMock />
          </div>
        </div>
      </section>

      {/* TEACHER SECTION */}
      <section className="max-w-[1180px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="text-center lg:text-left">
            <div className="text-[12px] font-extrabold text-secondary-dark tracking-[.08em] mb-2">{t('landing.teacherEyebrow')}</div>
            <h2 className="font-display font-extrabold text-[26px] sm:text-[30px] text-text mb-4">{t('landing.teacherTitle')}</h2>
            <p className="text-[15px] font-bold text-text-soft leading-relaxed max-w-[460px] mx-auto lg:mx-0 mb-7">
              {t('landing.teacherBody')}
            </p>
            {CONTACT_TELEGRAM && (
              <a
                href={`https://t.me/${CONTACT_TELEGRAM.replace(/^@/, '')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-block bg-secondary text-white font-display font-extrabold text-[15px] rounded-[15px] px-7 py-[13px]"
                style={{ boxShadow: '0 5px 0 #2563EB' }}
              >
                {t('landing.teacherCta')} →
              </a>
            )}
          </div>
          <TeacherRosterMock />
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-[#0F172A] text-white">
        <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <LogoMark size={32} />
            <div>
              <div className="font-display font-extrabold text-[15px]">{APP_NAME}</div>
              <div className="text-[12px] font-bold text-white/60">{t('landing.footerTagline')}</div>
            </div>
          </div>
          {CONTACT_TELEGRAM && (
            <div className="text-[13px] font-bold text-white/80">
              {t('landing.footerContactPrefix')}{' '}
              <a href={`https://t.me/${CONTACT_TELEGRAM.replace(/^@/, '')}`} target="_blank" rel="noreferrer" className="text-white underline">
                {CONTACT_TELEGRAM}
              </a>
            </div>
          )}
          <div className="text-[12px] font-bold text-white/50">
            © {new Date().getFullYear()} {APP_NAME} · {t('landing.footerRights')}
          </div>
        </div>
      </footer>
    </div>
  );
}
