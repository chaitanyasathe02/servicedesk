import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { User } from '../users/user.entity';
import { ApprovalsService, ApproverSummary } from './approvals.service';

@Controller('approvers')
@UseGuards(JwtAuthGuard)
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  list(@CurrentUser() actor: User): Promise<ApproverSummary[]> {
    return this.approvals.listApprovers(actor);
  }
}
