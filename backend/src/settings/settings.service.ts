import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { isDirector, isSuperAdmin } from '../common/scope';
import { canSeeAllTickets } from '../tickets/ticket-access';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import { AppSetting } from './app-setting.entity';

export const SEE_ALL_TICKETS_KEY = 'see_all_tickets_roles';

export interface TicketVisibilitySetting {
  roles: UserRole[];
  updatedAt: Date | null;
  updatedBy: { id: string; fullName: string } | null;
}

// Settings are read from the database on every call (no caching), so a change applies immediately.
@Injectable()
export class SettingsService {
  constructor(@InjectRepository(AppSetting) private readonly settings: Repository<AppSetting>) {}

  // Roles allowed to see every ticket in their scope. Unknown values in the stored list are ignored.
  async getSeeAllTicketRoles(): Promise<UserRole[]> {
    const row = await this.settings.findOne({ where: { key: SEE_ALL_TICKETS_KEY } });
    return parseRoles(row?.value);
  }

  async getTicketVisibility(actor: User): Promise<TicketVisibilitySetting> {
    if (!isSuperAdmin(actor) && !isDirector(actor)) {
      throw new ForbiddenException('Only the Super Admin or the Director can view this setting');
    }
    return this.loadVisibility();
  }

  // Any signed-in user: whether the current setting lets them see every ticket in their scope.
  async getMyTicketVisibility(actor: User): Promise<{ canSeeAllTickets: boolean }> {
    return { canSeeAllTickets: canSeeAllTickets(actor, await this.getSeeAllTicketRoles()) };
  }

  // Super Admin only. The Director is always kept in the stored list for clarity.
  async setTicketVisibility(actor: User, roles: UserRole[]): Promise<TicketVisibilitySetting> {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenException('Only the Super Admin can change this setting');
    }
    const value = [...new Set([UserRole.DIRECTOR, ...roles])];
    await this.settings.upsert(
      { key: SEE_ALL_TICKETS_KEY, value, updatedBy: actor.id, updatedAt: new Date() },
      ['key'],
    );
    return this.loadVisibility();
  }

  private async loadVisibility(): Promise<TicketVisibilitySetting> {
    const row = await this.settings.findOne({
      where: { key: SEE_ALL_TICKETS_KEY },
      relations: { updatedByUser: true },
    });
    return {
      roles: parseRoles(row?.value),
      updatedAt: row?.updatedAt ?? null,
      updatedBy: row?.updatedByUser ? { id: row.updatedByUser.id, fullName: row.updatedByUser.fullName } : null,
    };
  }
}

export function parseRoles(value: unknown): UserRole[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const known: string[] = Object.values(UserRole);
  return value.filter((item): item is UserRole => typeof item === 'string' && known.includes(item));
}
