import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { TrimText } from '../../common/transforms';
import {
  IsMachineCode,
  IsPosId,
  IsPersonName,
  IsPhone,
  IsSingleLine,
  NormalizePhone,
} from '../../common/validation';
import { TicketStatus, TicketType, WaitingReason } from '../ticket-enums';

export const MAX_POS_IDS = 10;

// Trims each POS ID and drops repeats (case-insensitive), keeping the first spelling.
function cleanPosIds(value: unknown): unknown {
  if (!Array.isArray(value)) {
    return value;
  }
  const seen = new Set<string>();
  const result: unknown[] = [];
  for (const item of value) {
    const trimmed = typeof item === 'string' ? item.trim() : item;
    const key = typeof trimmed === 'string' ? trimmed.toLowerCase() : null;
    if (key !== null) {
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
    }
    result.push(trimmed);
  }
  return result;
}

export class CreateTicketDto {
  @IsEnum(TicketType)
  type: TicketType;

  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  @IsSingleLine()
  title: string;

  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  description: string;

  @IsOptional()
  @TrimText()
  @IsString()
  @MaxLength(32)
  @IsMachineCode()
  machineCode?: string;

  @IsOptional()
  @TrimText()
  @IsString()
  @MaxLength(255)
  @IsPersonName()
  customerName?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => cleanPosIds(value))
  @IsArray()
  @ArrayMaxSize(MAX_POS_IDS)
  @IsString({ each: true })
  @IsPosId({ each: true })
  posIds?: string[];

  @IsOptional()
  @NormalizePhone()
  @IsString()
  @IsPhone()
  customerPhone?: string;

  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

export class ListTicketsQueryDto extends PaginationQueryDto {
  @IsIn(['mine', 'all', 'incoming'])
  view: 'mine' | 'all' | 'incoming';

  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @IsOptional()
  @IsEnum(TicketType)
  type?: TicketType;

  @IsOptional()
  @TrimText()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

export class WaitTicketDto {
  @IsEnum(WaitingReason)
  reason: WaitingReason;

  @IsOptional()
  @TrimText()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ResolveTicketDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  outcome: string;
}

export class TransferTicketDto {
  @IsUUID()
  toUserId: string;

  @IsOptional()
  @TrimText()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsBoolean()
  isEscalation?: boolean;
}

export class RejectTransferDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}

export class TransferCandidatesQueryDto {
  @IsOptional()
  @TrimText()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  isEscalation?: boolean;
}

export class CommentTicketDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body: string;
}

export class ReopenTicketDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}
