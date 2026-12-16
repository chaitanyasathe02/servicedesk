import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager, Not, QueryFailedError, Repository } from 'typeorm';
import { RefreshToken } from '../auth/refresh-token.entity';
import { AppEnv } from '../config/env.validation';
import { PublicUser, toPublicUser } from '../common/public-user';
import { Paginated, pageOffset } from '../common/pagination';
import {
  assertCanCreateUser,
  assertCanUpdateUser,
  isMaster,
  isSuperAdmin,
  resolveListOrganization,
} from '../common/scope';
import { Organization } from '../organizations/organization.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { TicketsService } from '../tickets/tickets.service';
import { ApproverTitle } from './approver-title';
import { User } from './user.entity';
import { UserRole } from './user-role';

export interface HierarchyUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  approverTitle: ApproverTitle | null;
  isCustomerSupport: boolean;
  reportsTo: { id: string; fullName: string } | null;
}

const DUPLICATE_EMAIL = 'Email already in use';
const ONLY_SUPER_ADMIN_CHAIN = 'Only a Super Admin can change who a user reports to';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private readonly bcryptRounds: number;

  constructor(
    config: ConfigService<AppEnv, true>,
    private readonly dataSource: DataSource,
    private readonly tickets: TicketsService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
  ) {
    this.bcryptRounds = config.get('BCRYPT_ROUNDS', { infer: true });
  }

  async list(actor: User, query: ListUsersQueryDto): Promise<Paginated<PublicUser>> {
    // Master users (Director, Super Admin) see every organization's logins when they choose none.
    const allOrganizations = isMaster(actor) && query.organizationId === undefined;
    const qb = this.users
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.organization', 'organization')
      .leftJoinAndSelect('user.reportsTo', 'reportsTo')
      .skip(pageOffset(query))
      .take(query.pageSize);
    if (allOrganizations) {
      // 24buy7 first, then organizations by name.
      qb.orderBy('organization.isParent', 'DESC').addOrderBy('organization.name', 'ASC');
    } else {
      const organizationId = resolveListOrganization(actor, query.organizationId);
      qb.where('user.organizationId = :organizationId', { organizationId });
    }
    qb.addOrderBy('user.fullName', 'ASC').addOrderBy('user.id', 'ASC');
    if (actor.role === UserRole.REFILLER) {
      qb.andWhere('user.id = :id', { id: actor.id });
    }
    if (query.role) {
      qb.andWhere('user.role = :role', { role: query.role });
    }
    const [rows, total] = await qb.getManyAndCount();
    return { items: rows.map(toPublicUser), total, page: query.page, pageSize: query.pageSize };
  }
  async get(actor: User, id: string): Promise<PublicUser> {
    return toPublicUser(await this.findVisible(actor, id));
  }

  async create(actor: User, dto: CreateUserDto): Promise<PublicUser> {
    const targetOrgId = dto.organizationId ?? actor.organizationId;
    if (!isSuperAdmin(actor) && targetOrgId !== actor.organizationId) {
      throw new ForbiddenException('You cannot create a user outside your organization');
    }
    const organization =
      targetOrgId === actor.organizationId
        ? actor.organization
        : await this.organizations.findOne({ where: { id: targetOrgId } });
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }
    assertCanCreateUser(actor, organization, dto.role);
    if (dto.isCustomerSupport !== undefined) {
      this.assertCustomerSupportChange(actor, organization, dto.role, dto.isCustomerSupport);
    }

    if (dto.approverTitle) {
      this.assertApproverChange(actor, organization, dto.role, dto.approverTitle);
    }

    const manager = dto.reportsToId
      ? await this.checkedManager(this.dataSource.manager, actor, { organization, role: dto.role }, dto.reportsToId)
      : null;

    if (await this.users.exists({ where: { email: dto.email } })) {
      throw new ConflictException(DUPLICATE_EMAIL);
    }
    const passwordHash = await bcrypt.hash(dto.password, this.bcryptRounds);
    try {
      const saved = await this.users.save(
        this.users.create({
          id: randomUUID(),
          email: dto.email,
          passwordHash,
          fullName: dto.fullName,
          role: dto.role,
          organizationId: organization.id,
          isActive: true,
          isCustomerSupport: dto.isCustomerSupport ?? false,
          approverTitle: dto.approverTitle ?? null,
          reportsToId: manager?.id ?? null,
        }),
      );
      saved.organization = organization;
      saved.reportsTo = manager;
      return toPublicUser(saved);
    } catch (error) {
      if (this.isDuplicateEntry(error)) {
        throw new ConflictException(DUPLICATE_EMAIL);
      }
      throw error;
    }
  }

  async update(actor: User, id: string, dto: UpdateUserDto): Promise<PublicUser> {
    const target = await this.findVisible(actor, id);
    if (dto.isActive === false && target.id === actor.id) {
      throw new BadRequestException('You cannot deactivate yourself');
    }
    const newEmail = dto.email !== undefined && dto.email !== target.email ? dto.email : undefined;
    const newOrganization = await this.destinationOrganization(target, dto.organizationId);
    assertCanUpdateUser(actor, target, {
      role: dto.role,
      isActive: dto.isActive,
      email: newEmail,
      organization: newOrganization,
    });
    const organization = newOrganization ?? target.organization;
    const newRole = dto.role ?? target.role;
    // Customer Support and approver titles exist only in 24buy7, so leaving it clears both.
    const leavingParent = newOrganization !== undefined && target.organization.isParent && !newOrganization.isParent;
    if (dto.isCustomerSupport !== undefined) {
      this.assertCustomerSupportChange(actor, organization, newRole, dto.isCustomerSupport);
    } else if (
      target.isCustomerSupport &&
      !leavingParent &&
      newRole !== target.role &&
      !this.canBeCustomerSupport(newRole)
    ) {
      throw new BadRequestException('Clear the Customer Support duty before changing to this role');
    }
    if (dto.approverTitle !== undefined) {
      this.assertApproverChange(actor, organization, newRole, dto.approverTitle);
    } else if (target.approverTitle && !leavingParent && newRole !== target.role && !this.canBeApprover(newRole)) {
      throw new BadRequestException('Clear the Approver title before changing to this role');
    }
    if (dto.password !== undefined && target.id === actor.id) {
      await this.assertCurrentPassword(actor.id, dto.currentPassword);
    }
    if (newEmail !== undefined && dto.password === undefined) {
      throw new BadRequestException('Set a new password when changing the email');
    }
    if (newEmail !== undefined && (await this.users.exists({ where: { email: newEmail } }))) {
      throw new ConflictException(DUPLICATE_EMAIL);
    }

    const newReportsToId =
      dto.reportsToId !== undefined && dto.reportsToId !== target.reportsToId ? dto.reportsToId : undefined;
    if (newReportsToId !== undefined && !isSuperAdmin(actor)) {
      throw new ForbiddenException(ONLY_SUPER_ADMIN_CHAIN);
    }
    // Moving organization or becoming a refiller breaks the chain on both sides.
    const breaksChain = newOrganization !== undefined || (dto.role === UserRole.REFILLER && target.role !== UserRole.REFILLER);

    const revokeTokens =
      dto.isActive === false || dto.password !== undefined || newEmail !== undefined || newOrganization !== undefined;
    const passwordHash =
      dto.password !== undefined ? await bcrypt.hash(dto.password, this.bcryptRounds) : undefined;
    // When someone else changes the login, the user's current sessions end at once (not after the token expires).
    const signOutNow =
      target.id !== actor.id && (newEmail !== undefined || newOrganization !== undefined || dto.password !== undefined);

    const deactivating = dto.isActive === false && target.isActive;
    try {
      await this.dataSource.transaction(async (manager) => {
        if (newOrganization) {
          // Lock the user row so no ticket can be handed to them between this check and the move.
          await manager.getRepository(User).findOne({ where: { id: target.id }, lock: { mode: 'pessimistic_write' } });
          const openWork = await this.tickets.openWorkTicketNumbers(manager, target.id);
          if (openWork.length > 0) {
            throw new ConflictException(
              `Hand over these tickets before moving this user to another organization: ${openWork.join(', ')}`,
            );
          }
        }
        if (deactivating) {
          await this.tickets.handOverOnDeactivation(manager, actor, target);
        }
        if (newReportsToId !== undefined || breaksChain) {
          await this.lockHierarchy(manager, organization.id);
        }
        let reportsToId: string | null | undefined = breaksChain ? null : undefined;
        if (breaksChain) {
          await manager.getRepository(User).update({ reportsToId: target.id }, { reportsToId: null });
        }
        if (newReportsToId !== undefined) {
          reportsToId =
            newReportsToId === null
              ? null
              : (await this.checkedManager(manager, actor, { id: target.id, organization, role: newRole }, newReportsToId)).id;
        }
        await manager.getRepository(User).update(target.id, {
          ...(reportsToId !== undefined ? { reportsToId } : {}),
          ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
          ...(dto.role !== undefined ? { role: dto.role } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(newEmail !== undefined ? { email: newEmail } : {}),
          ...(newOrganization !== undefined ? { organizationId: newOrganization.id } : {}),
          ...(leavingParent ? { isCustomerSupport: false, approverTitle: null } : {}),
          ...(dto.isCustomerSupport !== undefined ? { isCustomerSupport: dto.isCustomerSupport } : {}),
          ...(dto.approverTitle !== undefined ? { approverTitle: dto.approverTitle } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
          ...(signOutNow ? { credentialsChangedAt: new Date() } : {}),
        });
        await this.revokeIfNeeded(manager, target.id, revokeTokens);
      });
    } catch (error) {
      if (this.isDuplicateEntry(error)) {
        throw new ConflictException(DUPLICATE_EMAIL);
      }
      throw error;
    }
    if (newEmail !== undefined || newOrganization !== undefined) {
      this.logger.log(
        `User ${target.id} changed by ${actor.id}:${newEmail !== undefined ? ' email' : ''}` +
          `${newOrganization !== undefined ? ` organization ${target.organizationId} -> ${newOrganization.id}` : ''}`,
      );
    }
    return toPublicUser(await this.findVisible(actor, id));
  }

  // Serialises hierarchy changes: every change to who reports to whom first locks its organization row
  // (SELECT ... FOR UPDATE, released at commit), so two admins cannot each pass the loop check and then
  // together create a loop. Chains never cross organizations (24buy7 is one organization), so this is enough.
  private async lockHierarchy(manager: EntityManager, organizationId: string): Promise<void> {
    await manager
      .getRepository(Organization)
      .findOne({ where: { id: organizationId }, lock: { mode: 'pessimistic_write' } });
  }

  // Super Admin only. Everyone in the organization except refillers, for drawing the reporting tree.
  async hierarchy(actor: User, organizationId: string | undefined): Promise<{ items: HierarchyUser[] }> {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenException(ONLY_SUPER_ADMIN_CHAIN);
    }
    const organization = organizationId
      ? await this.organizations.findOne({ where: { id: organizationId } })
      : await this.organizations.findOne({ where: { isParent: true } });
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }
    const rows = await this.users.find({
      where: { organizationId: organization.id, role: Not(UserRole.REFILLER) },
      relations: { reportsTo: true },
      order: { fullName: 'ASC', id: 'ASC' },
    });
    return {
      items: rows.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        approverTitle: u.approverTitle,
        isCustomerSupport: u.isCustomerSupport,
        reportsTo: u.reportsTo ? { id: u.reportsTo.id, fullName: u.reportsTo.fullName } : null,
      })),
    };
  }

  // Super Admin only. Sets or clears who a user reports to; works for any non-Director, non-refiller user,
  // including Super Admins. Same validation as PATCH /users/:id.
  async setReportsTo(actor: User, id: string, reportsToId: string | null): Promise<PublicUser> {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenException(ONLY_SUPER_ADMIN_CHAIN);
    }
    const target = await this.findVisible(actor, id);
    await this.dataSource.transaction(async (manager) => {
      await this.lockHierarchy(manager, target.organizationId);
      if (reportsToId !== null) {
        await this.checkedManager(
          manager,
          actor,
          { id: target.id, organization: target.organization, role: target.role },
          reportsToId,
        );
      } else if (target.role === UserRole.REFILLER || target.role === UserRole.DIRECTOR) {
        return;
      }
      await manager.getRepository(User).update(target.id, { reportsToId });
    });
    return toPublicUser(await this.findVisible(actor, id));
  }

  // Validates a new "reports to" and returns that person. Super Admin only. `subject` is the user being
  // set up (id is absent when creating). Walks up the chain inside the caller's transaction to refuse cycles.
  private async checkedManager(
    manager: EntityManager,
    actor: User,
    subject: { id?: string; organization: { id: string; isParent: boolean }; role: UserRole },
    managerId: string,
  ): Promise<User> {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenException(ONLY_SUPER_ADMIN_CHAIN);
    }
    if (subject.role === UserRole.REFILLER) {
      throw new BadRequestException('A refiller cannot report to anyone');
    }
    if (subject.role === UserRole.DIRECTOR) {
      throw new BadRequestException('The Director is at the top and cannot report to anyone');
    }
    // With a subject id we are inside a hierarchy transaction: read with locks so we see the latest chain.
    const boss = await manager.getRepository(User).findOne({
      where: { id: managerId },
      relations: { organization: true },
      ...(subject.id ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!boss) {
      throw new NotFoundException('The person to report to was not found');
    }
    if (boss.id === subject.id) {
      throw new BadRequestException('A user cannot report to themself');
    }
    if (!boss.isActive) {
      throw new BadRequestException('The person to report to is not active');
    }
    if (boss.role === UserRole.REFILLER) {
      throw new BadRequestException('A refiller cannot be someone\'s manager');
    }
    const sameCompany = subject.organization.isParent
      ? boss.organization.isParent
      : boss.organizationId === subject.organization.id;
    if (!sameCompany) {
      throw new BadRequestException('A user can only report to someone in the same company');
    }
    if (subject.id) {
      const seen = new Set<string>();
      let next: string | null = boss.id;
      while (next && !seen.has(next)) {
        if (next === subject.id) {
          throw new BadRequestException('This would make a loop in the reporting chain');
        }
        seen.add(next);
        const row: { reportsToId: string | null } | null = await manager
          .getRepository(User)
          .findOne({ where: { id: next }, select: { id: true, reportsToId: true }, lock: { mode: 'pessimistic_write' } });
        next = row?.reportsToId ?? null;
      }
    }
    return boss;
  }

  // The organization a user is being moved to, or undefined when it does not change. 404 if it does not exist.
  private async destinationOrganization(
    target: User,
    organizationId: string | undefined,
  ): Promise<Organization | undefined> {
    if (organizationId === undefined || organizationId === target.organizationId) {
      return undefined;
    }
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }
    return organization;
  }

  private async revokeIfNeeded(manager: EntityManager, userId: string, revoke: boolean): Promise<void> {
    if (revoke) {
      await manager
        .createQueryBuilder()
        .update(RefreshToken)
        .set({ revokedAt: new Date() })
        .where('user_id = :userId AND revoked_at IS NULL', { userId })
        .execute();
    }
  }

  // Only a Super Admin may set or clear the Customer Support duty. It can be given only to people of the
  // parent organization whose role is not REFILLER or DIRECTOR (clearing it is always allowed to the Super Admin).
  private assertCustomerSupportChange(
    actor: User,
    organization: { isParent: boolean },
    role: UserRole,
    value: boolean,
  ): void {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenException('Only a Super Admin can change the Customer Support duty');
    }
    if (value && !organization.isParent) {
      throw new ForbiddenException('Customer Support duty can only be given to 24buy7 staff');
    }
    if (value && !this.canBeCustomerSupport(role)) {
      throw new ForbiddenException('Refillers and the Director cannot be on Customer Support');
    }
  }

  private canBeCustomerSupport(role: UserRole): boolean {
    return role !== UserRole.REFILLER && role !== UserRole.DIRECTOR;
  }

  // Only a Super Admin may set or clear an approver title. A title can be given only to people of the parent
  // organization whose role is not REFILLER or DIRECTOR (the Director is an approver without a title).
  // Clearing (null) is always allowed to the Super Admin.
  private assertApproverChange(
    actor: User,
    organization: { isParent: boolean },
    role: UserRole,
    value: ApproverTitle | null,
  ): void {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenException('Only a Super Admin can change the Approver title');
    }
    if (value && !organization.isParent) {
      throw new ForbiddenException('An Approver title can only be given to 24buy7 staff');
    }
    if (value && !this.canBeApprover(role)) {
      throw new ForbiddenException('Refillers and the Director cannot be given an Approver title');
    }
  }

  private canBeApprover(role: UserRole): boolean {
    return role !== UserRole.REFILLER && role !== UserRole.DIRECTOR;
  }

  async openWork(actor: User, id: string): Promise<{ ownedOpenTickets: number; pendingIncomingTransfers: number }> {
    const target = await this.findVisible(actor, id);
    assertCanUpdateUser(actor, target, { isActive: false });
    return this.tickets.openWork(target.id);
  }

  // Changing your own password needs the current one, so an unattended signed-in browser
  // cannot be used to take over the account. Admin resets of other users do not need it.
  private async assertCurrentPassword(userId: string, currentPassword: string | undefined): Promise<void> {
    if (!currentPassword) {
      throw new BadRequestException('Current password is required to change your password');
    }
    const row = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :userId', { userId })
      .getOneOrFail();
    if (!(await bcrypt.compare(currentPassword, row.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
  }

  // 404 when the user is outside the actor's scope, so existence is not revealed.
  private async findVisible(actor: User, id: string): Promise<User> {
    const user = await this.users.findOne({ where: { id }, relations: { organization: true, reportsTo: true } });
    const visible =
      user !== null &&
      (isMaster(actor) ||
        (actor.role === UserRole.REFILLER
          ? user.id === actor.id
          : user.organizationId === actor.organizationId));
    if (!user || !visible) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  private isDuplicateEntry(error: unknown): boolean {
    return (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string } | undefined)?.code === 'ER_DUP_ENTRY'
    );
  }
}

