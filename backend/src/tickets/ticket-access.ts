import { ScopeActor, isDirector, isMaster, isSuperAdmin } from '../common/scope';
import { UserRole } from '../users/user-role';
import { TicketStatus, TransferTeam } from './ticket-enums';

export type SeeAllScope = 'ALL_ORGANIZATIONS' | 'OWN_ORGANIZATION' | 'NONE';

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
  | 'reopen';

export interface PendingTransferRef {
  fromUserId: string;
  toUserId: string | null;
  toTeam: TransferTeam | null;
}

// A person who may receive a ticket (the fields the rules need).
export interface TransferParty extends ScopeActor {
  isActive: boolean;
}

// Seniority for escalation: staff and refiller 1, manager and client-org admin 2, Super Admin 3, Director 4.
export function rankOf(user: ScopeActor): number {
  if (isDirector(user)) {
    return 4;
  }
  if (isSuperAdmin(user)) {
    return 3;
  }
  if (user.role === UserRole.MANAGER || user.role === UserRole.ADMIN) {
    return 2;
  }
  return 1;
}

// Who belongs to a team for a given ticket: Customer Support is the flagged 24buy7 staff; organization
// management is the active ADMIN and MANAGER users of the ticket's own organization (never other organizations).
export function isTeamMember(
  actor: ScopeActor & { isCustomerSupport?: boolean; isActive?: boolean },
  team: TransferTeam,
  ticket: { organizationId: string },
): boolean {
  if (!actor.isActive) {
    return false;
  }
  // The Super Admin can pick up any team's ticket (decided 2026-12-12).
  if (isSuperAdmin(actor)) {
    return true;
  }
  if (team === TransferTeam.CUSTOMER_SUPPORT) {
    return actor.isCustomerSupport === true;
  }
  return (
    (actor.role === UserRole.ADMIN || actor.role === UserRole.MANAGER) &&
    actor.organizationId === ticket.organizationId
  );
}

export type TransferTargetProblem = 'CANNOT_RECEIVE' | 'NOT_MORE_SENIOR';

// The one rule for who a ticket may be sent to; used by the transfer endpoint and the candidate list.
export function transferTargetProblem(
  actor: ScopeActor,
  target: TransferParty,
  ticketOrganizationId: string,
  isEscalation: boolean,
): TransferTargetProblem | null {
  const inScope = target.organizationId === ticketOrganizationId || target.organization.isParent;
  const blockedRole = target.role === UserRole.REFILLER || (target.role === UserRole.DIRECTOR && !isEscalation);
  if (!target.isActive || target.id === actor.id || !inScope || blockedRole) {
    return 'CANNOT_RECEIVE';
  }
  if (isEscalation && rankOf(target) <= rankOf(actor)) {
    return 'NOT_MORE_SENIOR';
  }
  return null;
}

export type ReopenRight = 'RESOLVER' | 'OVERRIDE';

// The one rule for who may reopen a resolved ticket: the person who resolved it, or an admin override
// (Super Admin anywhere, or an ADMIN/MANAGER of the ticket's own organization). The Director cannot override.
export function reopenRight(
  actor: ScopeActor,
  ticket: { organizationId: string; resolvedById: string | null },
): ReopenRight | null {
  if (ticket.resolvedById === actor.id) {
    return 'RESOLVER';
  }
  if (isSuperAdmin(actor)) {
    return 'OVERRIDE';
  }
  const isAdminOrManager = actor.role === UserRole.ADMIN || actor.role === UserRole.MANAGER;
  return isAdminOrManager && actor.organizationId === ticket.organizationId ? 'OVERRIDE' : null;
}

// Anyone who can see the ticket (the only people who get a detail) may comment, so 'comment' is always listed.
export function allowedActions(
  actor: ScopeActor & { isCustomerSupport?: boolean; isActive?: boolean },
  ticket: { ownerId: string; status: TicketStatus; organizationId: string; resolvedById: string | null },
  pending: PendingTransferRef | null,
): TicketAction[] {
  if (actor.role === UserRole.REFILLER) {
    return ['comment'];
  }
  if (pending?.toTeam) {
    // A team transfer is waiting: the sender may only comment; team members may accept (never reject or send back).
    return isTeamMember(actor, pending.toTeam, ticket) ? ['accept', 'comment'] : ['comment'];
  }
  const actions: TicketAction[] = [];
  if (isOwner(actor, ticket)) {
    const canResolve: TicketAction[] = pending ? [] : ['resolve'];
    switch (ticket.status) {
      case TicketStatus.OPEN:
        actions.push('start', ...canResolve);
        break;
      case TicketStatus.IN_PROGRESS:
        actions.push('wait', ...canResolve);
        break;
      case TicketStatus.WAITING:
        actions.push('resume', ...canResolve);
        break;
      default:
        break;
    }
    if (!pending && ticket.status !== TicketStatus.RESOLVED) {
      actions.push('transfer');
    }
  }
  if (pending && isOwner(actor, ticket)) {
    actions.push('withdraw');
  }
  if (pending && pending.toUserId === actor.id) {
    actions.push('accept', 'reject');
  }
  if (ticket.status === TicketStatus.RESOLVED && reopenRight(actor, ticket)) {
    actions.push('reopen');
  }
  actions.push('comment');
  return actions;
}


// The Director always sees everything. Refillers never get "see all", even if listed.
// In a client company everyone else (ADMIN, MANAGER, STAFF) sees all of that company's tickets (decided
// 2026-12-14); the visibility setting (`seeAllRoles`) applies to 24buy7 only.
export function canSeeAllTickets(actor: ScopeActor, seeAllRoles: readonly UserRole[]): boolean {
  if (isDirector(actor)) {
    return true;
  }
  if (actor.role === UserRole.REFILLER) {
    return false;
  }
  if (!actor.organization.isParent) {
    return true;
  }
  return seeAllRoles.includes(actor.role);
}

export function seeAllScope(actor: ScopeActor, seeAllRoles: readonly UserRole[]): SeeAllScope {
  if (!canSeeAllTickets(actor, seeAllRoles)) {
    return 'NONE';
  }
  return isDirector(actor) || isMaster(actor) ? 'ALL_ORGANIZATIONS' : 'OWN_ORGANIZATION';
}

export function isOwner(actor: { id: string }, ticket: { ownerId: string }): boolean {
  return actor.id === ticket.ownerId;
}

