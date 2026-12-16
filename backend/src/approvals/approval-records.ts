import { DataSource, EntityManager } from 'typeorm';
import { TicketEvent } from '../tickets/ticket-event.entity';
import { TicketEventType } from '../tickets/ticket-enums';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import { ApprovalAction, ApprovalStatus } from './approval-enums';
import { ApprovalRequest } from './approval-request.entity';
import { ApprovalStep } from './approval-step.entity';

export interface ApprovalPerson {
  id: string;
  fullName: string;
}

export interface ApprovalStepView {
  id: string;
  action: ApprovalAction;
  actor: ApprovalPerson;
  toUser: ApprovalPerson | null;
  note: string | null;
  createdAt: Date;
}

export interface ApprovalView {
  id: string;
  status: ApprovalStatus;
  description: string;
  amount: number | null;
  isVerbal: boolean;
  requestedBy: ApprovalPerson;
  currentApprover: ApprovalPerson;
  decidedBy: ApprovalPerson | null;
  decisionReason: string | null;
  createdAt: Date;
  decidedAt: Date | null;
  steps: ApprovalStepView[];
  // What the viewer may do with this request.
  canAnswer: boolean;
  canCancel: boolean;
  // The current approver's own active reporting persons (who it can be sent up to).
  forwardTargets: ApprovalPerson[];
}

const person = (user: User): ApprovalPerson => ({ id: user.id, fullName: user.fullName });

// Active, non-refiller reporting persons of a user, by name. The shared list for escalation and approval.
export function activeReportingPersons(user: User): ApprovalPerson[] {
  return (user.reportingPersons ?? [])
    .filter((p) => p.isActive && p.role !== UserRole.REFILLER)
    .map(person)
    .sort((a, b) => a.fullName.localeCompare(b.fullName) || a.id.localeCompare(b.id));
}

export async function hasOpenRequest(manager: EntityManager, ticketId: string): Promise<boolean> {
  return (await countOpenRequests(manager, ticketId)) > 0;
}

export async function addApprovalStep(
  manager: EntityManager,
  requestId: string,
  actorId: string,
  action: ApprovalAction,
  toUserId: string | null,
  note: string | null,
): Promise<void> {
  await manager.insert(ApprovalStep, { requestId, actorId, action, toUserId, note });
}

export async function addApprovalEvent(
  manager: EntityManager,
  ticketId: string,
  actorId: string,
  type: TicketEventType,
  details: Record<string, unknown>,
): Promise<void> {
  await manager.save(manager.create(TicketEvent, { ticketId, actorId, type, details }));
}

// Cancels one open request (the owner withdrew it, or the ticket was resolved). The caller holds its row lock.
export async function cancelRequest(
  manager: EntityManager,
  request: ApprovalRequest,
  actorId: string,
  reason: string,
): Promise<void> {
  await manager.update(ApprovalRequest, request.id, {
    status: ApprovalStatus.CANCELLED,
    decidedById: actorId,
    decisionReason: reason,
    decidedAt: new Date(),
  });
  await addApprovalStep(manager, request.id, actorId, ApprovalAction.CANCELLED, null, reason);
  await addApprovalEvent(manager, request.ticketId, actorId, TicketEventType.APPROVAL_CANCELLED, {
    requestId: request.id,
    reason,
  });
}

// Cancels every open request on the ticket (it was resolved). Same transaction as the caller.
export async function cancelOpenRequests(
  manager: EntityManager,
  ticketId: string,
  actorId: string,
  reason: string,
): Promise<number> {
  const open = await manager.find(ApprovalRequest, {
    where: { ticketId, status: ApprovalStatus.PENDING },
    order: { createdAt: 'ASC', id: 'ASC' },
    lock: { mode: 'pessimistic_write' },
  });
  for (const request of open) {
    await cancelRequest(manager, request, actorId, reason);
  }
  return open.length;
}

// How many requests are open on the ticket (a locking read, so it sees the latest committed rows).
export async function countOpenRequests(manager: EntityManager, ticketId: string): Promise<number> {
  const open = await manager.find(ApprovalRequest, {
    where: { ticketId, status: ApprovalStatus.PENDING },
    select: { id: true },
    lock: { mode: 'pessimistic_read' },
  });
  return open.length;
}

// Every request on a ticket, oldest first, with its steps and what the viewer may do.
export async function loadApprovalViews(
  dataSource: DataSource,
  ticketId: string,
  actor: User,
  ticketOwnerId: string,
): Promise<ApprovalView[]> {
  const requests = await dataSource.getRepository(ApprovalRequest).find({
    where: { ticketId },
    relations: { requestedBy: true, currentApprover: true, decidedBy: true },
    order: { createdAt: 'ASC', id: 'ASC' },
  });
  if (requests.length === 0) {
    return [];
  }
  const steps = await dataSource
    .getRepository(ApprovalStep)
    .createQueryBuilder('step')
    .innerJoinAndSelect('step.actor', 'actor')
    .leftJoinAndSelect('step.toUser', 'toUser')
    .where('step.requestId IN (:...ids)', { ids: requests.map((r) => r.id) })
    .orderBy('step.id', 'ASC')
    .getMany();
  const forwardTargets = activeReportingPersons(actor);
  return requests.map((r): ApprovalView => {
    const pending = r.status === ApprovalStatus.PENDING;
    const canAnswer = pending && r.currentApproverId === actor.id && actor.role !== UserRole.REFILLER;
    return {
      id: r.id,
      status: r.status,
      description: r.description,
      amount: r.amount,
      isVerbal: r.isVerbal,
      requestedBy: person(r.requestedBy),
      currentApprover: person(r.currentApprover),
      decidedBy: r.decidedBy ? person(r.decidedBy) : null,
      decisionReason: r.decisionReason,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
      steps: steps
        .filter((s) => s.requestId === r.id)
        .map((s) => ({
          id: s.id,
          action: s.action,
          actor: person(s.actor),
          toUser: s.toUser ? person(s.toUser) : null,
          note: s.note,
          createdAt: s.createdAt,
        })),
      canAnswer,
      canCancel: pending && ticketOwnerId === actor.id && actor.role !== UserRole.REFILLER,
      forwardTargets: canAnswer ? forwardTargets.filter((p) => p.id !== r.requestedById) : [],
    };
  });
}
