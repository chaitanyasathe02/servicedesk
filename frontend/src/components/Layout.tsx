import { Link, NavLink, Outlet } from 'react-router-dom';
import { isMaster, roleLabel, useAuth } from '../auth/AuthContext';
import { OrganizationInfoBar } from './OrganizationInfoBar';
import { OrganizationPicker } from './OrganizationPicker';

export function Layout() {
  const { user, logout } = useAuth();
  if (!user) return null;

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <span className="font-semibold text-indigo-700">24BUY7 ServiceDesk</span>
            <nav className="flex flex-wrap gap-x-4 gap-y-1">
              {[
                ['/users', 'Users'],
                ['/machines', 'Machines'],
                ['/assignments', 'Assignments'],
              ].map(([to, label]) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `text-sm ${isActive ? 'font-medium text-indigo-700' : 'text-slate-600 hover:text-slate-900'}`
                  }
                >
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link to="/account" className="font-medium hover:text-indigo-700 hover:underline">
              {user.fullName}
            </Link>
            <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
              {roleLabel(user.role, user.organization.isParent)}
            </span>
            {isMaster(user) ? (
              <OrganizationPicker />
            ) : (
              <span className="text-slate-500">{user.organization.name}</span>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-100"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <OrganizationInfoBar />
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
