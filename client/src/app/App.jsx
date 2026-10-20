import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import LoginPage from '../pages/LoginPage.jsx';
import RegisterPage from '../pages/RegisterPage.jsx';
import ForgotPasswordPage from '../pages/ForgotPasswordPage.jsx';
import ResetPasswordPage from '../pages/ResetPasswordPage.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import ReportsPage from '../pages/ReportsPage.jsx';
import ProjectPage from '../pages/ProjectPage.jsx';
import MyTasksPage from '../pages/MyTasksPage.jsx';
import SearchPage from '../pages/SearchPage.jsx';
import SettingsLayout from '../pages/settings/SettingsLayout.jsx';
import WorkspaceSettingsPage from '../pages/settings/WorkspaceSettingsPage.jsx';
import MembersSettingsPage from '../pages/settings/MembersSettingsPage.jsx';
import LabelsSettingsPage from '../pages/settings/LabelsSettingsPage.jsx';
import ProfileSettingsPage from '../pages/settings/ProfileSettingsPage.jsx';
import AppShell from '../components/layout/AppShell.jsx';
import LandingPage from '../pages/LandingPage.jsx';
import PrivacyPolicyPage from '../pages/legal/PrivacyPolicyPage.jsx';
import TermsPage from '../pages/legal/TermsPage.jsx';
import CookiePolicyPage from '../pages/legal/CookiePolicyPage.jsx';
import AcceptableUsePage from '../pages/legal/AcceptableUsePage.jsx';
import DPAPage from '../pages/legal/DPAPage.jsx';
import FAQPage from '../pages/legal/FAQPage.jsx';
import SecurityPage from '../pages/legal/SecurityPage.jsx';
import AccessibilityPage from '../pages/legal/AccessibilityPage.jsx';
import ProtectedRoute from '../routes/ProtectedRoute.jsx';
import InviteAcceptPage from '../pages/InviteAcceptPage.jsx';
import TaskDeepLink from '../pages/TaskDeepLink.jsx';

function GuestOnly({ children }) {
  const { user } = useAuth();
  if (user) return <Navigate to="/" replace />;
  return children;
}

function LandingGate() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    if (location.pathname !== '/') return <Navigate to="/login" replace />;
    return <LandingPage />;
  }
  return <AppShell />;
}

export default function App() {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center"><Spinner className="h-8 w-8" /></div>
    );
  }

  return (
    <Routes>
      <Route path="/welcome" element={<LandingPage />} />
      <Route path="/privacy" element={<PrivacyPolicyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/cookies" element={<CookiePolicyPage />} />
      <Route path="/acceptable-use" element={<AcceptableUsePage />} />
      <Route path="/dpa" element={<DPAPage />} />
      <Route path="/faq" element={<FAQPage />} />
      <Route path="/security" element={<SecurityPage />} />
      <Route path="/accessibility" element={<AccessibilityPage />} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route path="/forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />
      <Route path="/reset-password" element={<GuestOnly><ResetPasswordPage /></GuestOnly>} />
      <Route path="/invite/:token" element={<ProtectedRoute><InviteAcceptPage /></ProtectedRoute>} />
      <Route
        path="/"
        element={<LandingGate />}
      >
        <Route index element={<DashboardPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="my-tasks" element={<MyTasksPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="projects/:projectId" element={<ProjectPage />} />
        <Route path="tasks/:taskId" element={<TaskDeepLink />} />
        <Route path="settings" element={<SettingsLayout />}>
          <Route index element={<Navigate to="workspace" replace />} />
          <Route path="workspace" element={<WorkspaceSettingsPage />} />
          <Route path="members" element={<MembersSettingsPage />} />
          <Route path="labels" element={<LabelsSettingsPage />} />
          <Route path="profile" element={<ProfileSettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
