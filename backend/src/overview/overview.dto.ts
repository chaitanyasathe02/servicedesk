import { IsOptional, IsUUID } from 'class-validator';

export class OverviewQueryDto {
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
