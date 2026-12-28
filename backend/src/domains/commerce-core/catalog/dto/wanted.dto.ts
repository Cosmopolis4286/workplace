import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

const clean = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value;

export class CreateWantedDto {
  /** Qué busca: «Cilindro de gas de 10 kg», «Alguien que arregle neveras». */
  @Transform(clean)
  @IsString()
  @MinLength(4)
  @MaxLength(200)
  text!: string;

  /** Si se omite se usa el municipio y la parroquia del perfil del comprador. */
  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(80)
  municipality?: string;

  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(80)
  parish?: string;
}

export class UnmetSearchDto {
  /** Lo que se buscó sin encontrar. */
  @Transform(clean)
  @IsString()
  @MinLength(4)
  @MaxLength(80)
  query!: string;
}

export class RespondWantedDto {
  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(200)
  message?: string;
}
