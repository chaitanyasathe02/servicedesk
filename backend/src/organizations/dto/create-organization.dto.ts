import { Type } from 'class-transformer';
import { IsEmail, IsObject, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { NormalizeEmail, TrimText } from '../../common/transforms';
import { IsPersonName, IsSingleLine } from '../../common/validation';

// The organization's first admin, created in the same transaction so no organization is left without one.
export class FirstAdminDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @IsPersonName()
  fullName: string;

  @NormalizeEmail()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}

export class CreateOrganizationDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @IsSingleLine()
  name: string;

  @IsObject()
  @ValidateNested()
  @Type(() => FirstAdminDto)
  firstAdmin: FirstAdminDto;
}
