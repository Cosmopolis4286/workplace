import { IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateStockNoticeDto {
  /** Aviso corto: «Llegaron cilindros de gas», «Hay pollo fresco». */
  @Transform(({ value }) =>
    typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value
  )
  @IsString()
  @MinLength(3)
  @MaxLength(140)
  text!: string;
}
