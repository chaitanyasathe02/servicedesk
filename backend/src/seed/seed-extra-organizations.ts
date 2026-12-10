import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { Organization } from '../organizations/organization.entity';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';

const EXTRA_ORGANIZATIONS = [
  'Snackbay',
  'Quickbite Vending',
  'ChaiPoint Kiosks',
  'Metro Munch',
  'FreshBox',
  'VendNation',
  'Mumbai Bites',
  'CoolCart',
  'BrewStop',
  'SnackSquare',
  'Andheri Vends',
  'Thane Treats',
];
// Gets no admin or manager, to show the "no main admin" case.
const ORGANIZATION_WITHOUT_ADMIN = 'CoolCart';
const ORGANIZATIONS_WITH_MANAGER = 4;

function slugOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Adds many client organizations for list and pagination checks. Idempotent per organization.
// Returns the names of the organizations that were created.
export async function seedExtraOrganizations(
  dataSource: DataSource,
  password: string,
  bcryptRounds: number,
): Promise<string[]> {
  const passwordHash = await bcrypt.hash(password, bcryptRounds);

  return dataSource.transaction(async (manager) => {
    const orgRepo = manager.getRepository(Organization);
    const userRepo = manager.getRepository(User);
    const created: string[] = [];

    for (const [index, name] of EXTRA_ORGANIZATIONS.entries()) {
      if (await orgRepo.exists({ where: { name } })) {
        continue;
      }
      const organization = await orgRepo.save(orgRepo.create({ id: randomUUID(), name, isParent: false }));
      created.push(name);
      if (name === ORGANIZATION_WITHOUT_ADMIN) {
        continue;
      }
      const slug = slugOf(name);
      const people: Array<[string, UserRole, string]> = [
        [`admin@${slug}.test`, UserRole.ADMIN, `${name} Admin`],
      ];
      if (index < ORGANIZATIONS_WITH_MANAGER) {
        people.push([`manager@${slug}.test`, UserRole.MANAGER, `${name} Manager`]);
      }
      for (const [email, role, fullName] of people) {
        await userRepo.save(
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
      }
    }
    return created;
  });
}
