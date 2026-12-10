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

export function isMasterAdmin(actor: ScopeActor): boolean {
  return actor.organization.isParent && actor.role === UserRole.ADMIN;
}

export function isDirector(actor: ScopeActor): boolean {
  return actor.organization.isParent && actor.role === UserRole.DIRECTOR;
}

function canManageUsers(actor: ScopeActor): boolean {
  return actor.role === UserRole.ADMIN || actor.role === UserRole.MANAGER;
}

// A 24buy7 (parent) ADMIN has master scope. Only the Director may grant or manage that access.
function isParentAdmin(organization: { isParent: boolean }, role: UserRole): boolean {
  return organization.isParent && role === UserRole.ADMIN;
}

const NO_DIRECTORS = 'Director accounts are created by the system setup, not in the app';
const DIRECTOR_ONLY = 'Only the Director can grant or manage 24buy7 Admin access';

export function assertCanCreateUser(
  actor: ScopeActor,
  targetOrg: { id: string; isParent: boolean },
  role: UserRole,
): void {
  if (role === UserRole.DIRECTOR) {
    throw new ForbiddenException(NO_DIRECTORS);
  }
  if (isParentAdmin(targetOrg, role)) {
    if (!isDirector(actor)) {
      throw new ForbiddenException(DIRECTOR_ONLY);
    }
    return;
  }
  // Apart from 24buy7 Admin access, the Director is view-only.
  if (!canManageUsers(actor)) {
    throw new ForbiddenException('You cannot create users');
  }
  if (isMasterAdmin(actor)) {
    return;
  }
  if (targetOrg.id !== actor.organizationId) {
    throw new ForbiddenException('You cannot create a user outside your organization');
  }
}

export interface UserChanges {
  role?: UserRole;
  isActive?: boolean;
}

export function assertCanUpdateUser(
  actor: ScopeActor,
  target: ScopeActor,
  changes: UserChanges,
): void {
  // Everyone may change their own name and password, never their own role or status.
  if (target.id === actor.id) {
    if (changes.role !== undefined || changes.isActive !== undefined) {
      throw new ForbiddenException('You cannot change your own role or status');
    }
    return;
  }
  if (target.role === UserRole.DIRECTOR || changes.role === UserRole.DIRECTOR) {
    throw new ForbiddenException(NO_DIRECTORS);
  }
  const touchesParentAdmin =
    isParentAdmin(target.organization, target.role) ||
    (changes.role !== undefined && isParentAdmin(target.organization, changes.role));
  if (touchesParentAdmin) {
    if (!isDirector(actor)) {
      throw new ForbiddenException(DIRECTOR_ONLY);
    }
    return;
  }
  if (!canManageUsers(actor)) {
    throw new ForbiddenException('You cannot update users');
  }
  if (isMasterAdmin(actor)) {
    return;
  }
  if (target.organizationId !== actor.organizationId) {
    throw new ForbiddenException('You cannot update a user outside your organization');
  }
}

export function assertCanManageAssignments(
  actor: ScopeActor,
  refillerOrganizationId: string,
  machineOrganizationId: string,
): void {
  if (!canManageUsers(actor)) {
    throw new ForbiddenException('You cannot manage refiller assignments');
  }
  if (refillerOrganizationId !== machineOrganizationId) {
    throw new ForbiddenException('Refiller and machine must belong to the same organization');
  }
  if (isMasterAdmin(actor)) {
    return;
  }
  if (refillerOrganizationId !== actor.organizationId) {
    throw new ForbiddenException('You cannot manage assignments outside your organization');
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

