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

export interface CreateOrganizationInput {
  name: string;
  firstAdmin: { fullName: string; email: string; password: string };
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
  isCustomerSupport: boolean;
  approverTitle: ApproverTitle | null;
  organization: OrgRef;
  reportingPersons: Array<{ id: string; fullName: string }>;
}

export interface HierarchyUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  approverTitle: ApproverTitle | null;
  isCustomerSupport: boolean;
  reportingPersons: Array<{ id: string; fullName: string }>;
}

export interface AuthResponse {
  accessToken: string;
  user: PublicUser;
}

export type ApproverTitle = 'OPERATIONS_HEAD' | 'FINANCE_HEAD';

export interface CreateUserInput {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  organizationId?: string;
  isCustomerSupport?: boolean;
  approverTitle?: ApproverTitle;
  reportingPersonIds?: string[];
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


export interface UpdateUserInput {
  fullName?: string;
  role?: UserRole;
  email?: string;
  organizationId?: string;
  isActive?: boolean;
  isCustomerSupport?: boolean;
  approverTitle?: ApproverTitle | null;
  reportingPersonIds?: string[];
  password?: string;
  currentPassword?: string;
}

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING' | 'RESOLVED';
export type WaitingReason = 'PART' | 'CLIENT_OR_PARTNER' | 'APPROVAL' | 'OTHER_TEAM';
export type TicketView = 'mine' | 'incoming' | 'all';
export type TicketAction =
  | 'start'
  | 'wait'
  | 'resume'
  | 'resolve'
  | 'transfer'
  | 'withdraw'
  | 'accept'
  | 'reject'
  | 'comment'
  | 'reopen'
  | 'requestApproval'
  | 'recordVerbal';

export interface TicketPerson {
  id: string;
  fullName: string;
}

export interface TicketPersonWithRole extends TicketPerson {
  role: UserRole;
}

export interface TicketPersonDetail extends TicketPersonWithRole {
  organization: { id: string; name: string };
}

export type TicketTeam = 'CUSTOMER_SUPPORT' | 'ORG_MANAGEMENT';
export type TicketType = 'MACHINE' | 'GENERAL';

export interface PendingTransfer {
  id: string;
  fromUser: TicketPersonWithRole;
  /** null when the transfer is addressed to a team (see toTeam). */
  toUser: TicketPersonWithRole | null;
  toTeam: TicketTeam | null;
  isEscalation: boolean;
  note: string | null;
  createdAt: string;
}

export interface TicketListItem {
  id: string;
  number: string;
  title: string;
  status: TicketStatus;
  waitingReason: WaitingReason | null;
  type: TicketType;
  machineCode: string | null;
  posIds: string[];
  organization: { id: string; name: string };
  owner: TicketPerson;
  createdBy: TicketPerson;
  pendingTransfer: PendingTransfer | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketComment {
  id: string;
  body: string;
  createdAt: string;
  author: TicketPersonWithRole;
  fromDirector: boolean;
}

export type TransferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN';

export interface TicketTransfer {
  id: string;
  fromUser: TicketPersonWithRole;
  toUser: TicketPersonWithRole | null;
  toTeam: TicketTeam | null;
  isEscalation: boolean;
  note: string | null;
  status: TransferStatus;
  responseReason: string | null;
  createdAt: string;
  respondedAt: string | null;
}

export interface TicketEvent {
  id: string;
  type: string;
  details: Record<string, unknown> | null;
  createdAt: string;
  actor: TicketPerson & { role?: UserRole };
}

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type ApprovalActionType = 'REQUESTED' | 'FORWARDED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'VERBAL_RECORDED';

export interface ApprovalStep {
  id: string;
  action: ApprovalActionType;
  actor: TicketPerson;
  toUser: TicketPerson | null;
  note: string | null;
  createdAt: string;
}

export interface Approval {
  id: string;
  status: ApprovalStatus;
  description: string;
  amount: number | null;
  isVerbal: boolean;
  requestedBy: TicketPerson;
  currentApprover: TicketPerson;
  decidedBy: TicketPerson | null;
  decisionReason: string | null;
  createdAt: string;
  decidedAt: string | null;
  steps: ApprovalStep[];
  canAnswer: boolean;
  canCancel: boolean;
  forwardTargets: TicketPerson[];
}

export interface ApprovalListItem {
  id: string;
  ticket: { id: string; number: string; title: string };
  description: string;
  amount: number | null;
  status: ApprovalStatus;
  isVerbal: boolean;
  requestedBy: TicketPerson;
  currentApprover: TicketPerson;
  createdAt: string;
  decidedAt: string | null;
}

export type ApprovalView = 'waiting' | 'sent' | 'decided';

export interface RequestApprovalInput {
  approverId: string;
  description: string;
  amount?: number;
}

export interface TicketDetail extends Omit<TicketListItem, 'owner' | 'createdBy'> {
  description: string;
  waitingNote: string | null;
  outcome: string | null;
  resolvedAt: string | null;
  customerName: string | null;
  customerPhone: string | null;
  owner: TicketPersonDetail;
  createdBy: TicketPersonDetail;
  resolvedBy: TicketPersonDetail | null;
  comments: TicketComment[];
  transfers: TicketTransfer[];
  events: TicketEvent[];
  allowedActions: TicketAction[];
  // Who the owner may escalate to (their reporting persons); empty when escalation is not possible.
  escalationTargets: Array<{ id: string; fullName: string }>;
  // Approval requests (oldest first) and who the owner may ask for one now.
  approvals: Approval[];
  approvalTargets: Array<{ id: string; fullName: string }>;
}

export interface TicketListParams extends PageParams {
  view: TicketView;
  status?: TicketStatus;
  type?: TicketType;
  search?: string;
  organizationId?: string;
}

export interface CreateTicketInput {
  type: TicketType;
  title: string;
  description: string;
  machineCode?: string;
  posIds?: string[];
  customerName?: string;
  customerPhone?: string;
  organizationId?: string;
}

export interface TransferCandidate {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  organization: { id: string; name: string; isParent: boolean };
}

export interface TransferInput {
  toUserId: string;
  note?: string;
  isEscalation: boolean;
}

export interface TicketVisibilitySetting {
  roles: UserRole[];
  updatedAt: string | null;
  updatedBy: TicketPerson | null;
}

export interface NotPickedUpThresholdSetting {
  hours: number;
  updatedAt: string | null;
  updatedBy: TicketPerson | null;
}

export interface OverviewTransferRow {
  ticketId: string;
  number: string;
  title: string;
  organization: { id: string; name: string };
  from: { id: string; fullName: string };
  to: string;
  createdAt: string;
  workingHoursWaited: number;
}

export interface Overview {
  generatedAt: string;
  organizationId: string | null;
  thresholdHours: number;
  byStatus: {
    open: number;
    inProgress: number;
    waiting: number;
    waitingByReason: Record<WaitingReason, number>;
  };
  byOrganization: Array<{
    organizationId: string;
    name: string;
    open: number;
    inProgress: number;
    waiting: number;
    total: number;
  }>;
  pendingEscalations: OverviewTransferRow[];
  notPickedUp: OverviewTransferRow[];
  oldestOpen: Array<{
    ticketId: string;
    number: string;
    title: string;
    organization: { id: string; name: string };
    owner: { id: string; fullName: string };
    status: TicketStatus;
    createdAt: string;
    ageDays: number;
  }>;
  approvalsWaiting: Array<{
    requestId: string;
    ticketId: string;
    number: string;
    title: string;
    organization: { id: string; name: string };
    description: string;
    amount: number | null;
    requestedBy: { id: string; fullName: string };
    createdAt: string;
    workingHoursWaited: number;
  }>;
}
