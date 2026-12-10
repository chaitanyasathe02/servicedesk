import { IsString, MaxLength, MinLength } from 'class-validator';
import { TrimText } from '../../common/transforms';

export class CreateOrganizationDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name: string;
}
