import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { RequireAuth } from './components/RequireAuth';
import { RequireRole } from './components/RequireRole';
import { LEARNER } from './lib/navItems';
import { RouteLoader } from './components/RouteLoader';
import { UpdateToast } from './components/UpdateToast';
import { useAppStore } from './store/useAppStore';

const LandingScreen = lazy(() => import('./screens/LandingScreen').then((m) => ({ default: m.LandingScreen })));
const LoginScreen = lazy(() => import('./screens/LoginScreen').then((m) => ({ default: m.LoginScreen })));
const VideoScreen = lazy(() => import('./screens/VideoScreen').then((m) => ({ default: m.VideoScreen })));
const DashboardScreen = lazy(() => import('./screens/DashboardScreen').then((m) => ({ default: m.DashboardScreen })));
const LearnScreen = lazy(() => import('./screens/LearnScreen').then((m) => ({ default: m.LearnScreen })));
const LearnSessionScreen = lazy(() => import('./screens/LearnSessionScreen').then((m) => ({ default: m.LearnSessionScreen })));
const NewTopicScreen = lazy(() => import('./screens/NewTopicScreen').then((m) => ({ default: m.NewTopicScreen })));
const TopicSessionScreen = lazy(() => import('./screens/TopicSessionScreen').then((m) => ({ default: m.TopicSessionScreen })));
const BattleScreen = lazy(() => import('./screens/BattleScreen').then((m) => ({ default: m.BattleScreen })));
const GamesHubScreen = lazy(() => import('./screens/GamesHubScreen').then((m) => ({ default: m.GamesHubScreen })));
const GameSessionScreen = lazy(() => import('./screens/GameSessionScreen').then((m) => ({ default: m.GameSessionScreen })));
const SkillScreen = lazy(() => import('./screens/SkillScreen').then((m) => ({ default: m.SkillScreen })));
const LeadersScreen = lazy(() => import('./screens/LeadersScreen').then((m) => ({ default: m.LeadersScreen })));
const ProfileScreen = lazy(() => import('./screens/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));
const SettingsScreen = lazy(() => import('./screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));
const AdminApp = lazy(() => import('./screens/admin/AdminApp').then((m) => ({ default: m.AdminApp })));
const TeacherScreen = lazy(() => import('./screens/TeacherScreen').then((m) => ({ default: m.TeacherScreen })));
const SchoolScreen = lazy(() => import('./screens/SchoolScreen').then((m) => ({ default: m.SchoolScreen })));
const StatsSection = lazy(() => import('./screens/school/StatsSection').then((m) => ({ default: m.StatsSection })));
const TeachersSection = lazy(() => import('./screens/school/TeachersSection').then((m) => ({ default: m.TeachersSection })));
const GroupsSection = lazy(() => import('./screens/school/GroupsSection').then((m) => ({ default: m.GroupsSection })));
const StudentsSection = lazy(() => import('./screens/school/StudentsSection').then((m) => ({ default: m.StudentsSection })));
const SettingsSection = lazy(() => import('./screens/school/SettingsSection').then((m) => ({ default: m.SettingsSection })));

function App() {
  const loadSession = useAppStore((s) => s.loadSession);

  useEffect(() => {
    void loadSession();
    // A cold start with no signal leaves authStatus 'offline' with the token
    // intact (see the store's loadSession). Retry the moment the browser says
    // connectivity is back, rather than leaving a child to find a button.
    function handleOnline() {
      if (useAppStore.getState().authStatus === 'offline') void useAppStore.getState().loadSession();
    }
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [loadSession]);

  return (
    <>
      <UpdateToast />
      <Suspense fallback={<RouteLoader />}>
        <Routes>
        <Route path="/" element={<LandingScreen />} />
        <Route path="/login" element={<LoginScreen />} />
        <Route path="/video" element={<VideoScreen />} />
        <Route
          path="/app"
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<DashboardScreen />} />
          <Route path="learn" element={<LearnScreen />} />
          <Route path="learn/session" element={<LearnSessionScreen />} />
          <Route path="lessons" element={<Navigate to="/app/learn" replace />} />
          <Route
            path="new-topic"
            element={
              <RequireRole roles={LEARNER}>
                <NewTopicScreen />
              </RequireRole>
            }
          />
          <Route
            path="new-topic/:unit"
            element={
              <RequireRole roles={LEARNER}>
                <TopicSessionScreen />
              </RequireRole>
            }
          />
          <Route path="battle" element={<GamesHubScreen />} />
          <Route path="battle/live" element={<BattleScreen />} />
          <Route path="battle/:type" element={<GameSessionScreen />} />
          <Route
            path="skill/:skill"
            element={
              <RequireRole roles={LEARNER}>
                <SkillScreen />
              </RequireRole>
            }
          />
          <Route path="leaders" element={<LeadersScreen />} />
          <Route
            path="teacher"
            element={
              <RequireRole roles={['teacher']}>
                <TeacherScreen />
              </RequireRole>
            }
          />
          {/* Each section of the administration panel is its own route so it
              can be a sidebar entry, reloaded, and linked to — see
              SchoolScreen's docstring. The guard sits on the layout, so it
              covers every child without repeating itself. */}
          <Route
            path="school"
            element={
              <RequireRole roles={['administrator']}>
                <SchoolScreen />
              </RequireRole>
            }
          >
            <Route index element={<StatsSection />} />
            <Route path="teachers" element={<TeachersSection />} />
            <Route path="groups" element={<GroupsSection />} />
            <Route path="students" element={<StudentsSection />} />
            <Route path="settings" element={<SettingsSection />} />
          </Route>
          <Route path="profile" element={<ProfileScreen />} />
          <Route
            path="settings"
            element={
              <RequireRole roles={LEARNER}>
                <SettingsScreen />
              </RequireRole>
            }
          />
        </Route>
        <Route path="/admin/*" element={<AdminApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default App;
