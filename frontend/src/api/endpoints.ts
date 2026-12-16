import { refreshSession, request, setAccessToken } from './client';
import type {
  ApprovalListItem,
  ApprovalView,
  RequestApprovalInput,
  AuthResponse,
  CreateTicketInput,
  CreateUserInput,
  HierarchyUser,
  Machine,
  MachineOrder,
  NotPickedUpThresholdSetting,
  Overview,
  CreateOrganizationInput,
  Organization,
  PageParams,
  Paginated,
  PublicUser,
  TicketDetail,
  TicketListItem,
  TicketListParams,
  TicketVisibilitySetting,
  TransferCandidate,
  TransferInput,
  UpdateUserInput,
  UserRole,
  WaitingReason,
} from './types';

export async function login(email: string, password: string): Promise<PublicUser> {
  const data = await request<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setAccessToken(data.accessToken);
  return data.user;
}

export async function refresh(): Promise<PublicUser> {
  return (await refreshSession()).user;
}

export async function logout(): Promise<void> {
  try {
    await request<void>('/auth/logout', { method: 'POST' });
  } finally {
    setAccessToken(null);
  }
}

export function me(): Promise<PublicUser> {
  return request<PublicUser>('/auth/me');
}

function toQuery(params: object): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

export function listOrganizations(
  params: { search?: string } & PageParams = {},
): Promise<Paginated<Organization>> {
  return request<Paginated<Organization>>(`/organizations${toQuery(params)}`);
}

/** Super Admin only: a client organization and its first admin, created together. */
export function createOrganization(input: CreateOrganizationInput): Promise<Organization> {
  return request<Organization>('/organizations', { method: 'POST', body: JSON.stringify(input) });
}

export function getOrganization(id: string): Promise<Organization> {
  return request<Organization>(`/organizations/${encodeURIComponent(id)}`);
}

export function listUsers(
  params: { organizationId?: string; role?: UserRole } & PageParams = {},
): Promise<Paginated<PublicUser>> {
  return request<Paginated<PublicUser>>(`/users${toQuery(params)}`);
}

/** Super Admin only: everyone in the organization except refillers, with who they report to. */
export function getHierarchy(organizationId?: string): Promise<{ items: HierarchyUser[] }> {
  return request<{ items: HierarchyUser[] }>(`/users/hierarchy${toQuery({ organizationId })}`);
}

/** Super Admin only: replace the whole list of people a user reports to (empty to clear). */
export function setReportingPersons(userId: string, reportingPersonIds: string[]): Promise<PublicUser> {
  return request<PublicUser>(`/users/${encodeURIComponent(userId)}/reporting-persons`, {
    method: 'PUT',
    body: JSON.stringify({ reportingPersonIds }),
  });
}

export function createUser(input: CreateUserInput): Promise<PublicUser> {
  return request<PublicUser>('/users', { method: 'POST', body: JSON.stringify(input) });
}

export function listMachines(
  params: { organizationId?: string } & PageParams = {},
): Promise<Paginated<Machine>> {
  return request<Paginated<Machine>>(`/machines${toQuery(params)}`);
}

export function getMachine(code: string): Promise<Machine> {
  return request<Machine>(`/machines/${encodeURIComponent(code)}`);
}

export function listMachineOrders(code: string): Promise<MachineOrder[]> {
  return request<MachineOrder[]>(`/machines/${encodeURIComponent(code)}/orders`);
}

export function getUser(id: string): Promise<PublicUser> {
  return request<PublicUser>(`/users/${encodeURIComponent(id)}`);
}

