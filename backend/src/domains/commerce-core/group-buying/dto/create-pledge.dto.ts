import { IsInt, Min, Max } from 'class-validator';

export class CreatePledgeDto {
  @IsInt()
  @Min(1)
  @Max(1000000)
  quantity: number;
}
