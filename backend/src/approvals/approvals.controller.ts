import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { Paginated } from '../common/pagination';
import { TicketDetail } from '../tickets/tickets.service';
import { User } from '../users/user.entity';
import { ApprovalListItem, ApprovalsService } from './approvals.service';
import {
  ApprovalReasonDto,
  ForwardApprovalDto,
  ListApprovalsQueryDto,
  RecordVerbalApprovalDto,
  RequestApprovalDto,
} from './dto/approvals.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get('approvals')
  list(@CurrentUser() actor: User, @Query() query: ListApprovalsQueryDto): Promise<Paginated<ApprovalListItem>> {
    return this.approvals.list(actor, query);
  }

  @Get('approvals/count')
  count(@CurrentUser() actor: User): Promise<{ count: number }> {
    return this.approvals.count(actor);
  }

  @Post('tickets/:id/approvals')
  request(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RequestApprovalDto,
  ): Promise<TicketDetail> {
    return this.approvals.request(actor, id, dto);
  }

  @Post('tickets/:id/approvals/verbal')
  recordVerbal(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordVerbalApprovalDto,
  ): Promise<TicketDetail> {
    return this.approvals.recordVerbal(actor, id, dto);
  }

  @Post('tickets/:id/approvals/:requestId/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ApprovalReasonDto,
  ): Promise<TicketDetail> {
    return this.approvals.approve(actor, id, requestId, dto);
  }

  @Post('tickets/:id/approvals/:requestId/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ApprovalReasonDto,
  ): Promise<TicketDetail> {
    return this.approvals.reject(actor, id, requestId, dto);
  }

  @Post('tickets/:id/approvals/:requestId/forward')
  @HttpCode(200)
  forward(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ForwardApprovalDto,
  ): Promise<TicketDetail> {
    return this.approvals.forward(actor, id, requestId, dto);
  }

  @Post('tickets/:id/approvals/:requestId/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ApprovalReasonDto,
  ): Promise<TicketDetail> {
    return this.approvals.cancel(actor, id, requestId, dto);
  }
}
