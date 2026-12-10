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
import { AssignmentsPage } from './pages/AssignmentsPage';
import { OrganizationProvider } from './org/OrganizationContext';

function ProtectedRoutes() {
  const { user } = useAuth();
  return user ? (
    <OrganizationProvider>
      <Layout />
    </OrganizationProvider>
  ) : <Navigate to="/login" replace />;
}

export function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/" element={<ProtectedRoutes />}>
        <Route index element={<Navigate to="/users" replace />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="users/new" element={<NewUserPage />} />
        <Route path="users/:id/edit" element={<EditUserPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="machines" element={<MachinesPage />} />
        <Route path="machines/:code" element={<MachineDetailPage />} />
        <Route path="assignments" element={<AssignmentsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
