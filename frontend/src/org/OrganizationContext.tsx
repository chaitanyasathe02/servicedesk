import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { isMaster, useAuth } from '../auth/AuthContext';
import { getOrganization } from '../api/endpoints';
import type { Organization } from '../api/types';
import { errorText } from '../utils/format';
import { readStoredOrgId, storeOrgId } from './orgStorage';

interface OrganizationValue {
  selectedOrg: Organization;
  setSelectedOrg: (org: Organization) => void;
}

const OrganizationContext = createContext<OrganizationValue | null>(null);

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [selectedOrg, setSelectedOrgState] = useState<Organization | null>(null);
  const [error, setError] = useState<string | null>(null);

  const userId = user?.id;
  const ownOrgId = user?.organization.id;
  const master = user ? isMaster(user) : false;

  useEffect(() => {
    if (!ownOrgId) return;
    let cancelled = false;
    setSelectedOrgState(null);
    setError(null);

    async function resolve(): Promise<Organization> {
      const storedId = master ? readStoredOrgId() : null;
      if (storedId && storedId !== ownOrgId) {
        try {
          return await getOrganization(storedId);
        } catch {
          // Stored choice is gone or out of scope: fall back to the user's own org.
        }
      }
      return getOrganization(ownOrgId as string);
    }

    resolve()
      .then((org) => {
        if (!cancelled) setSelectedOrgState(org);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [userId, ownOrgId, master]);

  const setSelectedOrg = useCallback(
    (org: Organization) => {
      if (master) storeOrgId(org.id);
      setSelectedOrgState(org);
    },
    [master],
  );

  const value = useMemo(
    () => (selectedOrg ? { selectedOrg, setSelectedOrg } : null),
    [selectedOrg, setSelectedOrg],
  );

  if (error) {
    return (
      <p role="alert" className="p-8 text-red-700">
        {error}
      </p>
    );
  }
  if (!value) return <p className="p-8 text-slate-500">Loading…</p>;
  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useOrganization(): OrganizationValue {
  const ctx = useContext(OrganizationContext);
  if (!ctx) throw new Error('useOrganization must be used inside OrganizationProvider');
  return ctx;
}
