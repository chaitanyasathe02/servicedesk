import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserRole } from '../users/user-role';
import { AppSetting } from './app-setting.entity';

export const SEE_ALL_TICKETS_KEY = 'see_all_tickets_roles';

@Injectable()
export class SettingsService {
  constructor(@InjectRepository(AppSetting) private readonly settings: Repository<AppSetting>) {}

  // Roles allowed to see every ticket in their scope. Unknown values in the stored list are ignored.
  async getSeeAllTicketRoles(): Promise<UserRole[]> {
    const row = await this.settings.findOne({ where: { key: SEE_ALL_TICKETS_KEY } });
    return parseRoles(row?.value);
  }
}

export function parseRoles(value: unknown): UserRole[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const known: string[] = Object.values(UserRole);
  return value.filter((item): item is UserRole => typeof item === 'string' && known.includes(item));
}
