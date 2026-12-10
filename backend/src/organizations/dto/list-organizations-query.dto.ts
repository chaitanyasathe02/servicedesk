import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { TrimText } from '../../common/transforms';

export class ListOrganizationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @TrimText()
  @IsString()
  @MaxLength(100)
  search?: string;
}
