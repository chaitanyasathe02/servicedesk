import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';

export interface PublicOrganization {
  id: string;
  name: string;
  isParent: boolean;
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  isCustomerSupport: boolean;
  organization: PublicOrganization;
}

export function toPublicOrganization(organization: {
  id: string;
  name: string;
  isParent: boolean;
}): PublicOrganization {
  return {
    id: organization.id,
    name: organization.name,
    isParent: organization.isParent,
  };
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    isCustomerSupport: user.isCustomerSupport,
    organization: toPublicOrganization(user.organization),
  };
}
