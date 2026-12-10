import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { Paginated } from '../common/pagination';
import { User } from '../users/user.entity';
import { CreateTicketDto, ListTicketsQueryDto, ResolveTicketDto, WaitTicketDto } from './dto/tickets.dto';
import { TicketDetail, TicketListItem, TicketsService } from './tickets.service';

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
}
