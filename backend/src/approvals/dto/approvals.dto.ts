import { IsEnum, IsNumber, IsOptional, IsPositive, IsString, IsUUID, Max, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { TrimText } from '../../common/transforms';

export class RequestApprovalDto {
  @IsUUID()
  approverId: string;

  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description: string;

  // Rupees, at most two decimals. Cannot be edited later.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(9_999_999_999.99)
  amount?: number;
}

export class RecordVerbalApprovalDto {
  @IsUUID()
  approverId: string;

  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  note: string;
}

export class ApprovalReasonDto {
  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason: string;
}

export class ForwardApprovalDto {
  @IsUUID()
  toUserId: string;

  @TrimText()
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  note: string;
}

export enum ApprovalListView {
  WAITING = 'waiting',
  SENT = 'sent',
  DECIDED = 'decided',
}

export class ListApprovalsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ApprovalListView)
  view: ApprovalListView = ApprovalListView.WAITING;
}
