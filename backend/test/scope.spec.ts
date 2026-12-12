import { ForbiddenException } from '@nestjs/common';
import { assertCanCreateUser, ScopeActor } from '../src/common/scope';
import { UserRole } from '../src/users/user-role';

const actor = (role: UserRole, orgId: string, isParent: boolean): ScopeActor => ({
  id: `${role}-${orgId}`,
  role,
  organizationId: orgId,
  organization: { id: orgId, isParent },
});

describe('scope rules', () => {
  const superAdmin = actor(UserRole.ADMIN, 'p', true);
  const manager = actor(UserRole.MANAGER, 'g', false);

  it('only the Director may grant Super Admin; nobody may create a Director', () => {
    const parent = { id: 'p', isParent: true };
    const director = actor(UserRole.DIRECTOR, 'p', true);
    expect(() => assertCanCreateUser(director, parent, UserRole.ADMIN)).not.toThrow();
    expect(() => assertCanCreateUser(superAdmin, parent, UserRole.ADMIN)).toThrow(ForbiddenException);
    expect(() => assertCanCreateUser(actor(UserRole.MANAGER, 'p', true), parent, UserRole.ADMIN)).toThrow(
      ForbiddenException,
    );
    expect(() => assertCanCreateUser(director, parent, UserRole.DIRECTOR)).toThrow(ForbiddenException);
    expect(() => assertCanCreateUser(superAdmin, parent, UserRole.DIRECTOR)).toThrow(ForbiddenException);
  });
});
