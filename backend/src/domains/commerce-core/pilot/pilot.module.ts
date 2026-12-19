import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { PilotController, SearchGateController } from './pilot.controller';
import { PilotService } from './pilot.service';
import { PilotSnapshotScheduler } from './pilot-snapshot.scheduler';

@Module({
  imports: [PrismaModule],
  controllers: [PilotController, SearchGateController],
  providers: [PilotService, PilotSnapshotScheduler],
})
export class PilotModule {}
