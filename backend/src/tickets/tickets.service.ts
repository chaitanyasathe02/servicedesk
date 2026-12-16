import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Brackets,
  DataSource,
  EntityManager,
  In,
  Not,
  QueryFailedError,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import {
  ApprovalView,
  activeReportingPersons,
  cancelOpenRequests,
  hasOpenRequest,
  loadApprovalViews,
} from '../approvals/approval-records';
import { Paginated, pageOffset } from '../common/pagination';
import { isDirector, isMaster, isSuperAdmin, resolveListOrganization } from '../common/scope';
import { applyWordSearch } from '../common/sql';
import { DASHBOARD_DATA_PROVIDER, DashboardDataProvider } from '../machines/dashboard-data-provider';
import { Organization } from '../organizations/organization.entity';
import { SettingsService } from '../settings/settings.service';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import {
  CreateTicketDto,
  ListTicketsQueryDto,
  RejectTransferDto,
  TransferCandidatesQueryDto,
  TransferTicketDto,
  WaitTicketDto,
} from './dto/tickets.dto';
import {
  allowedActions,
  isOwner,
  isTeamMember,
  PendingTransferRef,
  reopenRight,
  seeAllScope,
  TicketAction,
  transferTargetProblem,
} from './ticket-access';
import { TicketComment } from './ticket-comment.entity';
import { TicketCounter } from './ticket-counter.entity';
import {
  TicketEventType,
  TicketStatus,
  TicketType,
  TransferStatus,
  TransferTeam,
  WaitingReason,
} from './ticket-enums';
import { TicketEvent } from './ticket-event.entity';
import { TicketParticipant } from './ticket-participant.entity';
import { TicketPosId } from './ticket-pos-id.entity';
import { TicketTransfer } from './ticket-transfer.entity';
import { Ticket } from './ticket.entity';

const TICKET_COUNTER = 'ticket';
const NUMBER_PREFIX = 'SD-';
const NUMBER_DIGITS = 6;
const CANDIDATE_LIMIT = 20;
const PENDING_MESSAGE = 'A transfer is already pending';
const REFILLER_MESSAGE = 'Refillers can only raise tickets and comment';
const TEAM_PENDING_MESSAGE = 'This ticket is waiting for its team to pick it up';
const TEAM_NO_SEND_BACK_MESSAGE = 'A team transfer cannot be rejected or withdrawn; accept it and resolve it with an outcome';
const TRANSFER_ANSWERED_MESSAGE = 'This transfer has already been answered';
const CUSTOMER_SUPPORT_LABEL = 'Customer Support';

// The pending-transfer rule shared by the Incoming list, the incoming count and access to the ticket:
// addressed to the person, or to a team the person is on (Customer Support, or the management of the
// ticket's own organization).
const INCOMING_PERSON = 'tt.to_user_id = :incomingActorId';
const INCOMING_SUPPORT = "tt.to_team = 'CUSTOMER_SUPPORT'";
const INCOMING_ANY_TEAM = 'tt.to_team IS NOT NULL';
const INCOMING_MANAGEMENT =
  "(tt.to_team = 'ORG_MANAGEMENT' AND EXISTS (SELECT 1 FROM tickets tk WHERE tk.id = tt.ticket_id AND tk.organization_id = :incomingActorOrgId))";

interface PersonRef {
  id: string;
  fullName: string;
}

interface OrgRef {
  id: string;
  name: string;
  isParent: boolean;
}

interface PersonWithRole extends PersonRef {
  role: UserRole;
}

export interface PendingTransferView {
  id: string;
  fromUser: PersonWithRole;
  // null when the transfer is addressed to a team (then toTeam is set).
  toUser: PersonWithRole | null;
  toTeam: TransferTeam | null;
  isEscalation: boolean;
  note: string | null;
  createdAt: Date;
}

export interface TransferCandidate {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  organization: OrgRef;
}

