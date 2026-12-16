import { ArrayMaxSize, IsArray, IsIn, IsInt, Max, Min } from 'class-validator';
import { UserRole } from '../users/user-role';

// Roles an admin may choose; the Director always sees everything and refillers never do.
export const CONFIGURABLE_VISIBILITY_ROLES = [UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF] as const;

export class UpdateTicketVisibilityDto {
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(CONFIGURABLE_VISIBILITY_ROLES, { each: true })
  roles: UserRole[];
}

export class UpdateNotPickedUpThresholdDto {
  @IsInt()
  @Min(1)
  @Max(72)
  hours: number;
}
