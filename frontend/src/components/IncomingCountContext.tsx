import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { getIncomingCount } from '../api/endpoints';

interface IncomingCountValue {
  count: number;
  refreshIncoming: () => void;
}

const IncomingCountContext = createContext<IncomingCountValue | null>(null);

const REFRESH_MS = 60_000;

export function IncomingCountProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const { pathname } = useLocation();
  const { user } = useAuth();
  const isRefiller = user?.role === 'REFILLER';

  const refreshIncoming = useCallback(() => {
    if (isRefiller) return; // refillers never receive tickets
    getIncomingCount()
      .then((data) => setCount(data.count))
      .catch(() => {
        // Fail silently: no badge.
      });
  }, [isRefiller]);

  useEffect(() => {
    refreshIncoming();
  }, [pathname, refreshIncoming]);

  useEffect(() => {
    const timer = window.setInterval(refreshIncoming, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refreshIncoming]);

  const value = useMemo(() => ({ count, refreshIncoming }), [count, refreshIncoming]);
  return <IncomingCountContext.Provider value={value}>{children}</IncomingCountContext.Provider>;
}

export function useIncomingCount(): IncomingCountValue {
  const ctx = useContext(IncomingCountContext);
  if (!ctx) throw new Error('useIncomingCount must be used inside IncomingCountProvider');
  return ctx;
}
