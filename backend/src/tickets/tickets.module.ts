import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MachinesModule } from '../machines/machines.module';
import { RefillerMachineAssignment } from '../machines/refiller-machine-assignment.entity';
import { Organization } from '../organizations/organization.entity';
import { SettingsModule } from '../settings/settings.module';
import { TicketRetentionService } from './ticket-retention.service';
import { TicketComment } from './ticket-comment.entity';
import { TicketEvent } from './ticket-event.entity';
import { TicketTransfer } from './ticket-transfer.entity';
import { Ticket } from './ticket.entity';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Ticket,
      TicketComment,
      TicketEvent,
      TicketTransfer,
      Organization,
      RefillerMachineAssignment,
    ]),
    MachinesModule,
    SettingsModule,
  ],
  controllers: [TicketsController],
  providers: [TicketsService, TicketRetentionService],
  exports: [TicketsService],
})
export class TicketsModule {}
