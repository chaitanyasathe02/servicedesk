import { User } from '../users/user.entity';
import { ApproverTitle } from '../users/approver-title';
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
  approverTitle: ApproverTitle | null;
  organization: PublicOrganization;
  reportingPersons: Array<{ id: string; fullName: string }>;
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
    approverTitle: user.approverTitle,
    organization: toPublicOrganization(user.organization),
    reportingPersons: toReportingPersons(user.reportingPersons),
  };
}

export function toReportingPersons(people: User[] | undefined): Array<{ id: string; fullName: string }> {
  return [...(people ?? [])]
    .sort((a, b) => a.fullName.localeCompare(b.fullName) || a.id.localeCompare(b.id))
    .map((p) => ({ id: p.id, fullName: p.fullName }));
}
