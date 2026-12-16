import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApprovalStatus } from '../approvals/approval-enums';
import { ApprovalRequest } from '../approvals/approval-request.entity';
import { isDirector, isSuperAdmin } from '../common/scope';
import { SettingsService } from '../settings/settings.service';
import { TicketStatus, TransferStatus, TransferTeam, WaitingReason } from '../tickets/ticket-enums';
import { TicketTransfer } from '../tickets/ticket-transfer.entity';
import { Ticket } from '../tickets/ticket.entity';
import { User } from '../users/user.entity';
import { workingHoursBetween } from './working-hours';

const DAY_MS = 86_400_000;
const OLDEST_LIMIT = 10;
const OPEN_STATUSES = [TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.WAITING];
const CUSTOMER_SUPPORT_LABEL = 'Customer Support (team)';

export interface OverviewTicketRef {
  ticketId: string;
  number: string;
  title: string;
  organization: { id: string; name: string };
}

export interface OverviewTransferRow extends OverviewTicketRef {
  from: { id: string; fullName: string };
  to: string;
  createdAt: Date;
  workingHoursWaited: number;
}

export interface OverviewApprovalRow extends OverviewTicketRef {
  requestId: string;
  description: string;
  amount: number | null;
  requestedBy: { id: string; fullName: string };
  createdAt: Date;
  workingHoursWaited: number;
}

export interface Overview {
  generatedAt: Date;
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
  oldestOpen: Array<
    OverviewTicketRef & {
      owner: { id: string; fullName: string };
      status: TicketStatus;
      createdAt: Date;
      ageDays: number;
    }
  >;
  // The signed-in person's own open approval requests (waiting for their answer).
  approvalsWaiting: OverviewApprovalRow[];
}

interface CountRow {
  organizationId: string;
  organizationName: string;
  status: TicketStatus;
  waitingReason: WaitingReason | null;
  count: string;
}

@Injectable()
export class OverviewService {
  constructor(
    @InjectRepository(Ticket) private readonly tickets: Repository<Ticket>,
    @InjectRepository(TicketTransfer) private readonly transfers: Repository<TicketTransfer>,
    @InjectRepository(ApprovalRequest) private readonly approvals: Repository<ApprovalRequest>,
    private readonly settings: SettingsService,
  ) {}

  // Director and Super Admin only, across all organizations (optionally narrowed to one).
  async get(actor: User, organizationId?: string): Promise<Overview> {
    if (!isDirector(actor) && !isSuperAdmin(actor)) {
      throw new ForbiddenException('Only the Director or the Super Admin can see the overview');
    }
    const now = new Date();
    const thresholdHours = await this.settings.getNotPickedUpThresholdHours();
    const [counts, pending, oldest, approvalRows] = await Promise.all([
      this.countOpen(organizationId),
      this.pendingTransfers(organizationId),
      this.oldestOpen(organizationId),
      this.approvalsFor(actor, organizationId),
    ]);

    const rows = pending.map((transfer) => ({ transfer, row: toTransferRow(transfer, now) }));
    rows.sort((a, b) => b.row.workingHoursWaited - a.row.workingHoursWaited);

    return {
      generatedAt: now,
      organizationId: organizationId ?? null,
      thresholdHours,
      ...summarize(counts),
      pendingEscalations: rows.filter((r) => r.transfer.isEscalation).map((r) => r.row),
      notPickedUp: rows.filter((r) => r.row.workingHoursWaited > thresholdHours).map((r) => r.row),
      oldestOpen: oldest.map((t) => ({
        ...ticketRef(t),
        owner: { id: t.owner.id, fullName: t.owner.fullName },
        status: t.status,
        createdAt: t.createdAt,
        ageDays: Math.floor((now.getTime() - t.createdAt.getTime()) / DAY_MS),
      })),
      approvalsWaiting: approvalRows.map((r) => ({
        ...ticketRef(r.ticket),
        requestId: r.id,
        description: r.description,
        amount: r.amount,
        requestedBy: { id: r.requestedBy.id, fullName: r.requestedBy.fullName },
        createdAt: r.createdAt,
        workingHoursWaited: Math.round(workingHoursBetween(r.createdAt, now) * 10) / 10,
      })),
    };
  }

  private approvalsFor(actor: User, organizationId?: string): Promise<ApprovalRequest[]> {
    const query = this.approvals
      .createQueryBuilder('request')
      .innerJoinAndSelect('request.ticket', 'ticket')
      .innerJoinAndSelect('ticket.organization', 'organization')
      .innerJoinAndSelect('request.requestedBy', 'requestedBy')
      .where('request.currentApproverId = :actorId AND request.status = :pending', {
        actorId: actor.id,
        pending: ApprovalStatus.PENDING,
      })
      .orderBy('request.createdAt', 'ASC')
      .addOrderBy('request.id', 'ASC');
    if (organizationId) {
      query.andWhere('ticket.organizationId = :organizationId', { organizationId });
    }
    return query.getMany();
  }

