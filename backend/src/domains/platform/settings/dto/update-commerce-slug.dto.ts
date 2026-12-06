import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

// Regex/longitud del slug de tienda (Commerce, /loja/:slug). El perfil se
// identifica por username (/p/:username); el antiguo slug profesional
// (/pro/:slug) ya no se puede crear ni cambiar.
export const SLUG_REGEX = /^[a-z0-9_.-]+$/;
export const SLUG_REGEX_MESSAGE =
  'El slug solo puede contener letras minúsculas, números, puntos, guiones y guiones bajos';

export class UpdateCommerceSlugDto {
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(SLUG_REGEX, { message: SLUG_REGEX_MESSAGE })
  slug: string;
}
