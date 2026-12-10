export type UserRole = 'DIRECTOR' | 'ADMIN' | 'MANAGER' | 'STAFF' | 'REFILLER';

export interface OrgAdmin {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
}

export interface OrgRef {
  id: string;
  name: string;
  isParent: boolean;
}

export interface Organization extends OrgRef {
  mainAdmin: OrgAdmin | null;
  admins: OrgAdmin[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PageParams {
  page?: number;
  pageSize?: number;
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  organization: OrgRef;
}

export interface AuthResponse {
  accessToken: string;
  user: PublicUser;
}

export interface CreateUserInput {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  organizationId?: string;
}

export interface Machine {
  machineCode: string;
  displayName: string;
  location: string;
  organizationId: string;
}

export interface MachineOrder {
  orderId: string;
  machineCode: string;
  productName: string;
  amount: number;
  status: string;
  createdAt: string;
}

export interface Assignment {
  id: string;
  refillerId: string;
  refillerName: string;
  refillerEmail: string;
  organizationId: string;
  machineCode: string;
  assignedAt: string;
  endedAt: string | null;
  assignedBy: string;
}

export interface AssignmentFilters extends PageParams {
  organizationId?: string;
  refillerId?: string;
  machineCode?: string;
  includeEnded?: boolean;
}


export interface UpdateUserInput {
  fullName?: string;
  role?: UserRole;
  isActive?: boolean;
  password?: string;
  currentPassword?: string;
}