interface PersonDetail extends PersonRef {
  role: UserRole;
  organization: OrgRef;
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
  organization: OrgRef;
  owner: PersonRef;
  createdBy: PersonRef;
  pendingTransfer: PendingTransferView | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TicketDetail {
  id: string;
  number: string;
  title: string;
  description: string;
  status: TicketStatus;
  waitingReason: WaitingReason | null;
  waitingNote: string | null;
  outcome: string | null;
  type: TicketType;
  machineCode: string | null;
  posIds: string[];
  customerName: string | null;
  customerPhone: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  organization: OrgRef;
  owner: PersonDetail;
  createdBy: PersonDetail;
  resolvedBy: PersonDetail | null;
  comments: Array<{ id: string; body: string; createdAt: Date; author: PersonDetail; fromDirector: boolean }>;
  transfers: Array<{
    id: string;
    fromUser: PersonWithRole;
    toUser: PersonWithRole | null;
    toTeam: TransferTeam | null;
    isEscalation: boolean;
    note: string | null;
    status: TransferStatus;
    responseReason: string | null;
    createdAt: Date;
    respondedAt: Date | null;
  }>;
  events: Array<{
    id: string;
    type: TicketEventType;
    details: Record<string, unknown> | null;
    createdAt: Date;
    actor: PersonRef;
  }>;
  pendingTransfer: PendingTransferView | null;
  allowedActions: TicketAction[];
  // Who the owner may escalate to (their reporting persons that can receive it); empty when they cannot escalate now.
  escalationTargets: PersonRef[];
  // Approval requests on this ticket (oldest first) with their steps, and who the owner may ask for one now.
  approvals: ApprovalView[];
  approvalTargets: PersonRef[];
}

function formatNumber(value: number): string {
  return `${NUMBER_PREFIX}${String(value).padStart(NUMBER_DIGITS, '0')}`;
}

function toPersonRef(user: User): PersonRef {
  return { id: user.id, fullName: user.fullName };
}

function toPersonWithRole(user: User): PersonWithRole {
  return { id: user.id, fullName: user.fullName, role: user.role };
}

function isOrgManagement(actor: User): boolean {
  return actor.isActive && (actor.role === UserRole.ADMIN || actor.role === UserRole.MANAGER);
}

function toPendingView(transfer: TicketTransfer): PendingTransferView {
  return {
    id: transfer.id,
    fromUser: toPersonWithRole(transfer.fromUser),
    toUser: transfer.toUser ? toPersonWithRole(transfer.toUser) : null,
    toTeam: transfer.toTeam,
    isEscalation: transfer.isEscalation,
    note: transfer.note,
    createdAt: transfer.createdAt,
  };
}

function toPersonDetail(user: User): PersonDetail {
  return {
    id: user.id,
    fullName: user.fullName,
    role: user.role,
    organization: toOrgRef(user.organization),
  };
}

function toOrgRef(organization: Organization): OrgRef {
  return { id: organization.id, name: organization.name, isParent: organization.isParent };
}

@Injectable()
export class TicketsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: SettingsService,
    @Inject(DASHBOARD_DATA_PROVIDER) private readonly provider: DashboardDataProvider,
    @InjectRepository(Ticket) private readonly tickets: Repository<Ticket>,
    @InjectRepository(TicketComment) private readonly comments: Repository<TicketComment>,
    @InjectRepository(TicketEvent) private readonly events: Repository<TicketEvent>,
    @InjectRepository(TicketTransfer) private readonly transfers: Repository<TicketTransfer>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
  ) {}

  async create(actor: User, dto: CreateTicketDto): Promise<TicketDetail> {
    if (isDirector(actor)) {
      throw new ForbiddenException('The Director does not create tickets');
    }
    const organizationId = resolveListOrganization(actor, dto.organizationId);
    if (isMaster(actor) && !(await this.organizations.exists({ where: { id: organizationId } }))) {
      throw new NotFoundException('Organization not found');
    }
    const machineCode = dto.machineCode || null;
    if (dto.type === TicketType.MACHINE && !machineCode) {
      throw new BadRequestException('A machine code is required for a machine issue');
    }
    if (machineCode) {
      await this.assertMachineUsable(actor, organizationId, machineCode);
    }

    const ticketId = await this.dataSource.transaction(async (manager) => {
      const counter = await manager
        .createQueryBuilder(TicketCounter, 'counter')
        .setLock('pessimistic_write')
        .where('counter.name = :name', { name: TICKET_COUNTER })
        .getOneOrFail();
      await manager.update(TicketCounter, { name: TICKET_COUNTER }, { nextValue: counter.nextValue + 1 });

      const id = randomUUID();
      await manager.insert(Ticket, {
        id,
        number: formatNumber(counter.nextValue),
        organizationId,
        title: dto.title,
        description: dto.description,
        type: dto.type,
        machineCode,
        customerName: dto.customerName || null,
        customerPhone: dto.customerPhone || null,
        status: TicketStatus.OPEN,
        createdById: actor.id,
        ownerId: actor.id,
      });
      await manager.insert(TicketParticipant, { ticketId: id, userId: actor.id });
      const posIds = dto.posIds ?? [];
      if (posIds.length > 0) {
        await manager.insert(
          TicketPosId,
          posIds.map((posId) => ({ ticketId: id, posId })),
        );
      }
      await this.addEvent(manager, id, actor.id, TicketEventType.CREATED, { type: dto.type });
      if (actor.role === UserRole.REFILLER) {
        await this.routeRefillerTicket(manager, id, actor);
      }
      return id;
    });
    return this.getDetail(actor, ticketId);
  }

  async list(actor: User, query: ListTicketsQueryDto): Promise<Paginated<TicketListItem>> {
    const qb = this.tickets
      .createQueryBuilder('ticket')
      .leftJoinAndSelect('ticket.organization', 'organization')
      .leftJoinAndSelect('ticket.owner', 'owner')
      .leftJoinAndSelect('ticket.createdBy', 'createdBy')
      .orderBy('ticket.updatedAt', 'DESC')
      .addOrderBy('ticket.id', 'ASC')
      .skip(pageOffset(query))
      .take(query.pageSize);

    if (query.view === 'incoming') {
      qb.where(
        `EXISTS (SELECT 1 FROM ticket_transfers tt WHERE tt.ticket_id = ticket.id AND tt.status = 'PENDING' AND ${this.incomingMatch(actor)})`,
        { incomingActorId: actor.id, incomingActorOrgId: actor.organizationId },
      );
      if (query.organizationId) {
        qb.andWhere('ticket.organizationId = :organizationId', { organizationId: query.organizationId });
      }
    } else if (query.view === 'mine') {
      qb.where('ticket.ownerId = :actorId', { actorId: actor.id });
      if (query.organizationId) {
        qb.andWhere('ticket.organizationId = :organizationId', { organizationId: query.organizationId });
      }
    } else {
      // Masters must pick one organization; everyone else may, but only their own.
      const organizationId =
        isMaster(actor) || query.organizationId
          ? resolveListOrganization(actor, query.organizationId)
          : undefined;
      await this.applyVisibility(qb, actor, await this.settings.getSeeAllTicketRoles());
      if (organizationId) {
        qb.andWhere('ticket.organizationId = :organizationId', { organizationId });
      }
    }
    if (query.status) {
      qb.andWhere('ticket.status = :status', { status: query.status });
    }
    if (query.type) {
      qb.andWhere('ticket.type = :type', { type: query.type });
    }
    // Words also match a machine code or POS ID by prefix (index-friendly, parameterised).
    applyWordSearch(qb, ['ticket.number', 'ticket.title'], query.search, 'ticketSearch', (param) => [
      `ticket.machineCode LIKE :${param}`,
      `EXISTS (SELECT 1 FROM ticket_pos_ids tp WHERE tp.ticket_id = ticket.id AND tp.pos_id LIKE :${param})`,
    ]);
    const [rows, total] = await qb.getManyAndCount();
    const pending = await this.loadPendingByTicket(rows.map((ticket) => ticket.id));
    const posIds = await this.loadPosIds(rows.map((ticket) => ticket.id));
    const items = rows.map(
      (ticket): TicketListItem => ({
        id: ticket.id,
        number: ticket.number,
        title: ticket.title,
        status: ticket.status,
        waitingReason: ticket.waitingReason,
        type: ticket.type,
        machineCode: ticket.machineCode,
        posIds: posIds.get(ticket.id) ?? [],
        organization: toOrgRef(ticket.organization),
        owner: toPersonRef(ticket.owner),
        createdBy: toPersonRef(ticket.createdBy),
        pendingTransfer: pending.get(ticket.id) ?? null,
        createdAt: ticket.createdAt,
        updatedAt: ticket.updatedAt,
      }),
    );
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async getDetail(actor: User, id: string): Promise<TicketDetail> {
    const roles = await this.settings.getSeeAllTicketRoles();
    const visible = await (
      await this.applyVisibility(this.tickets.createQueryBuilder('ticket'), actor, roles)
      ).andWhere('ticket.id = :id', { id })
      .getExists();
    if (!visible) {
      throw new NotFoundException('Ticket not found');
    }
    return this.loadDetail(actor, id);
  }

  start(actor: User, id: string): Promise<TicketDetail> {
    return this.runAction(actor, id, async (manager, ticket) => {
      this.assertStatus(ticket, [TicketStatus.OPEN], 'Only an open ticket can be started');
      ticket.status = TicketStatus.IN_PROGRESS;
      await manager.save(ticket);
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.STARTED, null);
    });
  }

  wait(actor: User, id: string, dto: WaitTicketDto): Promise<TicketDetail> {
    return this.runAction(actor, id, async (manager, ticket) => {
      this.assertStatus(ticket, [TicketStatus.IN_PROGRESS], 'Only a ticket in progress can be put on hold');
      const note = dto.note || null;
      ticket.status = TicketStatus.WAITING;
      ticket.waitingReason = dto.reason;
      ticket.waitingNote = note;
      await manager.save(ticket);
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.WAITING, { reason: dto.reason, note });
    });
  }

  resume(actor: User, id: string): Promise<TicketDetail> {
    return this.runAction(actor, id, async (manager, ticket) => {
      this.assertStatus(ticket, [TicketStatus.WAITING], 'Only a waiting ticket can be resumed');
      ticket.status = TicketStatus.IN_PROGRESS;
      ticket.waitingReason = null;
      ticket.waitingNote = null;
      await manager.save(ticket);
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.RESUMED, null);
    });
  }

  resolve(actor: User, id: string, outcome: string): Promise<TicketDetail> {
    return this.runAction(actor, id, async (manager, ticket) => {
      this.assertStatus(
        ticket,
        [TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.WAITING],
        'The ticket is already resolved',
      );
      if (await manager.exists(TicketTransfer, { where: { ticketId: ticket.id, status: TransferStatus.PENDING } })) {
        throw new ConflictException('A transfer is pending');
      }
      await cancelOpenRequests(manager, ticket.id, actor.id, 'Ticket resolved');
      ticket.status = TicketStatus.RESOLVED;
      ticket.waitingReason = null;
      ticket.waitingNote = null;
      ticket.outcome = outcome;
      ticket.resolvedById = actor.id;
      ticket.resolvedAt = new Date();
      await manager.save(ticket);
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.RESOLVED, { outcome });
    });
  }

  // Any viewer may comment, in any status. Comments are append-only: there is no edit or delete.
  comment(actor: User, id: string, body: string): Promise<TicketDetail> {
    return this.runLocked(actor, id, async (manager, ticket) => {
      const commentId = randomUUID();
      await manager.insert(TicketComment, { id: commentId, ticketId: ticket.id, authorId: actor.id, body });
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.COMMENTED, { commentId });
    });
  }

  // The resolver reopens; an admin may override (logged as REOPENED_BY_OVERRIDE). See reopenRight.
  reopen(actor: User, id: string, reason: string): Promise<TicketDetail> {
    return this.runLocked(actor, id, async (manager, ticket) => {
      this.assertNotRefiller(actor);
      this.assertStatus(ticket, [TicketStatus.RESOLVED], 'Only a resolved ticket can be reopened');
      const right = reopenRight(actor, ticket);
      if (!right) {
        throw new ForbiddenException('Only the person who resolved this ticket, or an admin, can reopen it');
      }
      const resolver = ticket.resolvedById
        ? await manager.findOne(User, { where: { id: ticket.resolvedById } })
        : null;
      const newOwnerId = resolver?.isActive ? resolver.id : actor.id;
      const previousOutcome = ticket.outcome;
      const resolvedById = ticket.resolvedById;
      ticket.status = TicketStatus.IN_PROGRESS;
      ticket.ownerId = newOwnerId;
      ticket.outcome = null;
      ticket.resolvedById = null;
      ticket.resolvedAt = null;
      ticket.waitingReason = null;
      ticket.waitingNote = null;
      await manager.save(ticket);
      await manager
        .createQueryBuilder()
        .insert()
        .into(TicketParticipant)
        .values({ ticketId: ticket.id, userId: newOwnerId })
        .orIgnore()
        .execute();
      const type = right === 'RESOLVER' ? TicketEventType.REOPENED : TicketEventType.REOPENED_BY_OVERRIDE;
      await this.addEvent(manager, ticket.id, actor.id, type, { reason, previousOutcome, resolvedById, newOwnerId });
    });
  }

  // Owner-only action: 404 if the actor cannot see the ticket, 403 if they can but do not own it.
  // The ticket row is locked so two simultaneous actions cannot both win.
  private runAction(
    actor: User,
    id: string,
    apply: (manager: EntityManager, ticket: Ticket) => Promise<void>,
  ): Promise<TicketDetail> {
    return this.runLocked(actor, id, async (manager, ticket) => {
      this.assertNotRefiller(actor);
      if (!isOwner(actor, ticket)) {
        throw new ForbiddenException('Only the owner can do this');
      }
      if (await this.hasPendingTeamTransfer(manager, ticket.id)) {
        throw new ForbiddenException(TEAM_PENDING_MESSAGE);
      }
      await apply(manager, ticket);
    });
  }

  // A refiller may raise tickets and comment, nothing else, whatever the ticket's owner or status.
  private assertNotRefiller(actor: User): void {
    if (actor.role === UserRole.REFILLER) {
      throw new ForbiddenException(REFILLER_MESSAGE);
    }
  }

  // Runs `apply` in a transaction with the (visible) ticket row locked; 404 if the actor cannot see it.
  async runLocked(
    actor: User,
    id: string,
    apply: (manager: EntityManager, ticket: Ticket) => Promise<void>,
  ): Promise<TicketDetail> {
    const roles = await this.settings.getSeeAllTicketRoles();
    await this.dataSource.transaction(async (manager) => {
      const visible = await (
        await this.applyVisibility(manager.createQueryBuilder(Ticket, 'ticket'), actor, roles)
        ).andWhere('ticket.id = :id', { id })
        .getExists();
      if (!visible) {
        throw new NotFoundException('Ticket not found');
      }
      const ticket = await manager.findOne(Ticket, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }
      await apply(manager, ticket);
    });
    return this.loadDetail(actor, id);
  }

  transfer(actor: User, id: string, dto: TransferTicketDto): Promise<TicketDetail> {
    const isEscalation = dto.isEscalation ?? false;
    const note = dto.note || null;
    return this.runAction(actor, id, async (manager, ticket) => {
      if (ticket.status === TicketStatus.RESOLVED) {
        throw new ConflictException('A resolved ticket cannot be transferred');
      }
      if (await hasOpenRequest(manager, ticket.id)) {
        throw new ConflictException('Cancel the open approval request first');
      }
      if (await manager.exists(TicketTransfer, { where: { ticketId: ticket.id, status: TransferStatus.PENDING } })) {
        throw new ConflictException(PENDING_MESSAGE);
      }
      const target = await manager.findOne(User, { where: { id: dto.toUserId }, relations: { organization: true } });
      const problem = target ? transferTargetProblem(actor, target, ticket.organizationId, isEscalation) : 'CANNOT_RECEIVE';
      if (problem === 'NO_MANAGER') {
        throw new BadRequestException('You have no one to escalate to. Ask the Super Admin to set who you report to');
      }
      if (problem === 'NOT_YOUR_MANAGER') {
        throw new BadRequestException('An escalation can only go to one of your reporting persons');
      }
      if (!target || problem === 'CANNOT_RECEIVE') {
        throw new BadRequestException('This person cannot receive this ticket');
      }
      const receivedIt = await manager.exists(TicketTransfer, {
        where: { ticketId: ticket.id, toUserId: actor.id, status: TransferStatus.ACCEPTED },
      });
      if (receivedIt && !note) {
        throw new BadRequestException('A note is required when passing on a ticket you received');
      }
      const transferId = randomUUID();
      try {
        await manager.insert(TicketTransfer, {
          id: transferId,
          ticketId: ticket.id,
          fromUserId: actor.id,
          toUserId: target.id,
          isEscalation,
          note,
          status: TransferStatus.PENDING,
        });
      } catch (error) {
        if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY') {
          throw new ConflictException(PENDING_MESSAGE);
        }
        throw error;
      }
      await manager
        .createQueryBuilder()
        .insert()
        .into(TicketParticipant)
        .values({ ticketId: ticket.id, userId: target.id })
        .orIgnore()
        .execute();
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.TRANSFER_REQUESTED, {
        transferId,
        toUserId: target.id,
        toUserName: target.fullName,
        isEscalation,
        note,
      });
    });
  }

  async acceptTransfer(actor: User, id: string, transferId: string): Promise<TicketDetail> {
    try {
      return await this.acceptTransferLocked(actor, id, transferId);
    } catch (error) {
      // A second Customer Support user arriving just after the first accept can no longer see the ticket
      // (the team transfer is no longer pending); report that as "already answered", not "not found".
      const accepted =
        error instanceof NotFoundException
          ? await this.transfers.findOne({
              where: { id: transferId, ticketId: id, status: TransferStatus.ACCEPTED },
              relations: { ticket: true },
            })
          : null;
      if (accepted?.toTeam && isTeamMember(actor, accepted.toTeam, accepted.ticket)) {
        throw new ConflictException(TRANSFER_ANSWERED_MESSAGE);
      }
      throw error;
    }
  }

  private acceptTransferLocked(actor: User, id: string, transferId: string): Promise<TicketDetail> {
    return this.runTransferAction(actor, id, transferId, async (manager, ticket, transfer) => {
      const isTeam = transfer.toTeam !== null;
      if (!actor.isActive) {
        throw new ForbiddenException('Your account is not active');
      }
      const isReceiver = transfer.toTeam
        ? isTeamMember(actor, transfer.toTeam, ticket)
        : transfer.toUserId === actor.id;
      if (!isReceiver) {
        throw new ForbiddenException('Only the receiver can do this');
      }
      this.assertPending(transfer);
      if (isTeam) {
        // The first person to accept is recorded as the receiver; they join the ticket's participants.
        transfer.toUserId = actor.id;
        await manager
          .createQueryBuilder()
          .insert()
          .into(TicketParticipant)
          .values({ ticketId: ticket.id, userId: actor.id })
          .orIgnore()
          .execute();
      }
      transfer.status = TransferStatus.ACCEPTED;
      transfer.respondedAt = new Date();
      await manager.save(transfer);
      ticket.ownerId = actor.id;
      ticket.status = TicketStatus.OPEN;
      ticket.waitingReason = null;
      ticket.waitingNote = null;
      await manager.save(ticket);
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.TRANSFER_ACCEPTED, {
        transferId,
        fromUserId: transfer.fromUserId,
      });
    });
  }

  rejectTransfer(actor: User, id: string, transferId: string, dto: RejectTransferDto): Promise<TicketDetail> {
    return this.runTransferAction(actor, id, transferId, async (manager, ticket, transfer) => {
      if (transfer.toTeam !== null) {
        throw new ForbiddenException(TEAM_NO_SEND_BACK_MESSAGE);
      }
      if (transfer.toUserId !== actor.id) {
        throw new ForbiddenException('Only the receiver can do this');
      }
      this.assertPending(transfer);
      transfer.status = TransferStatus.REJECTED;
      transfer.responseReason = dto.reason;
      transfer.respondedAt = new Date();
      await manager.save(transfer);
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.TRANSFER_REJECTED, {
        transferId,
        reason: dto.reason,
      });
    });
  }

  withdrawTransfer(actor: User, id: string, transferId: string): Promise<TicketDetail> {
    return this.runTransferAction(actor, id, transferId, async (manager, ticket, transfer) => {
      // The current owner withdraws: normally the sender, or the admin after a deactivation hand-over.
      if (transfer.toTeam !== null) {
        throw new ForbiddenException(TEAM_NO_SEND_BACK_MESSAGE);
      }
      this.assertPending(transfer);
      if (!isOwner(actor, ticket)) {
        throw new ForbiddenException('Only the owner can withdraw a transfer');
      }
      transfer.status = TransferStatus.WITHDRAWN;
      transfer.respondedAt = new Date();
      await manager.save(transfer);
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.TRANSFER_WITHDRAWN, { transferId });
    });
  }

  async openWork(userId: string): Promise<{ ownedOpenTickets: number; pendingIncomingTransfers: number }> {
    const [ownedOpenTickets, pendingIncomingTransfers] = await Promise.all([
      this.tickets.count({ where: { ownerId: userId, status: Not(TicketStatus.RESOLVED) } }),
      this.transfers.count({ where: { toUserId: userId, status: TransferStatus.PENDING } }),
    ]);
    return { ownedOpenTickets, pendingIncomingTransfers };
  }

  // Numbers of the tickets a user still has to hand over: open tickets they own (including those they are
  // transferring, since the sender stays owner) and tickets waiting for them to accept. Sorted, no duplicates.
  async openWorkTicketNumbers(manager: EntityManager, userId: string): Promise<string[]> {
    const rows = await manager
      .getRepository(Ticket)
      .createQueryBuilder('ticket')
      .select('ticket.number', 'number')
      .where('ticket.ownerId = :userId AND ticket.status <> :resolved', {
        userId,
        resolved: TicketStatus.RESOLVED,
      })
      .orWhere(
        'EXISTS (SELECT 1 FROM ticket_transfers tt WHERE tt.ticket_id = ticket.id AND tt.to_user_id = :userId AND tt.status = :pending)',
        { userId, pending: TransferStatus.PENDING },
      )
      .orderBy('ticket.number', 'ASC')
      .getRawMany<{ number: string }>();
    return rows.map((row) => row.number);
  }

  // Called inside the deactivation transaction: the deactivated person's open tickets move to the acting
  // admin (status unchanged, who sends them on is the admin's decision) and transfers sent to them are closed.
  async handOverOnDeactivation(manager: EntityManager, actor: User, target: User): Promise<void> {
    const reason = 'Receiver was deactivated';
    const incoming = await manager.find(TicketTransfer, {
      where: { toUserId: target.id, status: TransferStatus.PENDING },
      lock: { mode: 'pessimistic_write' },
    });
    for (const transfer of incoming) {
      transfer.status = TransferStatus.REJECTED;
      transfer.responseReason = reason;
      transfer.respondedAt = new Date();
      await manager.save(transfer);
      await this.addEvent(manager, transfer.ticketId, actor.id, TicketEventType.TRANSFER_REJECTED, {
        transferId: transfer.id,
        reason,
        automatic: true,
      });
    }
    const owned = await manager.find(Ticket, {
      where: { ownerId: target.id, status: Not(TicketStatus.RESOLVED) },
      lock: { mode: 'pessimistic_write' },
    });
    for (const ticket of owned) {
      ticket.ownerId = actor.id;
      await manager.save(ticket);
      await manager
        .createQueryBuilder()
        .insert()
        .into(TicketParticipant)
        .values({ ticketId: ticket.id, userId: actor.id })
        .orIgnore()
        .execute();
      await this.addEvent(manager, ticket.id, actor.id, TicketEventType.REASSIGNED, {
        fromUserId: target.id,
        fromUserName: target.fullName,
        toUserId: actor.id,
        reason: 'OWNER_DEACTIVATED',
      });
    }
  }

  async incomingCount(actor: User): Promise<{ count: number }> {
    const count = await this.transfers
      .createQueryBuilder('tt')
      .where("tt.status = 'PENDING'")
      .andWhere(this.incomingMatch(actor), { incomingActorId: actor.id, incomingActorOrgId: actor.organizationId })
      .getCount();
    return { count };
  }

  async transferCandidates(
    actor: User,
    id: string,
    query: TransferCandidatesQueryDto,
  ): Promise<{ items: TransferCandidate[] }> {
    const isEscalation = query.isEscalation ?? false;
    const roles = await this.settings.getSeeAllTicketRoles();
    const visible = await (
      await this.applyVisibility(this.tickets.createQueryBuilder('ticket'), actor, roles)
      ).andWhere('ticket.id = :id', { id })
      .getExists();
    const ticket = visible ? await this.tickets.findOne({ where: { id } }) : null;
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }
    if (!isOwner(actor, ticket)) {
      throw new ForbiddenException('Only the owner can do this');
    }
    const qb = this.dataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .innerJoinAndSelect('user.organization', 'organization')
      .where('user.isActive = 1')
      .andWhere('user.id <> :actorId', { actorId: actor.id })
      .andWhere('user.role <> :refiller', { refiller: UserRole.REFILLER })
      .andWhere(
        new Brackets((scope) => {
          scope.where('user.organizationId = :ticketOrgId', { ticketOrgId: ticket.organizationId }).orWhere(
            'organization.isParent = 1',
          );
        }),
      )
      .orderBy('user.fullName', 'ASC')
      .addOrderBy('user.id', 'ASC');
    if (!isEscalation) {
      qb.andWhere('user.role <> :director', { director: UserRole.DIRECTOR });
    } else {
      const personIds = (actor.reportingPersons ?? []).map((p) => p.id);
      qb.andWhere(personIds.length > 0 ? 'user.id IN (:...personIds)' : '1 = 0', { personIds });
    }
    applyWordSearch(qb, ['user.fullName', 'user.email'], query.search, 'userSearch');
    const users = await qb.getMany();
    const items = users
      .filter((user) => transferTargetProblem(actor, user, ticket.organizationId, isEscalation) === null)
      .slice(0, CANDIDATE_LIMIT)
      .map(
        (user): TransferCandidate => ({
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          role: user.role,
          organization: toOrgRef(user.organization),
        }),
      );
    return { items };
  }

  // Locks the ticket, then the transfer row; the callback re-checks the transfer status after locking.
  // 404 if the transfer does not belong to this ticket; each action checks who may perform it.
  private runTransferAction(
    actor: User,
    id: string,
    transferId: string,
    apply: (manager: EntityManager, ticket: Ticket, transfer: TicketTransfer) => Promise<void>,
  ): Promise<TicketDetail> {
    return this.runLocked(actor, id, async (manager, ticket) => {
      this.assertNotRefiller(actor);
      const transfer = await manager.findOne(TicketTransfer, {
        where: { id: transferId, ticketId: ticket.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!transfer) {
        throw new NotFoundException('Transfer not found');
      }
      await apply(manager, ticket, transfer);
    });
  }

  // SQL for "this pending transfer is addressed to me", on alias `tt`; bind :incomingActorId.
  private incomingMatch(actor: User): string {
    const parts = [INCOMING_PERSON];
    if (isSuperAdmin(actor)) {
      parts.push(INCOMING_ANY_TEAM);
    }
    if (actor.isCustomerSupport) {
      parts.push(INCOMING_SUPPORT);
    }
    if (isOrgManagement(actor)) {
      parts.push(INCOMING_MANAGEMENT);
    }
    return `(${parts.join(' OR ')})`;
  }

  private hasPendingTeamTransfer(manager: EntityManager, ticketId: string): Promise<boolean> {
    return manager
      .createQueryBuilder(TicketTransfer, 'transfer')
      .where('transfer.ticketId = :ticketId AND transfer.status = :pending AND transfer.toTeam IS NOT NULL', {
        ticketId,
        pending: TransferStatus.PENDING,
      })
      .getExists();
  }

  // A refiller's ticket goes to a team in the same transaction as the ticket: Customer Support for 24buy7
  // refillers, the organization's own management (admins and managers) for refillers of any other organization.
  private async routeRefillerTicket(manager: EntityManager, ticketId: string, actor: User): Promise<void> {
    const isParent = actor.organization.isParent;
    const team = isParent ? TransferTeam.CUSTOMER_SUPPORT : TransferTeam.ORG_MANAGEMENT;
    const teamName = isParent ? CUSTOMER_SUPPORT_LABEL : `${actor.organization.name} management`;
    const transferId = randomUUID();
    await manager.insert(TicketTransfer, {
      id: transferId,
      ticketId,
      fromUserId: actor.id,
      toUserId: null,
      toTeam: team,
      isEscalation: false,
      note: null,
      status: TransferStatus.PENDING,
    });
    await this.addEvent(manager, ticketId, actor.id, TicketEventType.TRANSFER_REQUESTED, {
      transferId,
      toTeam: team,
      toTeamName: teamName,
      automatic: true,
      isEscalation: false,
      note: null,
    });
  }

  private assertPending(transfer: TicketTransfer): void {
    if (transfer.status !== TransferStatus.PENDING) {
      throw new ConflictException(TRANSFER_ANSWERED_MESSAGE);
    }
  }

  private async loadPendingByTicket(ticketIds: string[]): Promise<Map<string, PendingTransferView>> {
    if (ticketIds.length === 0) {
      return new Map();
    }
    const rows = await this.transfers.find({
      where: { ticketId: In(ticketIds), status: TransferStatus.PENDING },
      relations: { fromUser: true, toUser: true },
    });
    return new Map(rows.map((row) => [row.ticketId, toPendingView(row)]));
  }

  private assertStatus(ticket: Ticket, allowed: TicketStatus[], message: string): void {
    if (!allowed.includes(ticket.status)) {
      throw new ConflictException(message);
    }
  }

  private async addEvent(
    manager: EntityManager,
    ticketId: string,
    actorId: string,
    type: TicketEventType,
    details: Record<string, unknown> | null,
  ): Promise<void> {
    await manager.save(manager.create(TicketEvent, { ticketId, actorId, type, details }));
  }

  // The machine must exist in the ticket's organization; a refiller also needs an active assignment.
  private async assertMachineUsable(actor: User, organizationId: string, machineCode: string): Promise<void> {
    const machine = await this.provider.getMachineByCode(machineCode);
    if (!machine || machine.organizationId !== organizationId) {
      throw new BadRequestException('Unknown machine code for this organization');
    }
    if (actor.role === UserRole.REFILLER) {
      const codes = await this.provider.listMachineCodesForRefiller(actor.id);
      if (!codes.includes(machineCode)) {
        throw new ForbiddenException('This machine is not assigned to you');
      }
    }
  }

  // Adds the "who can see this ticket" rule to a query on alias `ticket` (as an AND group).
  private async applyVisibility<T extends object>(
    qb: SelectQueryBuilder<T>,
    actor: User,
    seeAllRoles: readonly UserRole[],
  ): Promise<SelectQueryBuilder<T>> {
    const scope = seeAllScope(actor, seeAllRoles);
    if (scope === 'ALL_ORGANIZATIONS') {
      return qb.andWhere('1 = 1');
    }
    const assignedCodes =
      actor.role === UserRole.REFILLER ? await this.provider.listMachineCodesForRefiller(actor.id) : [];
    return qb.andWhere(
      new Brackets((rule) => {
        rule.where(
          'EXISTS (SELECT 1 FROM ticket_participants tp WHERE tp.ticket_id = ticket.id AND tp.user_id = :visActorId)',
          { visActorId: actor.id },
        );
        if (actor.isCustomerSupport) {
          rule.orWhere(
            "EXISTS (SELECT 1 FROM ticket_transfers vt WHERE vt.ticket_id = ticket.id AND vt.status = 'PENDING' AND vt.to_team = 'CUSTOMER_SUPPORT')",
          );
        }
        if (isSuperAdmin(actor)) {
          rule.orWhere(
            "EXISTS (SELECT 1 FROM ticket_transfers st WHERE st.ticket_id = ticket.id AND st.status = 'PENDING' AND st.to_team IS NOT NULL)",
          );
        }
        if (isOrgManagement(actor)) {
          rule.orWhere(
            "ticket.organizationId = :visMgmtOrgId AND EXISTS (SELECT 1 FROM ticket_transfers mt WHERE mt.ticket_id = ticket.id AND mt.status = 'PENDING' AND mt.to_team = 'ORG_MANAGEMENT')",
            { visMgmtOrgId: actor.organizationId },
          );
        }
        if (scope === 'OWN_ORGANIZATION') {
          rule.orWhere('ticket.organizationId = :visOrgId', { visOrgId: actor.organizationId });
        }
        if (assignedCodes.length > 0) {
          rule.orWhere('ticket.organizationId = :visOrgId AND ticket.machineCode IN (:...visCodes)', {
            visOrgId: actor.organizationId,
            visCodes: assignedCodes,
          });
        }
      }),
    );
  }

  private async loadPosIds(ticketIds: string[]): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    if (ticketIds.length === 0) {
      return result;
    }
    const rows = await this.dataSource
      .getRepository(TicketPosId)
      .find({ where: { ticketId: In(ticketIds) }, order: { id: 'ASC' } });
    for (const row of rows) {
      result.set(row.ticketId, [...(result.get(row.ticketId) ?? []), row.posId]);
    }
    return result;
  }

  // The owner's reporting persons this ticket may be escalated to right now (only valid targets).
  private async escalationTargets(actor: User, actions: TicketAction[], ticketOrganizationId: string): Promise<PersonRef[]> {
    const personIds = (actor.reportingPersons ?? []).map((p) => p.id);
    if (personIds.length === 0 || !actions.includes('transfer')) {
      return [];
    }
    const people = await this.dataSource
      .getRepository(User)
      .find({ where: { id: In(personIds) }, relations: { organization: true }, order: { fullName: 'ASC', id: 'ASC' } });
    return people
      .filter((person) => transferTargetProblem(actor, person, ticketOrganizationId, true) === null)
      .map(toPersonRef);
  }

  private async loadDetail(actor: User, id: string): Promise<TicketDetail> {
    const ticket = await this.tickets.findOneOrFail({
      where: { id },
      relations: {
        organization: true,
        owner: { organization: true },
        createdBy: { organization: true },
        resolvedBy: { organization: true },
      },
    });
    const [comments, transfers, events] = await Promise.all([
      this.comments.find({
        where: { ticketId: id },
        relations: { author: { organization: true } },
        order: { createdAt: 'ASC' },
      }),
      this.transfers.find({
        where: { ticketId: id },
        relations: { fromUser: true, toUser: true },
        order: { createdAt: 'ASC' },
      }),
      this.events.find({ where: { ticketId: id }, relations: { actor: true }, order: { id: 'ASC' } }),
    ]);
    const pendingRow = transfers.find((transfer) => transfer.status === TransferStatus.PENDING);
    const pendingRef: PendingTransferRef | null = pendingRow
      ? { fromUserId: pendingRow.fromUserId, toUserId: pendingRow.toUserId, toTeam: pendingRow.toTeam }
      : null;
    const approvals = await loadApprovalViews(this.dataSource, id, actor, ticket.ownerId);
    const approvalTargets = activeReportingPersons(actor);
    const actions = allowedActions(actor, ticket, pendingRef, {
      openRequest: approvals.some((a) => a.status === 'PENDING'),
      ticketIsParentOrg: ticket.organization.isParent,
      hasApprovalTargets: approvalTargets.length > 0,
    });
    return {
      id: ticket.id,
      number: ticket.number,
      title: ticket.title,
      description: ticket.description,
      status: ticket.status,
      waitingReason: ticket.waitingReason,
      waitingNote: ticket.waitingNote,
      outcome: ticket.outcome,
      type: ticket.type,
      machineCode: ticket.machineCode,
      posIds: (await this.loadPosIds([id])).get(id) ?? [],
      customerName: ticket.customerName,
      customerPhone: ticket.customerPhone,
      resolvedAt: ticket.resolvedAt,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      organization: toOrgRef(ticket.organization),
      owner: toPersonDetail(ticket.owner),
      createdBy: toPersonDetail(ticket.createdBy),
      resolvedBy: ticket.resolvedBy ? toPersonDetail(ticket.resolvedBy) : null,
      comments: comments.map((comment) => ({
        id: comment.id,
        body: comment.body,
        createdAt: comment.createdAt,
        author: toPersonDetail(comment.author),
        fromDirector: isDirector(comment.author),
      })),
      transfers: transfers.map((transfer) => ({
        id: transfer.id,
        fromUser: toPersonWithRole(transfer.fromUser),
        toUser: transfer.toUser ? toPersonWithRole(transfer.toUser) : null,
        toTeam: transfer.toTeam,
        isEscalation: transfer.isEscalation,
        note: transfer.note,
        status: transfer.status,
        responseReason: transfer.responseReason,
        createdAt: transfer.createdAt,
        respondedAt: transfer.respondedAt,
      })),
      events: events.map((event) => ({
        id: event.id,
        type: event.type,
        details: event.details,
        createdAt: event.createdAt,
        actor: toPersonRef(event.actor),
      })),
      pendingTransfer: pendingRow ? toPendingView(pendingRow) : null,
      allowedActions: actions,
      escalationTargets: await this.escalationTargets(actor, actions, ticket.organizationId),
      approvals,
      approvalTargets: actions.includes('requestApproval') || actions.includes('recordVerbal') ? approvalTargets : [],
    };
  }
}
