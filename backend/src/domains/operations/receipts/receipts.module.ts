import { Module } from '@nestjs/common';
import { ExchangeRatesModule } from '../../money/exchange-rates/exchange-rates.module';
import { ReceiptsService } from './receipts.service';
import { ReceiptsController } from './receipts.controller';

@Module({
  imports: [ExchangeRatesModule],
  controllers: [ReceiptsController],
  providers: [ReceiptsService],
  exports: [ReceiptsService],
})
export class ReceiptsModule {}
