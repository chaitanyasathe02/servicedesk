import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SettingsModule } from '../settings/settings.module';
import { ApprovalRequest } from '../approvals/approval-request.entity';
import { TicketTransfer } from '../tickets/ticket-transfer.entity';
import { Ticket } from '../tickets/ticket.entity';
import { OverviewController } from './overview.controller';
import { OverviewService } from './overview.service';

@Module({
  imports: [TypeOrmModule.forFeature([Ticket, TicketTransfer, ApprovalRequest]), SettingsModule],
  controllers: [OverviewController],
  providers: [OverviewService],
})
export class OverviewModule {}
