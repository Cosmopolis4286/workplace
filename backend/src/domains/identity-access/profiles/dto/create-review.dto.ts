import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import {
  MAX_REVIEW_PHOTOS,
  REVIEW_PHOTO_PATTERN,
} from '../../../../common/utils/review-photos.util';

export class CreateReviewDto {
  @IsUUID()
  targetId: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;

  // Fotos subidas antes con POST /profiles/reviews/photo. Si se omite, la
  // reseña conserva las que ya tenía; con [] se quitan todas.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_REVIEW_PHOTOS)
  @Matches(REVIEW_PHOTO_PATTERN, { each: true })
  photos?: string[];
}
