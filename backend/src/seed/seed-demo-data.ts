import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager, In } from 'typeorm';
import { MachineReference } from '../machines/machine-reference.entity';
import { RefillerMachineAssignment } from '../machines/refiller-machine-assignment.entity';
import { Organization } from '../organizations/organization.entity';
import { ApproverTitle } from '../users/approver-title';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SeedResult {
  seeded: boolean;
  logins: string[];
}

const SUPPORT_EMAIL = 'support@24buy7.test';

interface ExtraDutyUser {
  email: string;
  fullName: string;
  isCustomerSupport?: boolean;
  approverTitle?: ApproverTitle;
}

// Demo 24buy7 staff with an extra duty (Customer Support, approver titles). Also added to databases
// seeded before the feature existed. Idempotent: skipped when the email already exists.
const EXTRA_DUTY_USERS: ExtraDutyUser[] = [
  { email: SUPPORT_EMAIL, fullName: 'Priya Support', isCustomerSupport: true },
  { email: 'ops@24buy7.test', fullName: 'Omkar Ops', approverTitle: ApproverTitle.OPERATIONS_HEAD },
  { email: 'finance@24buy7.test', fullName: 'Farah Finance', approverTitle: ApproverTitle.FINANCE_HEAD },
];

async function ensureExtraDutyUsers(manager: EntityManager, parent: Organization, passwordHash: string): Promise<void> {
  const userRepo = manager.getRepository(User);
  for (const def of EXTRA_DUTY_USERS) {
    if (await userRepo.exists({ where: { email: def.email } })) {
      continue;
    }
    await userRepo.save(
      userRepo.create({
        id: randomUUID(),
        email: def.email,
        passwordHash,
        fullName: def.fullName,
        role: UserRole.STAFF,
        organizationId: parent.id,
        isActive: true,
        isCustomerSupport: def.isCustomerSupport ?? false,
        approverTitle: def.approverTitle ?? null,
      }),
    );
  }
}

