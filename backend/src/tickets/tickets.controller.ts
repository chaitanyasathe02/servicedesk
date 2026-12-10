import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { Paginated } from '../common/pagination';
import { User } from '../users/user.entity';
import {
  CommentTicketDto,
  CreateTicketDto,
  ListTicketsQueryDto,
  RejectTransferDto,
  ReopenTicketDto,
  ResolveTicketDto,
  TransferCandidatesQueryDto,
  TransferTicketDto,
  WaitTicketDto,
} from './dto/tickets.dto';
import { TicketDetail, TicketListItem, TicketsService, TransferCandidate } from './tickets.service';

@Controller('tickets')
@UseGuards(JwtAuthGuard)
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Post()
  create(@CurrentUser() actor: User, @Body() dto: CreateTicketDto): Promise<TicketDetail> {
    return this.tickets.create(actor, dto);
  }

  @Get()
  list(@CurrentUser() actor: User, @Query() query: ListTicketsQueryDto): Promise<Paginated<TicketListItem>> {
    return this.tickets.list(actor, query);
  }

  @Get('incoming/count')
  incomingCount(@CurrentUser() actor: User): Promise<{ count: number }> {
    return this.tickets.incomingCount(actor);
  }

  @Get(':id/transfer-candidates')
  transferCandidates(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: TransferCandidatesQueryDto,
  ): Promise<{ items: TransferCandidate[] }> {
    return this.tickets.transferCandidates(actor, id, query);
  }

  @Get(':id')
  get(@CurrentUser() actor: User, @Param('id', ParseUUIDPipe) id: string): Promise<TicketDetail> {
    return this.tickets.getDetail(actor, id);
  }

  @Post(':id/start')
  @HttpCode(200)
  start(@CurrentUser() actor: User, @Param('id', ParseUUIDPipe) id: string): Promise<TicketDetail> {
    return this.tickets.start(actor, id);
  }

  @Post(':id/wait')
  @HttpCode(200)
  wait(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WaitTicketDto,
  ): Promise<TicketDetail> {
    return this.tickets.wait(actor, id, dto);
  }

  @Post(':id/resume')
  @HttpCode(200)
  resume(@CurrentUser() actor: User, @Param('id', ParseUUIDPipe) id: string): Promise<TicketDetail> {
    return this.tickets.resume(actor, id);
  }

  @Post(':id/resolve')
  @HttpCode(200)
  resolve(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveTicketDto,
  ): Promise<TicketDetail> {
    return this.tickets.resolve(actor, id, dto.outcome);
  }

  @Post(':id/comments')
  comment(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CommentTicketDto,
  ): Promise<TicketDetail> {
    return this.tickets.comment(actor, id, dto.body);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  reopen(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReopenTicketDto,
  ): Promise<TicketDetail> {
    return this.tickets.reopen(actor, id, dto.reason);
  }

  @Post(':id/transfers')
  transfer(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferTicketDto,
  ): Promise<TicketDetail> {
    return this.tickets.transfer(actor, id, dto);
  }

  @Post(':id/transfers/:transferId/accept')
  @HttpCode(200)
  acceptTransfer(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('transferId', ParseUUIDPipe) transferId: string,
  ): Promise<TicketDetail> {
    return this.tickets.acceptTransfer(actor, id, transferId);
  }

  @Post(':id/transfers/:transferId/reject')
  @HttpCode(200)
  rejectTransfer(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('transferId', ParseUUIDPipe) transferId: string,
    @Body() dto: RejectTransferDto,
  ): Promise<TicketDetail> {
    return this.tickets.rejectTransfer(actor, id, transferId, dto);
  }

  @Post(':id/transfers/:transferId/withdraw')
  @HttpCode(200)
  withdrawTransfer(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('transferId', ParseUUIDPipe) transferId: string,
  ): Promise<TicketDetail> {
    return this.tickets.withdrawTransfer(actor, id, transferId);
  }
}
