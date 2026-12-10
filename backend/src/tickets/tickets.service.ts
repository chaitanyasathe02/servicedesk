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
import { Brackets, DataSource, EntityManager, IsNull, Repository, SelectQueryBuilder } from 'typeorm';
import { Paginated, pageOffset } from '../common/pagination';
import { isDirector, isMaster, resolveListOrganization } from '../common/scope';
import { escapeLike } from '../common/sql';
import { DASHBOARD_DATA_PROVIDER, DashboardDataProvider } from '../machines/dashboard-data-provider';
import { RefillerMachineAssignment } from '../machines/refiller-machine-assignment.entity';
import { Organization } from '../organizations/organization.entity';
import { SettingsService } from '../settings/settings.service';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import { CreateTicketDto, ListTicketsQueryDto, WaitTicketDto } from './dto/tickets.dto';
import { allowedActions, isOwner, seeAllScope, TicketAction } from './ticket-access';
import { TicketComment } from './ticket-comment.entity';
import { TicketCounter } from './ticket-counter.entity';
import { TicketEventType, TicketStatus, TransferStatus, WaitingReason } from './ticket-enums';
import { TicketEvent } from './ticket-event.entity';
import { TicketParticipant } from './ticket-participant.entity';
import { TicketTransfer } from './ticket-transfer.entity';
import { Ticket } from './ticket.entity';

const TICKET_COUNTER = 'ticket';
const NUMBER_PREFIX = 'SD-';
const NUMBER_DIGITS = 6;

interface PersonRef {
  id: string;
  fullName: string;
}

