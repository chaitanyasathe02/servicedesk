import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '../users/user.entity';
import { Ticket } from './ticket.entity';

// Comments are never updated or deleted by the app (only removed with their ticket by retention).
@Entity('ticket_comments')
@Index(['ticketId', 'createdAt'])
export class TicketComment {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'ticket_id', type: 'char', length: 36 })
  ticketId: string;

  @ManyToOne(() => Ticket, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticket_id' })
  ticket: Ticket;

  @Column({ name: 'author_id', type: 'char', length: 36 })
  authorId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'author_id' })
  author: User;

  @Column({ type: 'text' })
  body: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;
}
