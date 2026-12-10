import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../users/user.entity';
import { TicketEventType } from './ticket-enums';
import { Ticket } from './ticket.entity';

// Append-only history: the app only inserts rows here, never updates or deletes them.
@Entity('ticket_events')
@Index(['ticketId', 'id'])
export class TicketEvent {
  // bigint comes back from MySQL as a string.
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ name: 'ticket_id', type: 'char', length: 36 })
  ticketId: string;

  @ManyToOne(() => Ticket, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticket_id' })
  ticket: Ticket;

  @Column({ name: 'actor_id', type: 'char', length: 36 })
  actorId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'actor_id' })
  actor: User;

  @Column({ type: 'enum', enum: TicketEventType })
  type: TicketEventType;

  @Column({ type: 'json', nullable: true })
  details: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;
}
