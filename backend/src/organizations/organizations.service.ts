import { randomUUID } from 'crypto';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Paginated, pageOffset } from '../common/pagination';
import { PublicOrganization, toPublicOrganization } from '../common/public-user';
import { isMaster, isMasterAdmin } from '../common/scope';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import { ListOrganizationsQueryDto } from './dto/list-organizations-query.dto';
import { Organization } from './organization.entity';

export interface OrganizationAdmin {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
}

export interface OrganizationSummary extends PublicOrganization {
  mainAdmin: OrganizationAdmin | null;
  admins: OrganizationAdmin[];
}

// Escape LIKE wildcards so a search for "50%" matches the literal text.
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

@Injectable()
export class OrganizationsService {
  constructor(
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async listVisible(
    actor: User,
    query: ListOrganizationsQueryDto,
  ): Promise<Paginated<OrganizationSummary>> {
    const qb = this.organizations
      .createQueryBuilder('org')
      .orderBy('org.isParent', 'DESC')
      .addOrderBy('org.name', 'ASC')
      .addOrderBy('org.id', 'ASC')
      .skip(pageOffset(query))
      .take(query.pageSize);
    if (isMaster(actor)) {
      if (query.search) {
        qb.where('org.name LIKE :search', { search: `%${escapeLike(query.search)}%` });
      }
    } else {
      qb.where('org.id = :ownId', { ownId: actor.organizationId });
    }
    const [rows, total] = await qb.getManyAndCount();
    const items = await this.withAdmins(rows);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  // 404 outside the actor's scope so existence is not revealed.
  async getVisible(actor: User, id: string): Promise<OrganizationSummary> {
    const organization = await this.organizations.findOne({ where: { id } });
    if (!organization || !(isMaster(actor) || organization.id === actor.organizationId)) {
      throw new NotFoundException('Organization not found');
    }
    return (await this.withAdmins([organization]))[0];
  }

  // Organizations created through the API are never the parent organization.
  async create(actor: User, name: string): Promise<PublicOrganization> {
    if (!isMasterAdmin(actor)) {
      throw new ForbiddenException('Only the master admin can create organizations');
    }
    const saved = await this.organizations.save(
      this.organizations.create({ id: randomUUID(), name, isParent: false }),
    );
    return toPublicOrganization(saved);
  }

  // One query for the whole page, not one per organization.
  private async withAdmins(rows: Organization[]): Promise<OrganizationSummary[]> {
    if (rows.length === 0) {
      return [];
    }
    const adminUsers = await this.users.find({
      where: {
        organizationId: In(rows.map((row) => row.id)),
        role: In([UserRole.ADMIN, UserRole.MANAGER]),
        isActive: true,
      },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const byOrganization = new Map<string, OrganizationAdmin[]>();
    for (const user of adminUsers) {
      const entry: OrganizationAdmin = {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      };
      byOrganization.set(user.organizationId, [...(byOrganization.get(user.organizationId) ?? []), entry]);
    }
    return rows.map((row) => {
      const all = byOrganization.get(row.id) ?? [];
      const admins = [
        ...all.filter((a) => a.role === UserRole.ADMIN),
        ...all.filter((a) => a.role === UserRole.MANAGER),
      ];
      return { ...toPublicOrganization(row), mainAdmin: admins[0] ?? null, admins };
    });
  }
}
