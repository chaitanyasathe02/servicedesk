import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '../users/user.entity';
import { TransferStatus, TransferTeam } from './ticket-enums';
import { Ticket } from './ticket.entity';

@Entity('ticket_transfers')
@Index(['toUserId', 'status'])
@Index('IDX_ticket_transfers_team_status', ['toTeam', 'status'])
@Index(['ticketId', 'createdAt'])
export class TicketTransfer {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'ticket_id', type: 'char', length: 36 })
  ticketId: string;

  @ManyToOne(() => Ticket, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticket_id' })
  ticket: Ticket;

  @Column({ name: 'from_user_id', type: 'char', length: 36 })
  fromUserId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'from_user_id' })
  fromUser: User;

  // A person, or (while pending) null when the transfer is addressed to a team. On accept of a team
  // transfer the accepting person is stored here. A CHECK keeps exactly one of toUserId/toTeam set while pending.
  @Column({ name: 'to_user_id', type: 'char', length: 36, nullable: true })
  toUserId: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'to_user_id' })
  toUser: User | null;

  @Column({ name: 'to_team', type: 'enum', enum: TransferTeam, nullable: true })
  toTeam: TransferTeam | null;

  @Column({ name: 'is_escalation', type: 'boolean', default: false })
  isEscalation: boolean;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note: string | null;

  @Column({ type: 'enum', enum: TransferStatus, default: TransferStatus.PENDING })
  status: TransferStatus;

  @Column({ name: 'response_reason', type: 'varchar', length: 500, nullable: true })
  responseReason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @Column({ name: 'responded_at', type: 'datetime', precision: 6, nullable: true })
  respondedAt: Date | null;

  // Filled by MySQL (VIRTUAL, because MySQL forbids ON DELETE CASCADE on a column used by a STORED generated column). The unique index allows only ONE pending transfer per ticket, even under
  // concurrent requests; answered rows are NULL, so history never collides.
  @Column({
    name: 'active_key',
    type: 'varchar',
    length: 36,
    nullable: true,
    unique: true,
    select: false,
    generatedType: 'VIRTUAL',
    asExpression: "CASE WHEN `status` = 'PENDING' THEN `ticket_id` END",
  })
  activeKey: string | null;
}
