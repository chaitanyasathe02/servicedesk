import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Ticket } from '../tickets/ticket.entity';
import { User } from '../users/user.entity';
import { ApprovalStatus } from './approval-enums';

// One request for approval on a ticket. The current approver changes when it is sent up; the owner keeps the ticket.
@Entity('approval_requests')
@Index('IDX_approval_requests_approver_status', ['currentApproverId', 'status'])
@Index('IDX_approval_requests_requester', ['requestedById', 'createdAt'])
@Index('IDX_approval_requests_ticket', ['ticketId', 'createdAt'])
export class ApprovalRequest {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'ticket_id', type: 'char', length: 36 })
  ticketId: string;

  @ManyToOne(() => Ticket, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticket_id' })
  ticket: Ticket;

  @Column({ name: 'requested_by_id', type: 'char', length: 36 })
  requestedById: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'requested_by_id' })
  requestedBy: User;

  @Column({ name: 'current_approver_id', type: 'char', length: 36 })
  currentApproverId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'current_approver_id' })
  currentApprover: User;

  @Column({ type: 'varchar', length: 1000 })
  description: string;

  // Rupees. DECIMAL comes back from MySQL as a string, so it is converted to a number.
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: {
      to: (value: number | null | undefined) => value,
      from: (value: string | null) => (value === null ? null : Number(value)),
    },
  })
  amount: number | null;

  @Column({ type: 'enum', enum: ApprovalStatus, default: ApprovalStatus.PENDING })
  status: ApprovalStatus;

  @Column({ name: 'is_verbal', type: 'boolean', default: false })
  isVerbal: boolean;

  @Column({ name: 'decided_by_id', type: 'char', length: 36, nullable: true })
  decidedById: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'decided_by_id' })
  decidedBy: User | null;

  @Column({ name: 'decision_reason', type: 'varchar', length: 1000, nullable: true })
  decisionReason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @Column({ name: 'decided_at', type: 'datetime', precision: 6, nullable: true })
  decidedAt: Date | null;
}
