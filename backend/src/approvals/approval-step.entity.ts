import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../users/user.entity';
import { ApprovalAction } from './approval-enums';
import { ApprovalRequest } from './approval-request.entity';

// Append-only: the app only inserts rows here, never updates or deletes them.
@Entity('approval_steps')
@Index('IDX_approval_steps_request', ['requestId', 'id'])
export class ApprovalStep {
  // bigint comes back from MySQL as a string.
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ name: 'request_id', type: 'char', length: 36 })
  requestId: string;

  @ManyToOne(() => ApprovalRequest, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'request_id' })
  request: ApprovalRequest;

  @Column({ name: 'actor_id', type: 'char', length: 36 })
  actorId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'actor_id' })
  actor: User;

  @Column({ type: 'enum', enum: ApprovalAction })
  action: ApprovalAction;

  @Column({ name: 'to_user_id', type: 'char', length: 36, nullable: true })
  toUserId: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'to_user_id' })
  toUser: User | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;
}
