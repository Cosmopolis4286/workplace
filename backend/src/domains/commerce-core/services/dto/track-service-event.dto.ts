import { ServiceEventType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class TrackServiceEventDto {
  @IsString()
  @MaxLength(100)
  serviceId: string;

  @IsEnum(ServiceEventType)
  type: ServiceEventType;

  // Identificador anónimo del navegador, para no contar dos veces la misma
  // visita. Acotado: es texto libre del cliente.
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sessionId?: string;
}
