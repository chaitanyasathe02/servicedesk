import { IsString, MaxLength, MinLength } from 'class-validator';
import { TrimText } from '../../common/transforms';
import { IsSingleLine } from '../../common/validation';

export class CreateOrganizationDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @IsSingleLine()
  name: string;
}
