import { ForbiddenException } from '@nestjs/common';
import { assertCanCreateUser, assertCanManageAssignments, ScopeActor } from '../src/common/scope';
import { UserRole } from '../src/users/user-role';

const actor = (role: UserRole, orgId: string, isParent: boolean): ScopeActor => ({
  id: `${role}-${orgId}`,
  role,
  organizationId: orgId,
  organization: { id: orgId, isParent },
});

describe('scope rules', () => {
  const masterAdmin = actor(UserRole.ADMIN, 'p', true);
  const manager = actor(UserRole.MANAGER, 'g', false);

  it('manager cannot manage assignments in another org', () => {
    expect(() => assertCanManageAssignments(manager, 'p', 'p')).toThrow(ForbiddenException);
  });

  it('refiller and machine must share an org', () => {
    expect(() => assertCanManageAssignments(masterAdmin, 'p', 'g')).toThrow(ForbiddenException);
    expect(() => assertCanManageAssignments(manager, 'g', 'p')).toThrow(ForbiddenException);
  });

  it('manager and master admin can manage within scope', () => {
    expect(() => assertCanManageAssignments(manager, 'g', 'g')).not.toThrow();
    expect(() => assertCanManageAssignments(masterAdmin, 'g', 'g')).not.toThrow();
  });

  it('staff cannot manage assignments', () => {
    expect(() => assertCanManageAssignments(actor(UserRole.STAFF, 'g', false), 'g', 'g')).toThrow(
      ForbiddenException,
    );
  });

  it('only the Director may grant 24buy7 Admin; nobody may create a Director', () => {
    const parent = { id: 'p', isParent: true };
    const director = actor(UserRole.DIRECTOR, 'p', true);
    expect(() => assertCanCreateUser(director, parent, UserRole.ADMIN)).not.toThrow();
    expect(() => assertCanCreateUser(masterAdmin, parent, UserRole.ADMIN)).toThrow(ForbiddenException);
    expect(() => assertCanCreateUser(actor(UserRole.MANAGER, 'p', true), parent, UserRole.ADMIN)).toThrow(
      ForbiddenException,
    );
    expect(() => assertCanCreateUser(director, parent, UserRole.DIRECTOR)).toThrow(ForbiddenException);
    expect(() => assertCanCreateUser(masterAdmin, parent, UserRole.DIRECTOR)).toThrow(ForbiddenException);
  });
});
