import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { NormalizeEmail, TrimText } from '../../common/transforms';
import { IsPersonName } from '../../common/validation';
import { ApproverTitle } from '../approver-title';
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

  // Super Admin only; see UsersService.assertApproverChange. null clears the title.
  @IsOptional()
  @IsEnum(ApproverTitle)
  approverTitle?: ApproverTitle | null;

  // Super Admin only; replaces the whole list. See UsersService.replaceReportingPersons.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  reportingPersonIds?: string[];
}
