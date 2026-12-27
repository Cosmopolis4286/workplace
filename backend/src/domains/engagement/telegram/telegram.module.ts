import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TelegramService } from './telegram.service';
import { TelegramController } from './telegram.controller';
import { TELEGRAM_BOT_FACADE, TELEGRAM_SENDER_FACADE } from './telegram.facade';
import { PrismaModule } from '../../../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [TelegramController],
  providers: [
    TelegramService,
    { provide: TELEGRAM_BOT_FACADE, useExisting: TelegramService },
    { provide: TELEGRAM_SENDER_FACADE, useExisting: TelegramService },
  ],
  exports: [TelegramService, TELEGRAM_BOT_FACADE, TELEGRAM_SENDER_FACADE],
})
export class TelegramModule {}
