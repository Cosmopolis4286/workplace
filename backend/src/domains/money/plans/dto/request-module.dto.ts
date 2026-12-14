import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RequestModuleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  module: string;
}
