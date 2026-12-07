import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { TodayController } from './today.controller';
import { TodayService } from './today.service';

@Module({
  imports: [PrismaModule],
  controllers: [TodayController],
  providers: [TodayService],
})
export class TodayModule {}
