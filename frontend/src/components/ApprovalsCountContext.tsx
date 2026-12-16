import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { getApprovalsCount } from '../api/endpoints';

interface ApprovalsCountValue {
  count: number;
  refreshApprovals: () => void;
}

const ApprovalsCountContext = createContext<ApprovalsCountValue | null>(null);

const REFRESH_MS = 60_000;

/** Whether this user can be asked for approvals: every non-refiller 24buy7 user (approvals are 24buy7-only for now). */
export function canUseApprovals(user: { role: string; organization: { isParent: boolean } } | null): boolean {
  return user !== null && user.role !== 'REFILLER' && user.organization.isParent;
}

export function ApprovalsCountProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const { pathname } = useLocation();
  const { user } = useAuth();
  const enabled = canUseApprovals(user);

  const refreshApprovals = useCallback(() => {
    if (!enabled) return;
    getApprovalsCount()
      .then((data) => setCount(data.count))
      .catch(() => {
        // Fail silently: no badge.
      });
  }, [enabled]);

  useEffect(() => {
    refreshApprovals();
  }, [pathname, refreshApprovals]);

  useEffect(() => {
    const timer = window.setInterval(refreshApprovals, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refreshApprovals]);

  const value = useMemo(() => ({ count, refreshApprovals }), [count, refreshApprovals]);
  return <ApprovalsCountContext.Provider value={value}>{children}</ApprovalsCountContext.Provider>;
}

export function useApprovalsCount(): ApprovalsCountValue {
  const ctx = useContext(ApprovalsCountContext);
  if (!ctx) throw new Error('useApprovalsCount must be used inside ApprovalsCountProvider');
  return ctx;
}