  private countOpen(organizationId?: string): Promise<CountRow[]> {
    const query = this.tickets
      .createQueryBuilder('ticket')
      .innerJoin('ticket.organization', 'organization')
      .select('organization.id', 'organizationId')
      .addSelect('organization.name', 'organizationName')
      .addSelect('ticket.status', 'status')
      .addSelect('ticket.waitingReason', 'waitingReason')
      .addSelect('COUNT(*)', 'count')
      .where('ticket.status IN (:...open)', { open: OPEN_STATUSES })
      .groupBy('organization.id')
      .addGroupBy('organization.name')
      .addGroupBy('ticket.status')
      .addGroupBy('ticket.waitingReason');
    if (organizationId) {
      query.andWhere('ticket.organizationId = :organizationId', { organizationId });
    }
    return query.getRawMany<CountRow>();
  }

  private pendingTransfers(organizationId?: string): Promise<TicketTransfer[]> {
    const query = this.transfers
      .createQueryBuilder('transfer')
      .innerJoinAndSelect('transfer.ticket', 'ticket')
      .innerJoinAndSelect('ticket.organization', 'organization')
      .innerJoinAndSelect('transfer.fromUser', 'fromUser')
      .leftJoinAndSelect('transfer.toUser', 'toUser')
      .where('transfer.status = :pending', { pending: TransferStatus.PENDING });
    if (organizationId) {
      query.andWhere('ticket.organizationId = :organizationId', { organizationId });
    }
    return query.getMany();
  }

  private oldestOpen(organizationId?: string): Promise<Ticket[]> {
    const query = this.tickets
      .createQueryBuilder('ticket')
      .innerJoinAndSelect('ticket.organization', 'organization')
      .innerJoinAndSelect('ticket.owner', 'owner')
      .where('ticket.status IN (:...open)', { open: OPEN_STATUSES })
      .orderBy('ticket.createdAt', 'ASC')
      .addOrderBy('ticket.id', 'ASC')
      .limit(OLDEST_LIMIT);
    if (organizationId) {
      query.andWhere('ticket.organizationId = :organizationId', { organizationId });
    }
    return query.getMany();
  }
}

function ticketRef(ticket: Ticket): OverviewTicketRef {
  return {
    ticketId: ticket.id,
    number: ticket.number,
    title: ticket.title,
    organization: { id: ticket.organization.id, name: ticket.organization.name },
  };
}

function recipientLabel(transfer: TicketTransfer): string {
  if (transfer.toTeam === TransferTeam.CUSTOMER_SUPPORT) {
    return CUSTOMER_SUPPORT_LABEL;
  }
  if (transfer.toTeam === TransferTeam.ORG_MANAGEMENT) {
    return `${transfer.ticket.organization.name} management (team)`;
  }
  return transfer.toUser?.fullName ?? 'Unknown';
}

function toTransferRow(transfer: TicketTransfer, now: Date): OverviewTransferRow {
  const waited = workingHoursBetween(transfer.createdAt, now);
  return {
    ...ticketRef(transfer.ticket),
    from: { id: transfer.fromUser.id, fullName: transfer.fromUser.fullName },
    to: recipientLabel(transfer),
    createdAt: transfer.createdAt,
    workingHoursWaited: Math.round(waited * 10) / 10,
  };
}

function summarize(counts: CountRow[]): Pick<Overview, 'byStatus' | 'byOrganization'> {
  const byStatus: Overview['byStatus'] = {
    open: 0,
    inProgress: 0,
    waiting: 0,
    waitingByReason: {
      [WaitingReason.PART]: 0,
      [WaitingReason.CLIENT_OR_PARTNER]: 0,
      [WaitingReason.APPROVAL]: 0,
      [WaitingReason.OTHER_TEAM]: 0,
    },
  };
  const orgs = new Map<string, Overview['byOrganization'][number]>();
  for (const row of counts) {
    const n = Number(row.count);
    let org = orgs.get(row.organizationId);
    if (!org) {
      org = { organizationId: row.organizationId, name: row.organizationName, open: 0, inProgress: 0, waiting: 0, total: 0 };
      orgs.set(row.organizationId, org);
    }
    org.total += n;
    if (row.status === TicketStatus.OPEN) {
      byStatus.open += n;
      org.open += n;
    } else if (row.status === TicketStatus.IN_PROGRESS) {
      byStatus.inProgress += n;
      org.inProgress += n;
    } else if (row.status === TicketStatus.WAITING) {
      byStatus.waiting += n;
      org.waiting += n;
      if (row.waitingReason) {
        byStatus.waitingByReason[row.waitingReason] += n;
      }
    }
  }
  const byOrganization = [...orgs.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return { byStatus, byOrganization };
}
