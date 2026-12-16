import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { NormalizeEmail, TrimText } from '../../common/transforms';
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

  // Director and Super Admin only; see assertCanUpdateUser. The new email must be unused.
  @IsOptional()
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  // Director and Super Admin only; blocked while the user has open tickets or pending transfers.
  @IsOptional()
  @IsUUID()
  organizationId?: string;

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

  // Super Admin only; replaces the whole list. See UsersService.replaceReportingPersons.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  reportingPersonIds?: string[];
}
