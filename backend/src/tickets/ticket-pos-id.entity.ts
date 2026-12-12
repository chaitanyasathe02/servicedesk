import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Ticket } from './ticket.entity';

// POS IDs entered on a ticket (zero or more). A table, not a JSON column, so they can be searched.
@Entity('ticket_pos_ids')
@Index(['ticketId', 'posId'], { unique: true })
@Index(['posId'])
export class TicketPosId {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'ticket_id', type: 'char', length: 36 })
  ticketId: string;

  @ManyToOne(() => Ticket, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticket_id' })
  ticket: Ticket;

  @Column({ name: 'pos_id', type: 'varchar', length: 64 })
  posId: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;
}
