import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../organizations/organization.entity';
import { User } from '../users/user.entity';
import { TicketStatus, TicketType, WaitingReason } from './ticket-enums';

@Entity('tickets')
@Index(['organizationId', 'status', 'updatedAt'])
@Index(['ownerId', 'status'])
@Index(['organizationId', 'machineCode'])
@Index(['status', 'resolvedAt'])
export class Ticket {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  // Human-readable number (format later, for example SD-000001).
  @Column({ type: 'varchar', length: 16, unique: true })
  number: string;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, { nullable: false })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'enum', enum: TicketType })
  type: TicketType;

  @Column({ name: 'machine_code', type: 'varchar', length: 32, nullable: true })
  machineCode: string | null;

  @Column({ name: 'customer_name', type: 'varchar', length: 255, nullable: true })
  customerName: string | null;

  @Column({ name: 'customer_phone', type: 'varchar', length: 32, nullable: true })
  customerPhone: string | null;

  @Column({ type: 'enum', enum: TicketStatus, default: TicketStatus.OPEN })
  status: TicketStatus;

  @Column({ name: 'waiting_reason', type: 'enum', enum: WaitingReason, nullable: true })
  waitingReason: WaitingReason | null;

  @Column({ name: 'waiting_note', type: 'varchar', length: 500, nullable: true })
  waitingNote: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  outcome: string | null;

  @Column({ name: 'created_by_id', type: 'char', length: 36 })
  createdById: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User;

  @Column({ name: 'owner_id', type: 'char', length: 36 })
  ownerId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'owner_id' })
  owner: User;

  @Column({ name: 'resolved_by_id', type: 'char', length: 36, nullable: true })
  resolvedById: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'resolved_by_id' })
  resolvedBy: User | null;

  @Column({ name: 'resolved_at', type: 'datetime', precision: 6, nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt: Date;
}
