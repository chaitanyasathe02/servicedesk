import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '../users/user-role';

export interface ScopeActor {
  id: string;
  role: UserRole;
  organizationId: string;
  organization: {
    id: string;
    isParent: boolean;
  };
}

export function isMaster(actor: ScopeActor): boolean {
  return actor.organization.isParent && (actor.role === UserRole.ADMIN || actor.role === UserRole.DIRECTOR);
}

export function isSuperAdmin(actor: ScopeActor): boolean {
  return actor.organization.isParent && actor.role === UserRole.ADMIN;
}

export function isDirector(actor: ScopeActor): boolean {
  return actor.organization.isParent && actor.role === UserRole.DIRECTOR;
}

function canManageUsers(actor: ScopeActor): boolean {
  return actor.role === UserRole.ADMIN || actor.role === UserRole.MANAGER;
}

// The Super Admin is an ADMIN of the parent org (24buy7). It has master scope; only the Director may grant or manage it.
function isSuperAdminRole(organization: { isParent: boolean }, role: UserRole): boolean {
  return organization.isParent && role === UserRole.ADMIN;
}

const NO_DIRECTORS = 'Director accounts are created by the system setup, not in the app';
const DIRECTOR_ONLY = 'Only the Director can grant or manage Super Admin access';

export function assertCanCreateUser(
  actor: ScopeActor,
  targetOrg: { id: string; isParent: boolean },
  role: UserRole,
): void {
  if (role === UserRole.DIRECTOR) {
    throw new ForbiddenException(NO_DIRECTORS);
  }
  if (isSuperAdminRole(targetOrg, role)) {
    if (!isDirector(actor)) {
      throw new ForbiddenException(DIRECTOR_ONLY);
    }
    return;
  }
  // Apart from Super Admin access, the Director does not create users (he can edit them).
  if (!canManageUsers(actor)) {
    throw new ForbiddenException('You cannot create users');
  }
  if (isSuperAdmin(actor)) {
    return;
  }
  if (targetOrg.id !== actor.organizationId) {
    throw new ForbiddenException('You cannot create a user outside your organization');
  }
}

export interface UserChanges {
  role?: UserRole;
  isActive?: boolean;
  email?: string;
  // The organization the user moves to; omit when it does not change.
  organization?: { id: string; isParent: boolean };
}

export function assertCanUpdateUser(
  actor: ScopeActor,
  target: ScopeActor,
  changes: UserChanges,
): void {
  // Everyone may change their own name and password, never their own role, status, email or organization.
  if (target.id === actor.id) {
    if (
      changes.role !== undefined ||
      changes.isActive !== undefined ||
      changes.email !== undefined ||
      changes.organization !== undefined
    ) {
      throw new ForbiddenException('You cannot change your own role, status, email or organization');
    }
    return;
  }
  if (target.role === UserRole.DIRECTOR || changes.role === UserRole.DIRECTOR) {
    throw new ForbiddenException(NO_DIRECTORS);
  }
  // The email is the login and the organization is the security boundary: only master users change them.
  if ((changes.email !== undefined || changes.organization !== undefined) && !isMaster(actor)) {
    throw new ForbiddenException('Only the Director or a Super Admin can change an email or organization');
  }
  const newOrg = changes.organization ?? target.organization;
  const newRole = changes.role ?? target.role;
  const touchesSuperAdmin =
    isSuperAdminRole(target.organization, target.role) || isSuperAdminRole(newOrg, newRole);
  if (touchesSuperAdmin) {
    if (!isDirector(actor)) {
      throw new ForbiddenException(DIRECTOR_ONLY);
    }
    return;
  }
  // The Director edits anyone (except Directors, above) but creates only Super Admins.
  if (isDirector(actor)) {
    return;
  }
  if (!canManageUsers(actor)) {
    throw new ForbiddenException('You cannot update users');
  }
  if (isSuperAdmin(actor)) {
    return;
  }
  if (target.organizationId !== actor.organizationId) {
    throw new ForbiddenException('You cannot update a user outside your organization');
  }
}

// Which organization a list endpoint works on. Masters must choose one; everyone else is
// limited to their own and gets 403 if they ask for another.
export function resolveListOrganization(actor: ScopeActor, requestedOrgId?: string): string {
  if (isMaster(actor)) {
    if (!requestedOrgId) {
      throw new BadRequestException('organizationId is required');
    }
    return requestedOrgId;
  }
  if (requestedOrgId && requestedOrgId !== actor.organizationId) {
    throw new ForbiddenException('You cannot view another organization');
  }
  return actor.organizationId;
}

