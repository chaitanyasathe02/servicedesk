import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import * as api from '../api/endpoints';
import { setAccessToken, setSessionLostHandler } from '../api/client';
import type { ApproverTitle, PublicUser, UserRole } from '../api/types';
import { LoadingBlock } from '../components/ui/Spinner';
import { clearStoredOrgId } from '../org/orgStorage';

interface AuthValue {
  user: PublicUser | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setSessionLostHandler(() => {
      clearStoredOrgId();
      setUser(null);
    });
    api
      .refresh()
      .then((u) => {
        if (!cancelled) setUser(u);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
      setSessionLostHandler(null);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setUser(await api.login(email, password));
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      setAccessToken(null);
    }
    clearStoredOrgId();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    setUser(await api.me());
  }, []);

  const value = useMemo(() => ({ user, login, logout, refreshUser }), [user, login, logout, refreshUser]);

  if (checking) {
    return <LoadingBlock />;
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function isMaster(user: PublicUser): boolean {
  return user.organization.isParent && (user.role === 'ADMIN' || user.role === 'DIRECTOR');
}

export function canManageUsers(user: PublicUser): boolean {
  return user.role === 'ADMIN' || user.role === 'MANAGER';
}

/**
 * Roles this user may create in the given organization. Mirrors backend scope.ts (which enforces it):
 * only the Director grants Super Admin, nobody creates Directors, the Director creates nothing else.
 */
export function creatableRoles(user: PublicUser, org: { id: string; isParent: boolean }): UserRole[] {
  if (user.role === 'DIRECTOR') {
    return user.organization.isParent && org.isParent ? ['ADMIN'] : [];
  }
  if (!canManageUsers(user)) return [];
  if (!isMaster(user) && org.id !== user.organization.id) return [];
  return org.isParent ? ['MANAGER', 'STAFF', 'REFILLER'] : ['ADMIN', 'MANAGER', 'STAFF', 'REFILLER'];
}

export interface EditPermissions {
  fullName: boolean;
  password: boolean;
  isActive: boolean;
  /** Email and organization: Director and Super Admin only. */
  email: boolean;
  organization: boolean;
  /** Roles the target may be given. Empty means the role cannot be changed. */
  roles: UserRole[];
}

const NO_EDIT: EditPermissions = {
  fullName: false,
  password: false,
  isActive: false,
  email: false,
  organization: false,
  roles: [],
};

export function isSuperAdmin(u: PublicUser): boolean {
  return u.organization.isParent && u.role === 'ADMIN';
}

/** Display name of a role. An ADMIN of the parent org (24buy7) is the Super Admin. */
export function roleLabel(role: UserRole, isParentOrg: boolean): string {
  return isParentOrg && role === 'ADMIN' ? 'Super Admin' : role;
}

/**
 * What `actor` may change on `target` (someone else). Mirrors backend scope.ts, which enforces it.
 * `destIsParent` is whether the organization the target will be in (after a move) is 24buy7.
 * Self-service goes through My account, so editing yourself here returns nothing.
 */
export function editPermissions(
  actor: PublicUser,
  target: PublicUser,
  destIsParent: boolean = target.organization.isParent,
): EditPermissions {
  if (actor.id === target.id || target.role === 'DIRECTOR') return NO_EDIT;
  // The Director edits anyone except Directors, including making or unmaking Super Admins.
  if (actor.role === 'DIRECTOR' && actor.organization.isParent) {
    return {
      fullName: true,
      password: true,
      isActive: true,
      email: true,
      organization: true,
      roles: ['ADMIN', 'MANAGER', 'STAFF', 'REFILLER'],
    };
  }
  if (isSuperAdmin(target)) return NO_EDIT;
  if (canManageUsers(actor) && (isMaster(actor) || target.organization.id === actor.organization.id)) {
    // An ADMIN in 24buy7 is a Super Admin, which only the Director grants.
    const roles: UserRole[] = destIsParent ? ['MANAGER', 'STAFF', 'REFILLER'] : ['ADMIN', 'MANAGER', 'STAFF', 'REFILLER'];
    const master = isMaster(actor);
    return { fullName: true, password: true, isActive: true, email: master, organization: master, roles };
  }
  return NO_EDIT;
}

/** Whether the Customer Support checkbox applies (Super Admin acting on a 24buy7 person who is not a refiller or the Director). */
export function canSetCustomerSupport(actor: PublicUser, targetOrgIsParent: boolean, role: UserRole): boolean {
  return isSuperAdmin(actor) && targetOrgIsParent && role !== 'REFILLER' && role !== 'DIRECTOR';
}

export const APPROVER_LABELS: Record<ApproverTitle, string> = {
  OPERATIONS_HEAD: 'Operations Head',
  FINANCE_HEAD: 'Finance Head',
};

/** Whether the Approver select applies; same rule as Customer Support. */
export const canSetApprover = canSetCustomerSupport;

export function canEditUser(actor: PublicUser, target: PublicUser): boolean {
  const p = editPermissions(actor, target);
  return p.fullName || p.password || p.isActive || p.email || p.organization || p.roles.length > 1;
}