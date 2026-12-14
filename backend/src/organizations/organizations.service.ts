import { randomUUID } from 'crypto';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { DataSource, In, QueryFailedError, Repository } from 'typeorm';
import { AppEnv } from '../config/env.validation';
import { Paginated, pageOffset } from '../common/pagination';
import { applyWordSearch } from '../common/sql';
import { PublicOrganization, toPublicOrganization } from '../common/public-user';
import { isMaster, isSuperAdmin } from '../common/scope';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import { CreateOrganizationDto } from './dto/create-organization.dto';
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

const DUPLICATE_EMAIL = 'Email already in use';

@Injectable()
export class OrganizationsService {
  private readonly bcryptRounds: number;

  constructor(
    config: ConfigService<AppEnv, true>,
    private readonly dataSource: DataSource,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    this.bcryptRounds = config.get('BCRYPT_ROUNDS', { infer: true });
  }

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
      applyWordSearch(qb, ['org.name'], query.search, 'orgSearch');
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

  // Creates a client organization together with its first admin: both are saved or neither is.
  // Organizations created through the API are never the parent organization.
  async create(actor: User, dto: CreateOrganizationDto): Promise<OrganizationSummary> {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenException('Only the Super Admin can create organizations');
    }
    const passwordHash = await bcrypt.hash(dto.firstAdmin.password, this.bcryptRounds);
    try {
      const organization = await this.dataSource.transaction(async (manager) => {
        const orgRepo = manager.getRepository(Organization);
        const userRepo = manager.getRepository(User);
        // Names compare case-insensitively (MySQL collation); there is no unique index, so check here.
        if (await orgRepo.exists({ where: { name: dto.name } })) {
          throw new ConflictException('An organization with this name already exists');
        }
        if (await userRepo.exists({ where: { email: dto.firstAdmin.email } })) {
          throw new ConflictException(DUPLICATE_EMAIL);
        }
        const saved = await orgRepo.save(orgRepo.create({ id: randomUUID(), name: dto.name, isParent: false }));
        await userRepo.save(
          userRepo.create({
            id: randomUUID(),
            email: dto.firstAdmin.email,
            passwordHash,
            fullName: dto.firstAdmin.fullName,
            role: UserRole.ADMIN,
            organizationId: saved.id,
            isActive: true,
            isCustomerSupport: false,
            approverTitle: null,
          }),
        );
        return saved;
      });
      return (await this.withAdmins([organization]))[0];
    } catch (error) {
      if (this.isDuplicateEntry(error)) {
        throw new ConflictException(DUPLICATE_EMAIL);
      }
      throw error;
    }
  }

  private isDuplicateEntry(error: unknown): boolean {
    return (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string } | undefined)?.code === 'ER_DUP_ENTRY'
    );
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