export async function seedDemoData(
  dataSource: DataSource,
  password: string,
  bcryptRounds: number,
): Promise<SeedResult> {
  const passwordHash = await bcrypt.hash(password, bcryptRounds);

  return dataSource.transaction(async (manager) => {
    const existing = await manager.getRepository(Organization).findOne({ where: { isParent: true } });
    if (existing) {
      await ensureExtraDutyUsers(manager, existing, passwordHash);
      return { seeded: false, logins: [] };
    }

    const orgRepo = manager.getRepository(Organization);
    const parent = await orgRepo.save(orgRepo.create({ id: randomUUID(), name: '24buy7', isParent: true }));
    const grabbit = await orgRepo.save(
      orgRepo.create({ id: randomUUID(), name: 'Grabbit Demo', isParent: false }),
    );

    const userDefs: Array<[string, UserRole, Organization, string]> = [
      ['admin@24buy7.test', UserRole.ADMIN, parent, 'Asha Admin'],
      ['director@24buy7.test', UserRole.DIRECTOR, parent, 'Dev Director'],
      ['staff@24buy7.test', UserRole.STAFF, parent, 'Sam Staff'],
      ['manager@grabbit.test', UserRole.MANAGER, grabbit, 'Meera Manager'],
      ['staff@grabbit.test', UserRole.STAFF, grabbit, 'Gita Staff'],
      ['ravi.refiller@example.com', UserRole.REFILLER, parent, 'Ravi Refiller'],
      ['ravi.refiller+1@example.com', UserRole.REFILLER, grabbit, 'Ravi Refiller'],
    ];
    const userRepo = manager.getRepository(User);
    const users = new Map<string, User>();
    for (const [email, role, organization, fullName] of userDefs) {
      const saved = await userRepo.save(
        userRepo.create({
          id: randomUUID(),
          email,
          passwordHash,
          fullName,
          role,
          organizationId: organization.id,
          isActive: true,
        }),
      );
      users.set(email, saved);
    }

    await ensureExtraDutyUsers(manager, parent, passwordHash);

    const machineDefs: Array<[string, string, string, Organization]> = [
      ['30089', 'Andheri Station', 'Andheri East, Mumbai', parent],
      ['30090', 'BKC Office Tower', 'Bandra Kurla Complex, Mumbai', parent],
      ['30091', 'Powai Mall', 'Powai, Mumbai', parent],
      ['40001', 'Grabbit Lower Parel', 'Lower Parel, Mumbai', grabbit],
      ['40002', 'Grabbit Thane', 'Thane West', grabbit],
    ];
    const machineRepo = manager.getRepository(MachineReference);
    for (const [machineCode, displayName, location, organization] of machineDefs) {
      await machineRepo.save(
        machineRepo.create({
          id: randomUUID(),
          machineCode,
          displayName,
          location,
          organizationId: organization.id,
        }),
      );
    }

    const admin = users.get('admin@24buy7.test') as User;
    const ravi = users.get('ravi.refiller@example.com') as User;
    const ravi1 = users.get('ravi.refiller+1@example.com') as User;
    const now = Date.now();
    const assignmentDefs: Array<[User, Organization, string, Date, Date | null]> = [
      [ravi, parent, '30089', new Date(now - 20 * DAY_MS), null],
      [ravi, parent, '30090', new Date(now - 20 * DAY_MS), null],
      [ravi, parent, '30091', new Date(now - 30 * DAY_MS), new Date(now - 10 * DAY_MS)],
      [ravi1, grabbit, '40001', new Date(now - 5 * DAY_MS), null],
    ];
    const assignmentRepo = manager.getRepository(RefillerMachineAssignment);
    for (const [refiller, organization, machineCode, assignedAt, endedAt] of assignmentDefs) {
      await assignmentRepo.save(
        assignmentRepo.create({
          id: randomUUID(),
          userId: refiller.id,
          organizationId: organization.id,
          machineCode,
          assignedAt,
          endedAt,
          assignedBy: admin.id,
        }),
      );
    }

    return { seeded: true, logins: [...userDefs.map(([email]) => email), ...EXTRA_DUTY_USERS.map((u) => u.email)] };
  });
}

// Demo reporting chain: [person, their reporting persons]. Only fills in people who have none yet, so it is
// safe to run on every seed and never overrides a chain set in the app. Sam Staff has two, to show the choice.
const REPORTING_CHAIN: Array<[string, string[]]> = [
  ['staff@24buy7.test', ['admin@24buy7.test', 'ops@24buy7.test']],
  ['support@24buy7.test', ['admin@24buy7.test']],
  ['ops@24buy7.test', ['admin@24buy7.test']],
  ['finance@24buy7.test', ['admin@24buy7.test']],
  ['admin@24buy7.test', ['director@24buy7.test']],
  ['staff@grabbit.test', ['manager@grabbit.test']],
  ['manager@snackbay.test', ['admin@snackbay.test']],
  ['manager@quickbitevending.test', ['admin@quickbitevending.test']],
  ['manager@chaipointkiosks.test', ['admin@chaipointkiosks.test']],
  ['manager@metromunch.test', ['admin@metromunch.test']],
];

export async function seedReportingChain(dataSource: DataSource): Promise<void> {
  const userRepo = dataSource.getRepository(User);
  for (const [email, personEmails] of REPORTING_CHAIN) {
    const person = await userRepo.findOne({ where: { email }, relations: { reportingPersons: true } });
    if (!person || person.reportingPersons.length > 0) {
      continue;
    }
    const bosses = await userRepo.find({ where: { email: In(personEmails) } });
    for (const boss of bosses) {
      await dataSource.query('INSERT INTO user_reporting_persons (user_id, reporting_person_id) VALUES (?, ?)', [
        person.id,
        boss.id,
      ]);
    }
  }
}
