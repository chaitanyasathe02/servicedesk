import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { UsersPage } from './pages/UsersPage';
import { NewUserPage } from './pages/NewUserPage';
import { EditUserPage } from './pages/EditUserPage';
import { AccountPage } from './pages/AccountPage';
import { MachinesPage } from './pages/MachinesPage';
import { MachineDetailPage } from './pages/MachineDetailPage';
import { TicketsListPage } from './pages/TicketsListPage';
import { NewTicketPage } from './pages/NewTicketPage';
import { TicketDetailPage } from './pages/TicketDetailPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { HierarchyPage } from './pages/HierarchyPage';
import { OrganizationsPage } from './pages/OrganizationsPage';
import { SettingsPage } from './pages/SettingsPage';
import { OverviewPage } from './pages/OverviewPage';
import { OrganizationProvider } from './org/OrganizationContext';

function ProtectedRoutes() {
  const { user } = useAuth();
  return user ? (
    <OrganizationProvider>
      <Layout />
    </OrganizationProvider>
  ) : <Navigate to="/login" replace />;
}

// Refillers raise tickets but never receive them and do not manage users.
function NotForRefillers({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user?.role === 'REFILLER' ? <Navigate to="/tickets" replace /> : <>{children}</>;
}

export function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/" element={<ProtectedRoutes />}>
        <Route index element={<Navigate to="/tickets" replace />} />
        <Route path="tickets" element={<TicketsListPage view="mine" />} />
        <Route path="tickets/incoming" element={<NotForRefillers><TicketsListPage view="incoming" /></NotForRefillers>} />
        <Route path="tickets/all" element={<TicketsListPage view="all" />} />
        <Route path="tickets/new" element={<NewTicketPage />} />
        <Route path="tickets/:id" element={<TicketDetailPage />} />
        <Route path="users" element={<NotForRefillers><UsersPage /></NotForRefillers>} />
        <Route path="users/new" element={<NotForRefillers><NewUserPage /></NotForRefillers>} />
        <Route path="users/:id/edit" element={<NotForRefillers><EditUserPage /></NotForRefillers>} />
        <Route path="account" element={<AccountPage />} />
        <Route path="machines" element={<MachinesPage />} />
        <Route path="machines/:code" element={<MachineDetailPage />} />
        <Route path="organizations" element={<OrganizationsPage />} />
        <Route path="approvals" element={<NotForRefillers><ApprovalsPage /></NotForRefillers>} />
        <Route path="hierarchy" element={<HierarchyPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="overview" element={<OverviewPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
