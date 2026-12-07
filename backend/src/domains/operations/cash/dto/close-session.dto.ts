import {
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CloseSessionDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999999999)
  countedAmount: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  closingNotes?: string;
}
