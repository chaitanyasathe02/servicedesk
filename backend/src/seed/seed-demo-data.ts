import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager } from 'typeorm';
import { MachineReference } from '../machines/machine-reference.entity';
import { RefillerMachineAssignment } from '../machines/refiller-machine-assignment.entity';
import { Organization } from '../organizations/organization.entity';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SeedResult {
  seeded: boolean;
  logins: string[];
}

const SUPPORT_EMAIL = 'support@24buy7.test';

// The Customer Support demo user; also added to databases seeded before the feature existed.
async function ensureSupportUser(manager: EntityManager, parent: Organization, passwordHash: string): Promise<void> {
  const userRepo = manager.getRepository(User);
  if (await userRepo.exists({ where: { email: SUPPORT_EMAIL } })) {
    return;
  }
  await userRepo.save(
    userRepo.create({
      id: randomUUID(),
      email: SUPPORT_EMAIL,
      passwordHash,
      fullName: 'Priya Support',
      role: UserRole.STAFF,
      organizationId: parent.id,
      isActive: true,
      isCustomerSupport: true,
    }),
  );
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
      await ensureSupportUser(manager, existing, passwordHash);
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

    await ensureSupportUser(manager, parent, passwordHash);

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

    return { seeded: true, logins: [...userDefs.map(([email]) => email), SUPPORT_EMAIL] };
  });
}
