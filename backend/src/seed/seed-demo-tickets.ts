import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { Ticket } from '../tickets/ticket.entity';
import { TicketComment } from '../tickets/ticket-comment.entity';
import { TicketCounter } from '../tickets/ticket-counter.entity';
import {
  TicketEventType,
  TicketStatus,
  TicketType,
  TransferStatus,
  TransferTeam,
  WaitingReason,
} from '../tickets/ticket-enums';
import { TicketEvent } from '../tickets/ticket-event.entity';
import { TicketPosId } from '../tickets/ticket-pos-id.entity';
import { TicketParticipant } from '../tickets/ticket-participant.entity';
import { TicketTransfer } from '../tickets/ticket-transfer.entity';
import { Organization } from '../organizations/organization.entity';
import { User } from '../users/user.entity';

const HOUR_MS = 60 * 60 * 1000;
const TICKET_COUNTER = 'ticket';

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * HOUR_MS);
}

function formatNumber(value: number): string {
  return `SD-${String(value).padStart(6, '0')}`;
}

type Details = Record<string, unknown> | null;

interface EventSpec {
  actor: string;
  type: TicketEventType;
  details: Details;
  at: Date;
}

interface TransferSpec {
  from: string;
  // A person, or a team (then `to` is ignored and the receiver is null while pending).
  to: string;
  team?: { team: TransferTeam; name: string };
  isEscalation: boolean;
  note: string | null;
  status: TransferStatus;
  responseReason?: string;
  requestedAt: Date;
  respondedAt?: Date;
}

interface CommentSpec {
  author: string;
  body: string;
  at: Date;
}

interface TicketSpec {
  org: string;
  title: string;
  description: string;
  type: TicketType;
  machineCode: string | null;
  posIds?: string[];
  customerName?: string;
  customerPhone?: string;
  createdBy: string;
  createdAt: Date;
  // Final state of the ticket row.
  owner: string;
  status: TicketStatus;
  waitingReason?: WaitingReason;
  waitingNote?: string;
  outcome?: string;
  resolvedBy?: string;
  resolvedAt?: Date;
  updatedAt: Date;
  // Extra steps after CREATED, in order.
  steps: Array<
    | { kind: 'event'; actor: string; type: TicketEventType; details: Details; at: Date }
    | { kind: 'transfer'; spec: TransferSpec }
    | { kind: 'comment'; spec: CommentSpec }
  >;
}

const STAFF = 'staff@24buy7.test';
const ADMIN = 'admin@24buy7.test';
const DIRECTOR = 'director@24buy7.test';
const G_STAFF = 'staff@grabbit.test';
const G_MANAGER = 'manager@grabbit.test';
const RAVI_G = 'ravi.refiller+1@example.com';