interface OrgRef {
  id: string;
  name: string;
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
  machineCode: string | null;
  organization: OrgRef;
  owner: PersonRef;
  createdBy: PersonRef;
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
  machineCode: string | null;
  customerName: string | null;
  customerPhone: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  organization: OrgRef;
  owner: PersonDetail;
  createdBy: PersonDetail;
  resolvedBy: PersonDetail | null;
  comments: Array<{ id: string; body: string; createdAt: Date; author: PersonDetail }>;
  transfers: Array<{
    id: string;
    fromUser: PersonRef;
    toUser: PersonRef;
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
  allowedActions: TicketAction[];
}

function formatNumber(value: number): string {
  return `${NUMBER_PREFIX}${String(value).padStart(NUMBER_DIGITS, '0')}`;
}

function toPersonRef(user: User): PersonRef {
  return { id: user.id, fullName: user.fullName };
}

function toPersonDetail(user: User): PersonDetail {
  return {
    id: user.id,
    fullName: user.fullName,
    role: user.role,
    organization: { id: user.organization.id, name: user.organization.name },
  };
}

function toOrgRef(organization: Organization): OrgRef {
  return { id: organization.id, name: organization.name };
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
    @InjectRepository(RefillerMachineAssignment)
    private readonly assignments: Repository<RefillerMachineAssignment>,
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
        machineCode,
        customerName: dto.customerName || null,
        customerPhone: dto.customerPhone || null,
        status: TicketStatus.OPEN,
        createdById: actor.id,
        ownerId: actor.id,
      });
      await manager.insert(TicketParticipant, { ticketId: id, userId: actor.id });
      await this.addEvent(manager, id, actor.id, TicketEventType.CREATED, null);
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

    if (query.view === 'mine') {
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
      this.applyVisibility(qb, actor, await this.settings.getSeeAllTicketRoles());
      if (organizationId) {
        qb.andWhere('ticket.organizationId = :organizationId', { organizationId });
      }
    }
    if (query.status) {
      qb.andWhere('ticket.status = :status', { status: query.status });
    }
    if (query.search) {
      const search = `%${escapeLike(query.search)}%`;
      qb.andWhere(
        new Brackets((inner) => {
          inner.where('ticket.number LIKE :search', { search }).orWhere('ticket.title LIKE :search', { search });
        }),
      );
    }
    const [rows, total] = await qb.getManyAndCount();
    const items = rows.map(
      (ticket): TicketListItem => ({
        id: ticket.id,
        number: ticket.number,
        title: ticket.title,
        status: ticket.status,
        waitingReason: ticket.waitingReason,
        machineCode: ticket.machineCode,
        organization: toOrgRef(ticket.organization),
        owner: toPersonRef(ticket.owner),
        createdBy: toPersonRef(ticket.createdBy),
        createdAt: ticket.createdAt,
        updatedAt: ticket.updatedAt,
      }),
    );
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async getDetail(actor: User, id: string): Promise<TicketDetail> {
    const roles = await this.settings.getSeeAllTicketRoles();
    const visible = await this.applyVisibility(this.tickets.createQueryBuilder('ticket'), actor, roles)
      .andWhere('ticket.id = :id', { id })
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

  // Owner-only action: 404 if the actor cannot see the ticket, 403 if they can but do not own it.
  // The ticket row is locked so two simultaneous actions cannot both win.
  private async runAction(
    actor: User,
    id: string,
    apply: (manager: EntityManager, ticket: Ticket) => Promise<void>,
  ): Promise<TicketDetail> {
    const roles = await this.settings.getSeeAllTicketRoles();
    await this.dataSource.transaction(async (manager) => {
      const visible = await this.applyVisibility(manager.createQueryBuilder(Ticket, 'ticket'), actor, roles)
        .andWhere('ticket.id = :id', { id })
        .getExists();
      if (!visible) {
        throw new NotFoundException('Ticket not found');
      }
      const ticket = await manager.findOne(Ticket, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }
      if (!isOwner(actor, ticket)) {
        throw new ForbiddenException('Only the owner can do this');
      }
      await apply(manager, ticket);
    });
    return this.loadDetail(actor, id);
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
      const assigned = await this.assignments.exists({
        where: { userId: actor.id, machineCode, endedAt: IsNull() },
      });
      if (!assigned) {
        throw new ForbiddenException('This machine is not assigned to you');
      }
    }
  }

  // Adds the "who can see this ticket" rule to a query on alias `ticket` (as an AND group).
  private applyVisibility<T extends object>(
    qb: SelectQueryBuilder<T>,
    actor: User,
    seeAllRoles: readonly UserRole[],
  ): SelectQueryBuilder<T> {
    const scope = seeAllScope(actor, seeAllRoles);
    if (scope === 'ALL_ORGANIZATIONS') {
      return qb.andWhere('1 = 1');
    }
    return qb.andWhere(
      new Brackets((rule) => {
        rule.where(
          'EXISTS (SELECT 1 FROM ticket_participants tp WHERE tp.ticket_id = ticket.id AND tp.user_id = :visActorId)',
          { visActorId: actor.id },
        );
        if (scope === 'OWN_ORGANIZATION') {
          rule.orWhere('ticket.organizationId = :visOrgId', { visOrgId: actor.organizationId });
        }
        if (actor.role === UserRole.REFILLER) {
          rule.orWhere(
            'ticket.organizationId = :visOrgId AND ticket.machineCode IN ' +
              '(SELECT a.machine_code FROM refiller_machine_assignments a WHERE a.user_id = :visActorId AND a.ended_at IS NULL)',
            { visOrgId: actor.organizationId },
          );
        }
      }),
    );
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
    const hasPending = transfers.some((transfer) => transfer.status === TransferStatus.PENDING);
    return {
      id: ticket.id,
      number: ticket.number,
      title: ticket.title,
      description: ticket.description,
      status: ticket.status,
      waitingReason: ticket.waitingReason,
      waitingNote: ticket.waitingNote,
      outcome: ticket.outcome,
      machineCode: ticket.machineCode,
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
      })),
      transfers: transfers.map((transfer) => ({
        id: transfer.id,
        fromUser: toPersonRef(transfer.fromUser),
        toUser: toPersonRef(transfer.toUser),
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
      allowedActions: allowedActions(actor, ticket, hasPending),
    };
  }
}
