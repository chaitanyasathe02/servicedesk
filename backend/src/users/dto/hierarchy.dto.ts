import { ArrayMaxSize, IsArray, IsOptional, IsUUID } from 'class-validator';

export class HierarchyQueryDto {
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

export class SetReportingPersonsDto {
  // The whole list; an empty array clears it.
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  reportingPersonIds: string[];
}
