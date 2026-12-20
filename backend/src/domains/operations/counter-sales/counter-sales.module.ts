import { Module } from '@nestjs/common';
import { CashModule } from '../cash/cash.module';
import { CounterSalesController } from './counter-sales.controller';
import { CounterSalesService } from './counter-sales.service';

@Module({
  imports: [CashModule],
  controllers: [CounterSalesController],
  providers: [CounterSalesService],
})
export class CounterSalesModule {}
