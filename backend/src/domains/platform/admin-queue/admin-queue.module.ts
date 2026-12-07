import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { AdminQueueController } from './admin-queue.controller';
import { AdminQueueService } from './admin-queue.service';

@Module({
  imports: [PrismaModule],
  controllers: [AdminQueueController],
  providers: [AdminQueueService],
})
export class AdminQueueModule {}
