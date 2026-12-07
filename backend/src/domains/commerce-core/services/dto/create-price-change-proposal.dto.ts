import {
  IsNumber,
  IsOptional,
  IsString,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ValidateNested,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreateServiceRequestItemDto } from './create-service-request-item.dto';
import { NoContactInfo } from '../../../../common/validators/no-contact-info.validator';

export class CreatePriceChangeProposalDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000)
  proposedPrice: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @NoContactInfo()
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateServiceRequestItemDto)
  items: CreateServiceRequestItemDto[];
}
