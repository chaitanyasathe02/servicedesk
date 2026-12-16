import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Paginated, pageOffset } from '../common/pagination';
import { TicketDetail, TicketsService } from '../tickets/tickets.service';
import { TicketParticipant } from '../tickets/ticket-participant.entity';
import { TicketEventType, TicketStatus, TransferStatus, WaitingReason } from '../tickets/ticket-enums';
import { TicketTransfer } from '../tickets/ticket-transfer.entity';
import { Ticket } from '../tickets/ticket.entity';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import { ApprovalAction, ApprovalStatus } from './approval-enums';
import {
  ApprovalPerson,
  activeReportingPersons,
  addApprovalEvent,
  addApprovalStep,
  cancelRequest,
  countOpenRequests,
} from './approval-records';
import { ApprovalRequest } from './approval-request.entity';
import {
  ApprovalListView,
  ApprovalReasonDto,
  ForwardApprovalDto,
  ListApprovalsQueryDto,
  RecordVerbalApprovalDto,
  RequestApprovalDto,
} from './dto/approvals.dto';

const REFILLER_MESSAGE = 'Refillers can only raise tickets and comment';
const ONLY_24BUY7_MESSAGE = 'Approvals are available for 24buy7 tickets only for now';
const ALREADY_ANSWERED_MESSAGE = 'This approval request has already been answered';
const MAX_OPEN_REQUESTS = 20;

