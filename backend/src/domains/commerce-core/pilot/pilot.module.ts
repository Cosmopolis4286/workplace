import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { PilotController } from './pilot.controller';
import { PilotService } from './pilot.service';

@Module({
  imports: [PrismaModule],
  controllers: [PilotController],
  providers: [PilotService],
})
export class PilotModule {}
