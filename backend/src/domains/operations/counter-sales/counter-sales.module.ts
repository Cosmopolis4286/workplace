import { Module } from '@nestjs/common';
import { CounterSalesController } from './counter-sales.controller';
import { CounterSalesService } from './counter-sales.service';

@Module({
  controllers: [CounterSalesController],
  providers: [CounterSalesService],
})
export class CounterSalesModule {}
