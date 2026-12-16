import {
  Building2,
  ClipboardCheck,
  Cpu,
  Network,
  LayoutDashboard,
  Inbox,
  LayoutList,
  LogOut,
  Menu,
  PanelLeft,
  PlusCircle,
  Settings,
  Ticket,
  UserCircle,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { isMaster, roleLabel, useAuth } from '../auth/AuthContext';
import { initials } from '../utils/format';
import { ApprovalsCountProvider, canUseApprovals, useApprovalsCount } from './ApprovalsCountContext';
import { IncomingCountProvider, useIncomingCount } from './IncomingCountContext';
import { OrganizationInfoBar } from './OrganizationInfoBar';
import { OrganizationPicker } from './OrganizationPicker';
import { useCanSeeAllTickets } from './useCanSeeAllTickets';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const DESKTOP_QUERY = '(min-width: 1024px)';

function IncomingBadge() {
  const { count } = useIncomingCount();
  if (count <= 0) return null;
  return (
    <span className="ml-auto rounded-full bg-violet-600 px-2 py-0.5 text-xs font-semibold text-white">{count}</span>
  );
}

function ApprovalsBadge() {
  const { count } = useApprovalsCount();
  if (count <= 0) return null;
  return (
    <span className="ml-auto rounded-full bg-violet-600 px-2 py-0.5 text-xs font-semibold text-white">{count}</span>
  );
}

function Logo() {
  return (
    <Link to="/tickets" className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600 text-sm font-bold text-white">
        24
      </span>
      <span className="flex items-baseline gap-2">
        <span className="font-semibold text-slate-900">24buy7</span>
        <span className="hidden text-xs text-slate-500 sm:inline">ServiceDesk</span>
      </span>
    </Link>
  );
}

function UserCard() {
  const { user, logout } = useAuth();
  if (!user) return null;
  const role = roleLabel(user.role, user.organization.isParent);
  return (
    <div className="border-t border-slate-200 p-3">
      <div className="flex items-center gap-3 rounded-xl p-2">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700"
        >
          {initials(user.fullName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900" title={user.fullName}>
            {user.fullName}
          </p>
          <p className="truncate text-xs text-slate-500" title={`${role} · ${user.email}`}>
            {role} · {user.email}
          </p>
          <p className="truncate text-xs text-slate-500" title={user.organization.name}>
            {user.organization.name}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void logout()}
        className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
      >
        <LogOut aria-hidden="true" className="h-4 w-4" />
        Sign out
      </button>
    </div>
  );
}

function LayoutContent() {
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(() => window.matchMedia(DESKTOP_QUERY).matches);
  const canSeeAll = useCanSeeAllTickets();

  if (!user) return null;

  const isRefiller = user.role === 'REFILLER';
  const superAdmin = user.organization.isParent && user.role === 'ADMIN';
  const items: NavItem[] = [
    ...(superAdmin || user.role === 'DIRECTOR' ? [{ to: '/overview', label: 'Overview', icon: LayoutDashboard }] : []),
    { to: '/tickets', label: 'My tickets', icon: Ticket, end: true },
    ...(isRefiller ? [] : [{ to: '/tickets/incoming', label: 'Incoming', icon: Inbox }]),
    ...(canUseApprovals(user) ? [{ to: '/approvals', label: 'Approvals', icon: ClipboardCheck }] : []),
    ...(canSeeAll ? [{ to: '/tickets/all', label: 'All tickets', icon: LayoutList }] : []),
    ...(user.role === 'DIRECTOR' ? [] : [{ to: '/tickets/new', label: 'New ticket', icon: PlusCircle }]),
    { to: '/machines', label: 'Machines', icon: Cpu },
    ...(isRefiller ? [] : [{ to: '/users', label: 'Users', icon: Users }]),
    ...(superAdmin ? [{ to: '/organizations', label: 'Organizations', icon: Building2 }] : []),
    ...(superAdmin ? [{ to: '/hierarchy', label: 'Hierarchy', icon: Network }] : []),
    ...(superAdmin ? [{ to: '/settings', label: 'Settings', icon: Settings }] : []),
    { to: '/account', label: 'My account', icon: UserCircle },
  ];

  function closeOnMobile() {
    if (!window.matchMedia(DESKTOP_QUERY).matches) setSidebarOpen(false);
  }

  return (
    <div className="min-h-screen">
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4">
        <button
          type="button"
          aria-label={sidebarOpen ? 'Hide menu' : 'Show menu'}
          aria-expanded={sidebarOpen}
          aria-controls="sidebar"
          onClick={() => setSidebarOpen((o) => !o)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
        >
          <PanelLeft aria-hidden="true" className="hidden h-5 w-5 lg:block" />
          <Menu aria-hidden="true" className="h-5 w-5 lg:hidden" />
        </button>
        <Logo />
        <div className="ml-auto">{isMaster(user) && <OrganizationPicker />}</div>
      </header>

      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 top-14 z-30 bg-slate-900/30 lg:hidden"
        />
      )}
      <aside
        id="sidebar"
        className={`fixed bottom-0 left-0 top-14 z-40 flex w-60 flex-col border-r border-slate-200 bg-white transition-transform ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto p-3">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={closeOnMobile}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] ${
                  isActive
                    ? 'bg-violet-100 font-medium text-violet-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
              {label}
              {to === '/tickets/incoming' && <IncomingBadge />}
              {to === '/approvals' && <ApprovalsBadge />}
            </NavLink>
          ))}
        </nav>
        <UserCard />
      </aside>

      <div className={`pt-14 transition-[padding] ${sidebarOpen ? 'lg:pl-60' : ''}`}>
        <main className="mx-auto w-full max-w-[1200px] p-4 sm:p-6 lg:p-8">
          <OrganizationInfoBar />
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function Layout() {
  return (
    <IncomingCountProvider>
      <ApprovalsCountProvider>
        <LayoutContent />
      </ApprovalsCountProvider>
    </IncomingCountProvider>
  );
}
