import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { RequireAuth } from './components/RequireAuth';
import { RequireAdministrator } from './components/RequireAdministrator';
import { RequireTeacher } from './components/RequireTeacher';
import { RouteLoader } from './components/RouteLoader';
import { UpdateToast } from './components/UpdateToast';
import { useAppStore } from './store/useAppStore';

const LandingScreen = lazy(() => import('./screens/LandingScreen').then((m) => ({ default: m.LandingScreen })));
const LoginScreen = lazy(() => import('./screens/LoginScreen').then((m) => ({ default: m.LoginScreen })));
const SignupScreen = lazy(() => import('./screens/SignupScreen').then((m) => ({ default: m.SignupScreen })));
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

function App() {
  const loadSession = useAppStore((s) => s.loadSession);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  return (
    <>
      <UpdateToast />
      <Suspense fallback={<RouteLoader />}>
        <Routes>
        <Route path="/" element={<LandingScreen />} />
        <Route path="/login" element={<LoginScreen />} />
        <Route path="/signup" element={<SignupScreen />} />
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
          <Route path="new-topic" element={<NewTopicScreen />} />
          <Route path="new-topic/:unit" element={<TopicSessionScreen />} />
          <Route path="battle" element={<GamesHubScreen />} />
          <Route path="battle/live" element={<BattleScreen />} />
          <Route path="battle/:type" element={<GameSessionScreen />} />
          <Route path="skill/:skill" element={<SkillScreen />} />
          <Route path="leaders" element={<LeadersScreen />} />
          <Route
            path="teacher"
            element={
              <RequireTeacher>
                <TeacherScreen />
              </RequireTeacher>
            }
          />
          <Route
            path="school"
            element={
              <RequireAdministrator>
                <SchoolScreen />
              </RequireAdministrator>
            }
          />
          <Route path="profile" element={<ProfileScreen />} />
          <Route path="settings" element={<SettingsScreen />} />
        </Route>
        <Route path="/admin/*" element={<AdminApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default App;
