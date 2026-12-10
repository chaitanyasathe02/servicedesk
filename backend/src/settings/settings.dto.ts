import { ArrayMaxSize, IsArray, IsIn } from 'class-validator';
import { UserRole } from '../users/user-role';

// Roles an admin may choose; the Director always sees everything and refillers never do.
export const CONFIGURABLE_VISIBILITY_ROLES = [UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF] as const;

export class UpdateTicketVisibilityDto {
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(CONFIGURABLE_VISIBILITY_ROLES, { each: true })
  roles: UserRole[];
}
