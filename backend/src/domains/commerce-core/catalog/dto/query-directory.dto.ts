import { IsOptional, IsString, MaxLength, Matches } from 'class-validator';

// Directorio público de negocios: todo opcional y acotado (se consulta sin
// sesión, así que nada de lo que llega se usa sin límite de longitud).
export class QueryDirectoryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  // Localidad: coincide con ciudad, municipio o parroquia.
  @IsOptional()
  @IsString()
  @MaxLength(80)
  locality?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  type?: string;

  // '1' = solo negocios que venden comida preparada (red de comida).
  @IsOptional()
  @Matches(/^1$/)
  food?: string;

  @IsOptional()
  @Matches(/^\d{1,4}$/)
  page?: string;

  @IsOptional()
  @Matches(/^\d{1,2}$/)
  limit?: string;
}
