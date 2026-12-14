import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { TrimText } from '../../common/transforms';
import { IsPersonName } from '../../common/validation';
import { ApproverTitle } from '../approver-title';
import { UserRole } from '../user-role';

export class UpdateUserDto {
  @IsOptional()
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @IsPersonName()
  fullName?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  // Super Admin only; see UsersService.assertCustomerSupportChange.
  @IsOptional()
  @IsBoolean()
  isCustomerSupport?: boolean;

  // Super Admin only; see UsersService.assertApproverChange. null clears the title.
  @IsOptional()
  @IsEnum(ApproverTitle)
  approverTitle?: ApproverTitle | null;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;

  // Required only when users change their own password.
  @IsOptional()
  @IsString()
  @MaxLength(72)
  currentPassword?: string;
}
