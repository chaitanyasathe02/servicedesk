import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../organizations/organization.entity';
import { ApproverTitle } from './approver-title';
import { UserRole } from './user-role';

@Entity('users')
@Index(['organizationId', 'fullName'])
export class User {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255, select: false })
  passwordHash: string;

  @Column({ name: 'full_name', type: 'varchar', length: 255 })
  fullName: string;

  @Column({ name: 'organization_id', type: 'char', length: 36 })
  organizationId: string;

  @ManyToOne(() => Organization, (organization) => organization.users, { nullable: false })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ type: 'enum', enum: UserRole })
  role: UserRole;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  // An extra duty on top of the role (not a role): receives the Customer Support team queue.
  @Column({ name: 'is_customer_support', type: 'boolean', default: false })
  isCustomerSupport: boolean;

  // Set by a Super Admin on 24buy7 users who can be asked for approval. NULL = not an approver.
  @Column({ name: 'approver_title', type: 'enum', enum: ApproverTitle, nullable: true })
  approverTitle: ApproverTitle | null;

  // The people this user escalates to (and, later, asks for approval). Set by a Super Admin; see
  // UsersService.replaceReportingPersons. Stored in user_reporting_persons; written there with SQL, read as a relation.
  @ManyToMany(() => User)
  @JoinTable({
    name: 'user_reporting_persons',
    joinColumn: { name: 'user_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'reporting_person_id', referencedColumnName: 'id' },
  })
  reportingPersons: User[];

  // Access tokens issued before this moment are refused (see JwtStrategy). Set when someone else changes the login.
  @Column({ name: 'credentials_changed_at', type: 'datetime', precision: 6, nullable: true })
  credentialsChangedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt: Date;
}




