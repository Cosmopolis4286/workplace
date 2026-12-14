import { IsOptional, IsString, MaxLength } from 'class-validator';
import { NoContactInfo } from '../../../../common/validators/no-contact-info.validator';

export class CancelServiceRequestDto {
  // Por qué se cancela: la otra parte lo ve en el aviso y en el historial.
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @NoContactInfo()
  reason?: string;
}
