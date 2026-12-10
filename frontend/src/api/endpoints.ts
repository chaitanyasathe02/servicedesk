import { refreshSession, request, setAccessToken } from './client';
import type {
  Assignment,
  AssignmentFilters,
  AuthResponse,
  CreateUserInput,
  Machine,
  MachineOrder,
  Organization,
  PageParams,
  Paginated,
  PublicUser,
  UpdateUserInput,
  UserRole,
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

export function getOrganization(id: string): Promise<Organization> {
  return request<Organization>(`/organizations/${encodeURIComponent(id)}`);
}

export function listUsers(
  params: { organizationId?: string; role?: UserRole } & PageParams = {},
): Promise<Paginated<PublicUser>> {
  return request<Paginated<PublicUser>>(`/users${toQuery(params)}`);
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

export function listAssignments(filters: AssignmentFilters = {}): Promise<Paginated<Assignment>> {
  const { includeEnded, ...rest } = filters;
  return request<Paginated<Assignment>>(
    `/assignments${toQuery({ ...rest, includeEnded: includeEnded ? true : undefined })}`,
  );
}

export function createAssignment(refillerId: string, machineCode: string): Promise<Assignment> {
  return request<Assignment>('/assignments', {
    method: 'POST',
    body: JSON.stringify({ refillerId, machineCode }),
  });
}

export function endAssignment(id: string): Promise<Assignment> {
  return request<Assignment>(`/assignments/${encodeURIComponent(id)}/end`, { method: 'POST' });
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