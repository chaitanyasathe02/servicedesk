import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { NormalizeEmail, TrimText } from '../../common/transforms';
import { IsPersonName } from '../../common/validation';
import { UserRole } from '../user-role';

export class CreateUserDto {
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @IsPersonName()
  fullName: string;

  @IsEnum(UserRole)
  role: UserRole;

  @IsOptional()
  @IsUUID()
  organizationId?: string;

  // Super Admin only; see UsersService.assertCustomerSupportChange.
  @IsOptional()
  @IsBoolean()
  isCustomerSupport?: boolean;
}
