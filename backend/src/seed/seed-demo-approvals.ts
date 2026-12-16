import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { ApprovalAction, ApprovalStatus } from '../approvals/approval-enums';
import { ApprovalRequest } from '../approvals/approval-request.entity';
import { ApprovalStep } from '../approvals/approval-step.entity';
import { Organization } from '../organizations/organization.entity';
import { TicketCounter } from '../tickets/ticket-counter.entity';
import { TicketEventType, TicketStatus, TicketType, WaitingReason } from '../tickets/ticket-enums';
import { TicketEvent } from '../tickets/ticket-event.entity';
import { TicketParticipant } from '../tickets/ticket-participant.entity';
import { Ticket } from '../tickets/ticket.entity';
import { User } from '../users/user.entity';

const HOUR_MS = 60 * 60 * 1000;

const hoursAgo = (hours: number): Date => new Date(Date.now() - hours * HOUR_MS);

async function insertParticipant(manager: EntityManager, ticketId: string, userId: string): Promise<void> {
  await manager.createQueryBuilder().insert().into(TicketParticipant).values({ ticketId, userId }).orIgnore().execute();
}

// Two demo approvals on 24buy7 tickets, built from the demo reporting chain: Sam Staff asks Omkar Ops.
// One is still waiting; the other was sent up to the Super Admin and approved. Skips if any approval exists.
export async function seedDemoApprovals(dataSource: DataSource): Promise<number> {
  return dataSource.transaction(async (manager) => {
    if (await manager.exists(ApprovalRequest)) {
      return 0;
    }
    const byEmail = async (email: string): Promise<User | null> =>
      manager.findOne(User, { where: { email }, relations: { reportingPersons: true } });
    const [sam, ops, admin, parent] = await Promise.all([
      byEmail('staff@24buy7.test'),
      byEmail('ops@24buy7.test'),
      byEmail('admin@24buy7.test'),
      manager.findOne(Organization, { where: { isParent: true } }),
    ]);
    if (!sam || !ops || !admin || !parent) {
      return 0;
    }
    // Sam asks Omkar Ops, and Ops reports to the Super Admin; add those links if an older seed left them out.
    for (const [userId, personId] of [
      [sam.id, ops.id],
      [ops.id, admin.id],
    ]) {
      await manager.query('INSERT IGNORE INTO user_reporting_persons (user_id, reporting_person_id) VALUES (?, ?)', [
        userId,
        personId,
      ]);
    }
    const counter = await manager
      .createQueryBuilder(TicketCounter, 'counter')
      .setLock('pessimistic_write')
      .where('counter.name = :name', { name: 'ticket' })
      .getOneOrFail();
    let next = counter.nextValue;

    const specs = [
      {
        title: 'Replace the coin mechanism on machine 30089',
        description: 'The coin acceptor keeps jamming. A new unit needs approval before ordering.',
        machineCode: '30089',
        asked: 'Approval to buy a new coin acceptor unit.',
        amount: 8000,
        askedAt: hoursAgo(6),
        forwardedAt: null as Date | null,
        decidedAt: null as Date | null,
      },
      {
        title: 'Technician visit outside the service area for 30090',
        description: 'The BKC machine needs a technician from a partner company.',
        machineCode: '30090',
        asked: 'Approval for a partner technician visit.',
        amount: 3500.5,
        askedAt: hoursAgo(30),
        forwardedAt: hoursAgo(28),
        decidedAt: hoursAgo(26),
      },
    ];

    for (const spec of specs) {
      const ticketId = randomUUID();
      const requestId = randomUUID();
      const decided = spec.decidedAt !== null;
      await manager.insert(Ticket, {
        id: ticketId,
        number: `SD-${String(next).padStart(6, '0')}`,
        organizationId: parent.id,
        title: spec.title,
        description: spec.description,
        type: TicketType.MACHINE,
        machineCode: spec.machineCode,
        status: TicketStatus.WAITING,
        waitingReason: WaitingReason.APPROVAL,
        createdById: sam.id,
        ownerId: sam.id,
        createdAt: hoursAgo(40),
        updatedAt: spec.askedAt,
      });
      next += 1;
      await insertParticipant(manager, ticketId, sam.id);
      await insertParticipant(manager, ticketId, ops.id);
      await manager.insert(ApprovalRequest, {
        id: requestId,
        ticketId,
        requestedById: sam.id,
        currentApproverId: decided ? admin.id : ops.id,
        description: spec.asked,
        amount: spec.amount,
        status: decided ? ApprovalStatus.APPROVED : ApprovalStatus.PENDING,
        decidedById: decided ? admin.id : null,
        decisionReason: decided ? 'Approved. Keep the invoice for finance.' : null,
        createdAt: spec.askedAt,
        decidedAt: spec.decidedAt,
      });
      const steps: Array<[string, ApprovalAction, string | null, string, Date]> = [
        [sam.id, ApprovalAction.REQUESTED, ops.id, spec.asked, spec.askedAt],
      ];
      if (spec.forwardedAt && spec.decidedAt) {
        steps.push([ops.id, ApprovalAction.FORWARDED, admin.id, 'Above my limit, please decide.', spec.forwardedAt]);
        steps.push([admin.id, ApprovalAction.APPROVED, null, 'Approved. Keep the invoice for finance.', spec.decidedAt]);
        await insertParticipant(manager, ticketId, admin.id);
      }
      for (const [actorId, action, toUserId, note, createdAt] of steps) {
        await manager.insert(ApprovalStep, { requestId, actorId, action, toUserId, note, createdAt });
      }
      const events: Array<[string, TicketEventType, Record<string, unknown>, Date]> = [
        [sam.id, TicketEventType.CREATED, { type: TicketType.MACHINE }, hoursAgo(40)],
        [sam.id, TicketEventType.WAITING, { reason: WaitingReason.APPROVAL, note: null }, spec.askedAt],
        [
          sam.id,
          TicketEventType.APPROVAL_REQUESTED,
          { requestId, toUserId: ops.id, toUserName: ops.fullName, description: spec.asked, amount: spec.amount },
          spec.askedAt,
        ],
      ];
      if (spec.forwardedAt && spec.decidedAt) {
        events.push([
          ops.id,
          TicketEventType.APPROVAL_FORWARDED,
          { requestId, toUserId: admin.id, toUserName: admin.fullName, note: 'Above my limit, please decide.' },
          spec.forwardedAt,
        ]);
        events.push([
          admin.id,
          TicketEventType.APPROVAL_APPROVED,
          { requestId, reason: 'Approved. Keep the invoice for finance.' },
          spec.decidedAt,
        ]);
      }
      for (const [actorId, type, details, createdAt] of events) {
        await manager.save(manager.create(TicketEvent, { ticketId, actorId, type, details, createdAt }));
      }
    }
    await manager.update(TicketCounter, { name: 'ticket' }, { nextValue: next });
    return specs.length;
  });
}