export function updateUser(id: string, input: UpdateUserInput): Promise<PublicUser> {
  return request<PublicUser>(`/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function listTickets(params: TicketListParams): Promise<Paginated<TicketListItem>> {
  return request<Paginated<TicketListItem>>(`/tickets${toQuery(params)}`);
}

export function getIncomingCount(): Promise<{ count: number }> {
  return request<{ count: number }>('/tickets/incoming/count');
}

export function listApprovals(params: { view: ApprovalView } & PageParams): Promise<Paginated<ApprovalListItem>> {
  return request<Paginated<ApprovalListItem>>(`/approvals${toQuery(params)}`);
}

export function getApprovalsCount(): Promise<{ count: number }> {
  return request<{ count: number }>('/approvals/count');
}

export function requestApproval(ticketId: string, input: RequestApprovalInput): Promise<TicketDetail> {
  return postTicket(ticketId, '/approvals', input);
}

export function recordVerbalApproval(ticketId: string, approverId: string, note: string): Promise<TicketDetail> {
  return postTicket(ticketId, '/approvals/verbal', { approverId, note });
}

/** action: approve | reject (body: reason), forward (body: toUserId, note), cancel (body: reason). */
export function answerApproval(
  ticketId: string,
  requestId: string,
  action: 'approve' | 'reject' | 'forward' | 'cancel',
  body: { reason?: string; toUserId?: string; note?: string },
): Promise<TicketDetail> {
  return postTicket(ticketId, `/approvals/${encodeURIComponent(requestId)}/${action}`, body);
}

export function createTicket(input: CreateTicketInput): Promise<TicketDetail> {
  return request<TicketDetail>('/tickets', { method: 'POST', body: JSON.stringify(input) });
}

export function getTicket(id: string): Promise<TicketDetail> {
  return request<TicketDetail>(`/tickets/${encodeURIComponent(id)}`);
}

function ticketPath(id: string, suffix: string): string {
  return `/tickets/${encodeURIComponent(id)}${suffix}`;
}

function postTicket(id: string, suffix: string, body?: object): Promise<TicketDetail> {
  return request<TicketDetail>(ticketPath(id, suffix), {
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
  });
}

export function startTicket(id: string): Promise<TicketDetail> {
  return postTicket(id, '/start');
}

export function waitTicket(id: string, reason: WaitingReason, note?: string): Promise<TicketDetail> {
  return postTicket(id, '/wait', { reason, note });
}

export function resumeTicket(id: string): Promise<TicketDetail> {
  return postTicket(id, '/resume');
}

export function resolveTicket(id: string, outcome: string): Promise<TicketDetail> {
  return postTicket(id, '/resolve', { outcome });
}

export function reopenTicket(id: string, reason: string): Promise<TicketDetail> {
  return postTicket(id, '/reopen', { reason });
}

export function addComment(id: string, body: string): Promise<TicketDetail> {
  return postTicket(id, '/comments', { body });
}

export function createTransfer(id: string, input: TransferInput): Promise<TicketDetail> {
  return postTicket(id, '/transfers', input);
}

export function acceptTransfer(id: string, transferId: string): Promise<TicketDetail> {
  return postTicket(id, `/transfers/${encodeURIComponent(transferId)}/accept`);
}

export function rejectTransfer(id: string, transferId: string, reason: string): Promise<TicketDetail> {
  return postTicket(id, `/transfers/${encodeURIComponent(transferId)}/reject`, { reason });
}

export function withdrawTransfer(id: string, transferId: string): Promise<TicketDetail> {
  return postTicket(id, `/transfers/${encodeURIComponent(transferId)}/withdraw`);
}

export function listTransferCandidates(
  id: string,
  params: { search?: string; isEscalation: boolean },
): Promise<{ items: TransferCandidate[] }> {
  return request<{ items: TransferCandidate[] }>(
    ticketPath(id, `/transfer-candidates${toQuery(params)}`),
  );
}

export function getTicketVisibility(): Promise<TicketVisibilitySetting> {
  return request<TicketVisibilitySetting>('/settings/ticket-visibility');
}

export function getMyTicketVisibility(): Promise<{ canSeeAllTickets: boolean }> {
  return request<{ canSeeAllTickets: boolean }>('/settings/ticket-visibility/me');
}

export function updateTicketVisibility(roles: UserRole[]): Promise<TicketVisibilitySetting> {
  return request<TicketVisibilitySetting>('/settings/ticket-visibility', {
    method: 'PUT',
    body: JSON.stringify({ roles }),
  });
}

export function getNotPickedUpThreshold(): Promise<NotPickedUpThresholdSetting> {
  return request<NotPickedUpThresholdSetting>('/settings/not-picked-up-threshold');
}

export function updateNotPickedUpThreshold(hours: number): Promise<NotPickedUpThresholdSetting> {
  return request<NotPickedUpThresholdSetting>('/settings/not-picked-up-threshold', {
    method: 'PUT',
    body: JSON.stringify({ hours }),
  });
}

export function getOverview(organizationId?: string): Promise<Overview> {
  return request<Overview>(`/overview${toQuery({ organizationId })}`);
}
