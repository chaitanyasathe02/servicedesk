import { join } from 'path';
import { DataSourceOptions } from 'typeorm';
import { ApprovalRequest } from '../approvals/approval-request.entity';
import { ApprovalStep } from '../approvals/approval-step.entity';
import { RefreshToken } from '../auth/refresh-token.entity';
import { MachineReference } from '../machines/machine-reference.entity';
import { RefillerMachineAssignment } from '../machines/refiller-machine-assignment.entity';
import { Organization } from '../organizations/organization.entity';
import { AppSetting } from '../settings/app-setting.entity';
import { TicketComment } from '../tickets/ticket-comment.entity';
import { TicketCounter } from '../tickets/ticket-counter.entity';
import { TicketEvent } from '../tickets/ticket-event.entity';
import { TicketPosId } from '../tickets/ticket-pos-id.entity';
import { TicketParticipant } from '../tickets/ticket-participant.entity';
import { TicketTransfer } from '../tickets/ticket-transfer.entity';
import { Ticket } from '../tickets/ticket.entity';
import { User } from '../users/user.entity';

export const ENTITIES = [
  Organization,
  User,
  RefreshToken,
  MachineReference,
  RefillerMachineAssignment,
  Ticket,
  TicketCounter,
  TicketTransfer,
  TicketComment,
  TicketEvent,
  TicketParticipant,
  TicketPosId,
  AppSetting,
  ApprovalRequest,
  ApprovalStep,
];

export interface DatabaseSettings {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  allowPublicKeyRetrieval: boolean;
}

export function buildTypeOrmOptions(settings: DatabaseSettings): DataSourceOptions {
  const { allowPublicKeyRetrieval, ...connection } = settings;
  return {
    type: 'mysql',
    ...connection,
    // Local Docker only. Production must connect over TLS instead.
    extra: { allowPublicKeyRetrieval },
    entities: ENTITIES,
    migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
    synchronize: false,
    charset: 'utf8mb4_unicode_ci',
    timezone: 'Z',
  };
}
