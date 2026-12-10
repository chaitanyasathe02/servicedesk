import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { TrimText } from '../../common/transforms';

export class ListAssignmentsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @IsOptional()
  @IsUUID()
  refillerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  machineCode?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  includeEnded?: boolean;
}

export class CreateAssignmentDto {
  @IsUUID()
  refillerId: string;

  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  machineCode: string;
}

