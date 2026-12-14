import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { NoContactInfo } from '../../../../common/validators/no-contact-info.validator';

export class UpdateServiceInquiryStatusDto {
  @IsIn(['CANCEL', 'CLOSE'])
  action: 'CANCEL' | 'CLOSE';

  // Por qué se cierra o cancela: la otra parte lo ve en el aviso.
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @NoContactInfo()
  reason?: string;
}
