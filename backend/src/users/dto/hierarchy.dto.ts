import { IsOptional, IsUUID, ValidateIf } from 'class-validator';

export class HierarchyQueryDto {
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

export class SetReportsToDto {
  // null clears it.
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  reportsToId: string | null;
}