export interface ApprovalListItem {
  id: string;
  ticket: { id: string; number: string; title: string };
  description: string;
  amount: number | null;
  status: ApprovalStatus;
  isVerbal: boolean;
  requestedBy: ApprovalPerson;
  currentApprover: ApprovalPerson;
  createdAt: Date;
  decidedAt: Date | null;
}

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tickets: TicketsService,
  ) {}

  // The owner asks one of their own reporting persons. The ticket goes to WAITING (reason APPROVAL).
  async request(actor: User, ticketId: string, dto: RequestApprovalDto): Promise<TicketDetail> {
    this.assertNotRefiller(actor);
    return this.tickets.runLocked(actor, ticketId, async (manager, ticket) => {
      await this.assertOwnerMayAsk(manager, actor, ticket);
      if ((await countOpenRequests(manager, ticket.id)) >= MAX_OPEN_REQUESTS) {
        throw new BadRequestException(`A ticket can have at most ${MAX_OPEN_REQUESTS} open approval requests`);
      }
      const approver = this.ownReportingPerson(actor, dto.approverId);
      const requestId = randomUUID();
      await manager.insert(ApprovalRequest, {
        id: requestId,
        ticketId: ticket.id,
        requestedById: actor.id,
        currentApproverId: approver.id,
        description: dto.description,
        amount: dto.amount ?? null,
        status: ApprovalStatus.PENDING,
      });
      await addApprovalStep(manager, requestId, actor.id, ApprovalAction.REQUESTED, approver.id, dto.description);
      await this.addParticipant(manager, ticket.id, approver.id);
      if (ticket.status !== TicketStatus.WAITING) {
        ticket.status = TicketStatus.WAITING;
        ticket.waitingReason = WaitingReason.APPROVAL;
        ticket.waitingNote = null;
        await manager.save(ticket);
        await addApprovalEvent(manager, ticket.id, actor.id, TicketEventType.WAITING, {
          reason: WaitingReason.APPROVAL,
          note: null,
        });
      }
      await addApprovalEvent(manager, ticket.id, actor.id, TicketEventType.APPROVAL_REQUESTED, {
        requestId,
        toUserId: approver.id,
        toUserName: approver.fullName,
        description: dto.description,
        amount: dto.amount ?? null,
      });
    });
  }

  // The owner records that a reporting person approved by word of mouth. Already APPROVED; status is unchanged.
  async recordVerbal(actor: User, ticketId: string, dto: RecordVerbalApprovalDto): Promise<TicketDetail> {
    this.assertNotRefiller(actor);
    return this.tickets.runLocked(actor, ticketId, async (manager, ticket) => {
      await this.assertOwnerMayAsk(manager, actor, ticket);
      const approver = this.ownReportingPerson(actor, dto.approverId);
      const requestId = randomUUID();
      await manager.insert(ApprovalRequest, {
        id: requestId,
        ticketId: ticket.id,
        requestedById: actor.id,
        currentApproverId: approver.id,
        description: dto.note,
        amount: null,
        status: ApprovalStatus.APPROVED,
        isVerbal: true,
        decidedById: approver.id,
        decisionReason: dto.note,
        decidedAt: new Date(),
      });
      await addApprovalStep(manager, requestId, actor.id, ApprovalAction.VERBAL_RECORDED, approver.id, dto.note);
      await this.addParticipant(manager, ticket.id, approver.id);
      await addApprovalEvent(manager, ticket.id, actor.id, TicketEventType.APPROVAL_VERBAL, {
        requestId,
        toUserId: approver.id,
        toUserName: approver.fullName,
        note: dto.note,
      });
    });
  }

  approve(actor: User, ticketId: string, requestId: string, dto: ApprovalReasonDto): Promise<TicketDetail> {
    return this.decide(actor, ticketId, requestId, dto.reason, ApprovalStatus.APPROVED);
  }

  reject(actor: User, ticketId: string, requestId: string, dto: ApprovalReasonDto): Promise<TicketDetail> {
    return this.decide(actor, ticketId, requestId, dto.reason, ApprovalStatus.REJECTED);
  }

  // The current approver sends the request up to one of their own reporting persons.
  forward(actor: User, ticketId: string, requestId: string, dto: ForwardApprovalDto): Promise<TicketDetail> {
    return this.answer(actor, ticketId, requestId, async (manager, ticket, request) => {
      const people = activeReportingPersons(actor);
      if (people.length === 0) {
        throw new BadRequestException('You have no one to send this up to');
      }
      const target = people.find((p) => p.id === dto.toUserId && p.id !== request.requestedById);
      if (!target) {
        throw new BadRequestException('You can only send this up to one of your reporting persons');
      }
      await manager.update(ApprovalRequest, request.id, { currentApproverId: target.id });
      await addApprovalStep(manager, request.id, actor.id, ApprovalAction.FORWARDED, target.id, dto.note);
      await this.addParticipant(manager, ticket.id, target.id);
      await addApprovalEvent(manager, ticket.id, actor.id, TicketEventType.APPROVAL_FORWARDED, {
        requestId: request.id,
        toUserId: target.id,
        toUserName: target.fullName,
        note: dto.note,
      });
    });
  }

  // The owner withdraws an open request.
  cancel(actor: User, ticketId: string, requestId: string, dto: ApprovalReasonDto): Promise<TicketDetail> {
    this.assertNotRefiller(actor);
    return this.tickets.runLocked(actor, ticketId, async (manager, ticket) => {
      if (ticket.ownerId !== actor.id) {
        throw new ForbiddenException('Only the owner can do this');
      }
      const request = await this.lockedRequest(manager, ticket.id, requestId);
      if (request.status !== ApprovalStatus.PENDING) {
        throw new ConflictException(ALREADY_ANSWERED_MESSAGE);
      }
      await cancelRequest(manager, request, actor.id, dto.reason);
    });
  }

  async list(actor: User, query: ListApprovalsQueryDto): Promise<Paginated<ApprovalListItem>> {
    const qb = this.dataSource
      .getRepository(ApprovalRequest)
      .createQueryBuilder('request')
      .innerJoinAndSelect('request.ticket', 'ticket')
      .innerJoinAndSelect('request.requestedBy', 'requestedBy')
      .innerJoinAndSelect('request.currentApprover', 'currentApprover')
      .skip(pageOffset(query))
      .take(query.pageSize);
    if (query.view === ApprovalListView.WAITING) {
      qb.where('request.currentApproverId = :actorId AND request.status = :pending', {
        actorId: actor.id,
        pending: ApprovalStatus.PENDING,
      }).orderBy('request.createdAt', 'ASC');
    } else if (query.view === ApprovalListView.SENT) {
      qb.where('request.requestedById = :actorId', { actorId: actor.id }).orderBy('request.createdAt', 'DESC');
    } else {
      qb.where('request.status <> :pending', { pending: ApprovalStatus.PENDING })
        .andWhere(
          '(request.requestedById = :actorId OR EXISTS (SELECT 1 FROM approval_steps s WHERE s.request_id = request.id AND (s.actor_id = :actorId OR s.to_user_id = :actorId)))',
          { actorId: actor.id },
        )
        .orderBy('request.decidedAt', 'DESC');
    }
    qb.addOrderBy('request.id', 'ASC');
    const [rows, total] = await qb.getManyAndCount();
    return {
      items: rows.map(
        (r): ApprovalListItem => ({
          id: r.id,
          ticket: { id: r.ticket.id, number: r.ticket.number, title: r.ticket.title },
          description: r.description,
          amount: r.amount,
          status: r.status,
          isVerbal: r.isVerbal,
          requestedBy: { id: r.requestedBy.id, fullName: r.requestedBy.fullName },
          currentApprover: { id: r.currentApprover.id, fullName: r.currentApprover.fullName },
          createdAt: r.createdAt,
          decidedAt: r.decidedAt,
        }),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async count(actor: User): Promise<{ count: number }> {
    const count = await this.dataSource.getRepository(ApprovalRequest).count({
      where: { currentApproverId: actor.id, status: ApprovalStatus.PENDING },
    });
    return { count };
  }

  private decide(
    actor: User,
    ticketId: string,
    requestId: string,
    reason: string,
    status: ApprovalStatus.APPROVED | ApprovalStatus.REJECTED,
  ): Promise<TicketDetail> {
    return this.answer(actor, ticketId, requestId, async (manager, ticket, request) => {
      const approved = status === ApprovalStatus.APPROVED;
      await manager.update(ApprovalRequest, request.id, {
        status,
        decidedById: actor.id,
        decisionReason: reason,
        decidedAt: new Date(),
      });
      await addApprovalStep(
        manager,
        request.id,
        actor.id,
        approved ? ApprovalAction.APPROVED : ApprovalAction.REJECTED,
        null,
        reason,
      );
      await addApprovalEvent(
        manager,
        ticket.id,
        actor.id,
        approved ? TicketEventType.APPROVAL_APPROVED : TicketEventType.APPROVAL_REJECTED,
        { requestId: request.id, reason },
      );
    });
  }

  // Locks the ticket, then the request; only the request's current approver may answer, once.
  private answer(
    actor: User,
    ticketId: string,
    requestId: string,
    apply: (manager: EntityManager, ticket: Ticket, request: ApprovalRequest) => Promise<void>,
  ): Promise<TicketDetail> {
    this.assertNotRefiller(actor);
    return this.tickets.runLocked(actor, ticketId, async (manager, ticket) => {
      const request = await this.lockedRequest(manager, ticket.id, requestId);
      if (request.status !== ApprovalStatus.PENDING) {
        throw new ConflictException(ALREADY_ANSWERED_MESSAGE);
      }
      if (request.currentApproverId !== actor.id) {
        throw new ForbiddenException('Only the current approver can answer this request');
      }
      await apply(manager, ticket, request);
    });
  }

  private async lockedRequest(manager: EntityManager, ticketId: string, requestId: string): Promise<ApprovalRequest> {
    const request = await manager.findOne(ApprovalRequest, {
      where: { id: requestId, ticketId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!request) {
      throw new NotFoundException('Approval request not found');
    }
    return request;
  }

  // Owner of a 24buy7 ticket that is not resolved and has no transfer waiting.
  private async assertOwnerMayAsk(manager: EntityManager, actor: User, ticket: Ticket): Promise<void> {
    if (ticket.ownerId !== actor.id) {
      throw new ForbiddenException('Only the owner can do this');
    }
    const organization = await manager.findOneOrFail(Ticket, {
      where: { id: ticket.id },
      relations: { organization: true },
    });
    if (!organization.organization.isParent) {
      throw new BadRequestException(ONLY_24BUY7_MESSAGE);
    }
    if (ticket.status === TicketStatus.RESOLVED) {
      throw new ConflictException('A resolved ticket cannot ask for approval');
    }
    const pendingTransfer = await manager.findOne(TicketTransfer, {
      where: { ticketId: ticket.id, status: TransferStatus.PENDING },
      lock: { mode: 'pessimistic_read' },
    });
    if (pendingTransfer) {
      throw new ConflictException('A transfer is pending');
    }
  }

  private ownReportingPerson(actor: User, personId: string): ApprovalPerson {
    const person = activeReportingPersons(actor).find((p) => p.id === personId);
    if (!person) {
      throw new BadRequestException('Choose one of your reporting persons');
    }
    return person;
  }

  private assertNotRefiller(actor: User): void {
    if (actor.role === UserRole.REFILLER) {
      throw new ForbiddenException(REFILLER_MESSAGE);
    }
  }

  // The approver may open the ticket from now on (even if normal visibility would not allow it).
  private async addParticipant(manager: EntityManager, ticketId: string, userId: string): Promise<void> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(TicketParticipant)
      .values({ ticketId, userId })
      .orIgnore()
      .execute();
  }
}
