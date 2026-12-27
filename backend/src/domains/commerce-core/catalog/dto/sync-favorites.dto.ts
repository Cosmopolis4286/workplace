import { ArrayMaxSize, IsArray, IsString, MaxLength } from 'class-validator';

/** Favoritos que la persona tenía en el navegador, para juntarlos con su cuenta. */
export class SyncFavoritesDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  productIds!: string[];
}
