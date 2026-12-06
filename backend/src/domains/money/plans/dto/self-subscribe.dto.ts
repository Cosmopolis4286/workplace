import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class SelfSubscribeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  planId: string;

  @IsOptional()
  @IsIn(['MONTHLY', 'ANNUAL'])
  interval?: 'MONTHLY' | 'ANNUAL';
}

export class ActivateTrialDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  planId: string;
}

export class RejectSubscriptionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