function buildSpecs(): TicketSpec[] {
  return [
    {
      org: '24buy7',
      title: 'Machine 30089 not accepting UPI payments',
      description: 'Customers at Andheri Station say the UPI QR does not load. Cash works fine.',
      type: TicketType.MACHINE,
      machineCode: '30089',
      posIds: ['POS-30089-A', 'POS-30089-B'],
      createdBy: STAFF,
      createdAt: hoursAgo(5),
      owner: STAFF,
      status: TicketStatus.OPEN,
      updatedAt: hoursAgo(5),
      steps: [],
    },
    {
      org: '24buy7',
      title: 'Spiral stuck on row C, chips not dropping',
      description: 'Row C spiral turns but the packet hangs. Customer was charged. Needs a site check.',
      type: TicketType.MACHINE,
      machineCode: '30090',
      posIds: ['POS-30090-A'],
      customerName: 'Rohit Patil',
      customerPhone: '+919820011122',
      createdBy: STAFF,
      createdAt: hoursAgo(30),
      owner: STAFF,
      status: TicketStatus.IN_PROGRESS,
      updatedAt: hoursAgo(26),
      steps: [{ kind: 'event', actor: STAFF, type: TicketEventType.STARTED, details: null, at: hoursAgo(26) }],
    },
    {
      org: '24buy7',
      title: 'Coin mechanism jammed at Powai Mall',
      description: 'Coin mech rejects all coins. Machine is set to cashless only until fixed.',
      type: TicketType.MACHINE,
      machineCode: '30091',
      createdBy: STAFF,
      createdAt: hoursAgo(52),
      owner: STAFF,
      status: TicketStatus.WAITING,
      waitingReason: WaitingReason.PART,
      waitingNote: 'Coin mech ordered',
      updatedAt: hoursAgo(40),
      steps: [
        { kind: 'event', actor: STAFF, type: TicketEventType.STARTED, details: null, at: hoursAgo(48) },
        {
          kind: 'event',
          actor: STAFF,
          type: TicketEventType.WAITING,
          details: { reason: WaitingReason.PART, note: 'Coin mech ordered' },
          at: hoursAgo(40),
        },
      ],
    },
    {
      org: '24buy7',
      title: 'Customer wants an invoice for a bulk order',
      description: 'A BKC office asked for a GST invoice for last month. Finance needs to confirm the details.',
      type: TicketType.GENERAL,
      machineCode: null,
      customerName: 'Priya Nair',
      customerPhone: '+919930044556',
      createdBy: STAFF,
      createdAt: hoursAgo(8),
      owner: STAFF,
      status: TicketStatus.OPEN,
      updatedAt: hoursAgo(7),
      steps: [
        {
          kind: 'transfer',
          spec: {
            from: STAFF,
            to: ADMIN,
            isEscalation: false,
            note: 'Needs admin access to the billing dashboard.',
            status: TransferStatus.PENDING,
            requestedAt: hoursAgo(7),
          },
        },
      ],
    },
    {
      org: '24buy7',
      title: 'Repeated refund complaints from BKC Office Tower',
      description: 'Three refund complaints this week for machine 30090. Customers say the drink did not drop.',
      type: TicketType.MACHINE,
      machineCode: '30090',
      createdBy: ADMIN,
      createdAt: hoursAgo(60),
      owner: ADMIN,
      status: TicketStatus.IN_PROGRESS,
      updatedAt: hoursAgo(3),
      steps: [
        { kind: 'event', actor: ADMIN, type: TicketEventType.STARTED, details: null, at: hoursAgo(58) },
        {
          kind: 'transfer',
          spec: {
            from: ADMIN,
            to: DIRECTOR,
            isEscalation: true,
            note: 'Repeat issue, may need a vendor decision.',
            status: TransferStatus.PENDING,
            requestedAt: hoursAgo(3),
          },
        },
      ],
    },
    {
      org: '24buy7',
      title: 'Display blank on machine 30089',
      description: 'Screen was black this morning. Machine still vends but customers cannot see prices.',
      type: TicketType.MACHINE,
      machineCode: '30089',
      createdBy: STAFF,
      createdAt: hoursAgo(96),
      owner: STAFF,
      status: TicketStatus.RESOLVED,
      outcome: 'Loose display cable reseated on site. Screen works.',
      resolvedBy: STAFF,
      resolvedAt: hoursAgo(70),
      updatedAt: hoursAgo(68),
      steps: [
        { kind: 'event', actor: STAFF, type: TicketEventType.STARTED, details: null, at: hoursAgo(92) },
        {
          kind: 'comment',
          spec: { author: STAFF, body: 'Refiller reports the cable looks loose. Asking him to check.', at: hoursAgo(80) },
        },
        {
          kind: 'comment',
          spec: { author: DIRECTOR, body: 'Please confirm it stays up for a day before closing.', at: hoursAgo(68) },
        },
        {
          kind: 'event',
          actor: STAFF,
          type: TicketEventType.RESOLVED,
          details: { outcome: 'Loose display cable reseated on site. Screen works.' },
          at: hoursAgo(70),
        },
      ],
    },
    {
      org: 'Grabbit Demo',
      title: 'Lower Parel machine showing sold out for cold drinks',
      description: 'Cold drink columns show sold out although they were refilled yesterday.',
      type: TicketType.MACHINE,
      machineCode: '40001',
      createdBy: G_STAFF,
      createdAt: hoursAgo(36),
      owner: G_STAFF,
      status: TicketStatus.IN_PROGRESS,
      updatedAt: hoursAgo(34),
      steps: [{ kind: 'event', actor: G_STAFF, type: TicketEventType.STARTED, details: null, at: hoursAgo(34) }],
    },
    {
      org: 'Grabbit Demo',
      title: 'Thane machine temperature alarm',
      description: 'Machine 40002 shows 14 C inside. Needs a technician from 24buy7.',
      type: TicketType.MACHINE,
      machineCode: '40002',
      createdBy: G_STAFF,
      createdAt: hoursAgo(20),
      owner: STAFF,
      status: TicketStatus.OPEN,
      updatedAt: hoursAgo(18),
      steps: [
        {
          kind: 'transfer',
          spec: {
            from: G_STAFF,
            to: STAFF,
            isEscalation: false,
            note: 'Cooling unit looks faulty, please send a technician.',
            status: TransferStatus.ACCEPTED,
            requestedAt: hoursAgo(19),
            respondedAt: hoursAgo(18),
          },
        },
      ],
    },
    {
      org: 'Grabbit Demo',
      title: 'Update the price list on Thane machine',
      description: 'New prices from the 1st are not on the machine. Please check who sets them.',
      type: TicketType.MACHINE,
      machineCode: '40002',
      createdBy: G_MANAGER,
      createdAt: hoursAgo(44),
      owner: G_MANAGER,
      status: TicketStatus.OPEN,
      updatedAt: hoursAgo(42),
      steps: [
        {
          kind: 'transfer',
          spec: {
            from: G_MANAGER,
            to: G_STAFF,
            isEscalation: false,
            note: 'Can you update this today?',
            status: TransferStatus.REJECTED,
            responseReason: 'I do not have access to change prices. Manager must do it.',
            requestedAt: hoursAgo(43),
            respondedAt: hoursAgo(42),
          },
        },
      ],
    },
    {
      org: 'Grabbit Demo',
      title: 'Machine 40001 coil 12 empty, refill pending',
      description: 'Coil 12 is empty and the app still lists it as available. Refill needed on next visit.',
      type: TicketType.MACHINE,
      machineCode: '40001',
      posIds: ['POS-40001-A'],
      createdBy: RAVI_G,
      createdAt: hoursAgo(10),
      owner: RAVI_G,
      status: TicketStatus.OPEN,
      updatedAt: hoursAgo(10),
      // A refiller's ticket is routed to their organization's management when it is created.
      steps: [
        {
          kind: 'transfer',
          spec: {
            from: RAVI_G,
            to: G_MANAGER,
            team: { team: TransferTeam.ORG_MANAGEMENT, name: 'Grabbit Demo management' },
            isEscalation: false,
            note: null,
            status: TransferStatus.PENDING,
            requestedAt: hoursAgo(10),
          },
        },
      ],
    },
  ];
}

