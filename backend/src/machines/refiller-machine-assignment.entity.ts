import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Organization } from '../organizations/organization.entity';
import { User } from '../users/user.entity';

@Entity('refiller_machine_assignments')
@Index(['organizationId', 'assignedAt'])
export class RefillerMachineAssignment {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, { nullable: false })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ name: 'machine_code', type: 'varchar', length: 32 })
  machineCode: string;

  @Column({ name: 'assigned_at', type: 'datetime', precision: 6 })
  assignedAt: Date;

  @Column({ name: 'ended_at', type: 'datetime', precision: 6, nullable: true })
  endedAt: Date | null;

  // Filled by MySQL. The unique index allows only one active assignment per refiller and machine;
  // ended rows are NULL, so history never collides.
  @Column({
    name: 'active_key',
    type: 'varchar',
    length: 69,
    nullable: true,
    unique: true,
    select: false,
    generatedType: 'STORED',
    asExpression: "CASE WHEN `ended_at` IS NULL THEN CONCAT(`user_id`, ':', `machine_code`) END",
  })
  activeKey: string | null;

  @Column({ name: 'assigned_by', type: 'char', length: 36 })
  assignedBy: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'assigned_by' })
  assignedByUser: User;
}


