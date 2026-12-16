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
  | 'reopen'
  | 'requestApproval'
  | 'recordVerbal';

export interface PendingTransferRef {
  fromUserId: string;
  toUserId: string | null;
  toTeam: TransferTeam | null;
}

// A person who may receive a ticket (the fields the rules need).
export interface TransferParty extends ScopeActor {
  isActive: boolean;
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

export type TransferTargetProblem = 'CANNOT_RECEIVE' | 'NOT_YOUR_MANAGER' | 'NO_MANAGER';

// The one rule for who a ticket may be sent to; used by the transfer endpoint and the candidate list.
// An escalation may only go to one of the actor's reporting persons (set by the Super Admin; the owner picks one).
export function transferTargetProblem(
  actor: ScopeActor & { reportingPersons?: Array<{ id: string }> },
  target: TransferParty,
  ticketOrganizationId: string,
  isEscalation: boolean,
): TransferTargetProblem | null {
  const reportingIds = (actor.reportingPersons ?? []).map((p) => p.id);
  if (isEscalation && reportingIds.length === 0) {
    return 'NO_MANAGER';
  }
  const inScope = target.organizationId === ticketOrganizationId || target.organization.isParent;
  const blockedRole = target.role === UserRole.REFILLER || (target.role === UserRole.DIRECTOR && !isEscalation);
  if (!target.isActive || target.id === actor.id || !inScope || blockedRole) {
    return 'CANNOT_RECEIVE';
  }
  if (isEscalation && !reportingIds.includes(target.id)) {
    return 'NOT_YOUR_MANAGER';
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

// What the approval buttons need to know: an open request hides Transfer and Escalate; a request or a verbal
// record is only for 24buy7 tickets, and only if the owner has someone to ask.
export interface ApprovalContext {
  openRequest: boolean;
  ticketIsParentOrg: boolean;
  hasApprovalTargets: boolean;
}

const NO_APPROVAL_CONTEXT: ApprovalContext = { openRequest: false, ticketIsParentOrg: false, hasApprovalTargets: false };

// Anyone who can see the ticket (the only people who get a detail) may comment, so 'comment' is always listed.
export function allowedActions(
  actor: ScopeActor & { isCustomerSupport?: boolean; isActive?: boolean },
  ticket: { ownerId: string; status: TicketStatus; organizationId: string; resolvedById: string | null },
  pending: PendingTransferRef | null,
  approval: ApprovalContext = NO_APPROVAL_CONTEXT,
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
      if (!approval.openRequest) {
        actions.push('transfer');
      }
      if (approval.ticketIsParentOrg && approval.hasApprovalTargets) {
        actions.push('requestApproval', 'recordVerbal');
      }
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

