import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../common/pagination';

export class ListMachinesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