async function insertParticipant(manager: EntityManager, ticketId: string, userId: string): Promise<void> {
  await manager
    .createQueryBuilder()
    .insert()
    .into(TicketParticipant)
    .values({ ticketId, userId })
    .orIgnore()
    .execute();
}

// Inserts demo tickets with the rows a real create/transfer/resolve flow writes. Skips if any ticket exists.
export async function seedDemoTickets(dataSource: DataSource): Promise<number> {
  return dataSource.transaction(async (manager) => {
    if (await manager.exists(Ticket)) {
      return 0;
    }
    const users = new Map<string, User>();
    for (const user of await manager.find(User)) {
      users.set(user.email, user);
    }
    const orgs = new Map<string, string>();
    for (const org of await manager.find(Organization)) {
      orgs.set(org.name, org.id);
    }
    const userOf = (email: string): User => {
      const user = users.get(email);
      if (!user) {
        throw new Error(`Seed user missing: ${email}. Run the demo data seed first.`);
      }
      return user;
    };

    const counter = await manager
      .createQueryBuilder(TicketCounter, 'counter')
      .setLock('pessimistic_write')
      .where('counter.name = :name', { name: TICKET_COUNTER })
      .getOneOrFail();
    let next = counter.nextValue;

    for (const spec of buildSpecs()) {
      const organizationId = orgs.get(spec.org);
      if (!organizationId) {
        throw new Error(`Seed organization missing: ${spec.org}`);
      }
      const id = randomUUID();
      const owner = userOf(spec.owner);
      const creator = userOf(spec.createdBy);
      await manager.insert(Ticket, {
        id,
        number: formatNumber(next),
        organizationId,
        title: spec.title,
        description: spec.description,
        type: spec.type,
        machineCode: spec.machineCode,
        customerName: spec.customerName ?? null,
        customerPhone: spec.customerPhone ?? null,
        status: spec.status,
        waitingReason: spec.waitingReason ?? null,
        waitingNote: spec.waitingNote ?? null,
        outcome: spec.outcome ?? null,
        createdById: creator.id,
        ownerId: owner.id,
        resolvedById: spec.resolvedBy ? userOf(spec.resolvedBy).id : null,
        resolvedAt: spec.resolvedAt ?? null,
        createdAt: spec.createdAt,
        updatedAt: spec.updatedAt,
      });
      next += 1;

      for (const posId of spec.posIds ?? []) {
        await manager.insert(TicketPosId, { ticketId: id, posId });
      }
      await insertParticipant(manager, id, creator.id);
      await insertParticipant(manager, id, owner.id);
      const events: EventSpec[] = [
        { actor: spec.createdBy, type: TicketEventType.CREATED, details: { type: spec.type }, at: spec.createdAt },
      ];

      for (const step of spec.steps) {
        if (step.kind === 'event') {
          events.push({ actor: step.actor, type: step.type, details: step.details, at: step.at });
        } else if (step.kind === 'comment') {
          const commentId = randomUUID();
          const author = userOf(step.spec.author);
          await manager.insert(TicketComment, {
            id: commentId,
            ticketId: id,
            authorId: author.id,
            body: step.spec.body,
            createdAt: step.spec.at,
          });
          await insertParticipant(manager, id, author.id);
          events.push({ actor: step.spec.author, type: TicketEventType.COMMENTED, details: { commentId }, at: step.spec.at });
        } else {
          const t = step.spec;
          const from = userOf(t.from);
          const to = t.team ? null : userOf(t.to);
          const transferId = randomUUID();
          await manager.insert(TicketTransfer, {
            id: transferId,
            ticketId: id,
            fromUserId: from.id,
            toUserId: to?.id ?? null,
            toTeam: t.team?.team ?? null,
            isEscalation: t.isEscalation,
            note: t.note,
            status: t.status,
            responseReason: t.responseReason ?? null,
            createdAt: t.requestedAt,
            respondedAt: t.respondedAt ?? null,
          });
          if (to) {
            await insertParticipant(manager, id, to.id);
          }
          events.push({
            actor: t.from,
            type: TicketEventType.TRANSFER_REQUESTED,
            details: t.team
              ? { transferId, toTeam: t.team.team, toTeamName: t.team.name, automatic: true, isEscalation: false, note: null }
              : {
                  transferId,
                  toUserId: to?.id,
                  toUserName: to?.fullName,
                  isEscalation: t.isEscalation,
                  note: t.note,
                },
            at: t.requestedAt,
          });
          if (t.status === TransferStatus.ACCEPTED && t.respondedAt) {
            events.push({
              actor: t.to,
              type: TicketEventType.TRANSFER_ACCEPTED,
              details: { transferId, fromUserId: from.id },
              at: t.respondedAt,
            });
          } else if (t.status === TransferStatus.REJECTED && t.respondedAt) {
            events.push({
              actor: t.to,
              type: TicketEventType.TRANSFER_REJECTED,
              details: { transferId, reason: t.responseReason },
              at: t.respondedAt,
            });
          }
        }
      }

      events.sort((a, b) => a.at.getTime() - b.at.getTime());
      for (const event of events) {
        await manager.save(
          manager.create(TicketEvent, {
            ticketId: id,
            actorId: userOf(event.actor).id,
            type: event.type,
            details: event.details,
            createdAt: event.at,
          }),
        );
      }
    }

    await manager.update(TicketCounter, { name: TICKET_COUNTER }, { nextValue: next });
    return next - counter.nextValue;
  });
}
