import { Column, Entity, PrimaryColumn } from 'typeorm';

// One row named 'ticket'. It is locked with SELECT ... FOR UPDATE inside the
// ticket-creating transaction, so ticket numbers stay unique under concurrent creation.
@Entity('ticket_counters')
export class TicketCounter {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  name: string;

  @Column({ name: 'next_value', type: 'int', unsigned: true })
  nextValue: number;
}
