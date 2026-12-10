import { ScopeActor, isDirector, isMaster } from '../common/scope';
import { UserRole } from '../users/user-role';
import { TicketStatus } from './ticket-enums';

export type SeeAllScope = 'ALL_ORGANIZATIONS' | 'OWN_ORGANIZATION' | 'NONE';

export type TicketAction = 'start' | 'wait' | 'resume' | 'resolve';

// The Director always sees everything. Refillers never get "see all", even if listed.
export function canSeeAllTickets(actor: ScopeActor, seeAllRoles: readonly UserRole[]): boolean {
  if (isDirector(actor)) {
    return true;
  }
  if (actor.role === UserRole.REFILLER) {
    return false;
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

export function allowedActions(
  actor: { id: string },
  ticket: { ownerId: string; status: TicketStatus },
  hasPendingTransfer: boolean,
): TicketAction[] {
  if (!isOwner(actor, ticket)) {
    return [];
  }
  const canResolve: TicketAction[] = hasPendingTransfer ? [] : ['resolve'];
  switch (ticket.status) {
    case TicketStatus.OPEN:
      return ['start', ...canResolve];
    case TicketStatus.IN_PROGRESS:
      return ['wait', ...canResolve];
    case TicketStatus.WAITING:
      return ['resume', ...canResolve];
    default:
      return [];
  }
}
