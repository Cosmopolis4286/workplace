import { Test, TestingModule } from '@nestjs/testing';
import { NotificationType } from '@prisma/client';
import {
  NotificationsService,
  normalizeNotificationPrefs,
} from '../../domains/engagement/notifications/notifications.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsGateway } from '../../domains/engagement/notifications/notifications.gateway';
import { MailService } from '../../domains/engagement/mail/mail.service';
import { PushService } from '../../domains/engagement/notifications/push.service';
import { TelegramService } from '../../domains/engagement/telegram/telegram.service';

describe('Preferencias de notificación', () => {
  describe('normalizeNotificationPrefs', () => {
    it('sin nada guardado: todos los canales activos y nada silenciado', () => {
      expect(normalizeNotificationPrefs(null)).toEqual({
        channels: { push: true, email: true, telegram: true },
        muted: [],
      });
      expect(normalizeNotificationPrefs({})).toEqual({
        channels: { push: true, email: true, telegram: true },
        muted: [],
      });
    });

    it('solo apaga el canal que está en false', () => {
      expect(
        normalizeNotificationPrefs({ channels: { email: false } }).channels
      ).toEqual({ push: true, email: false, telegram: true });
    });

    it('descarta tipos inválidos y duplicados, y no deja silenciar SYSTEM', () => {
      const prefs = normalizeNotificationPrefs({
        muted: ['REVIEW', 'REVIEW', 'NOPE', 'SYSTEM', 'ORDER'],
      });
      expect(prefs.muted.sort()).toEqual(['ORDER', 'REVIEW']);
    });

    it('tolera basura (array, string, número)', () => {
      expect(normalizeNotificationPrefs([] as any).muted).toEqual([]);
      expect(normalizeNotificationPrefs('x' as any).channels.push).toBe(true);
      expect(
        normalizeNotificationPrefs({ muted: 'ORDER' } as any).muted
      ).toEqual([]);
    });
  });

  describe('NotificationsService con preferencias', () => {
    let service: NotificationsService;
    const prisma = {
      notification: { create: jest.fn() },
      commerce: { findUnique: jest.fn() },
      user: { findUnique: jest.fn() },
      profileSettings: { findUnique: jest.fn(), upsert: jest.fn() },
      deviceToken: { count: jest.fn() },
    };
    const push = { sendToUser: jest.fn().mockResolvedValue(undefined) };
    const mail = {
      sendNotificationEmail: jest.fn().mockResolvedValue(undefined),
    };
    const telegram = {
      notifyUser: jest.fn().mockResolvedValue(undefined),
      getBotUsername: jest.fn().mockReturnValue('workplace_bot'),
    };
    const gateway = { broadcast: jest.fn(), broadcastToUser: jest.fn() };

    const dto = (type: NotificationType) => ({
      type,
      title: 'Título',
      message: 'Mensaje',
    });

    beforeEach(async () => {
      jest.clearAllMocks();
      prisma.notification.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'n1', ...data })
      );
      prisma.user.findUnique.mockResolvedValue({
        email: 'a@b.com',
        firstName: 'Ana',
        isActive: true,
      });
      prisma.profileSettings.findUnique.mockResolvedValue(null);
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          NotificationsService,
          { provide: PrismaService, useValue: prisma },
          { provide: NotificationsGateway, useValue: gateway },
          { provide: MailService, useValue: mail },
          { provide: PushService, useValue: push },
          { provide: TelegramService, useValue: telegram },
        ],
      }).compile();
      service = module.get(NotificationsService);
    });

    it('sin preferencias se comporta como antes: bandeja, push, correo y Telegram', async () => {
      await service.createForUser('u1', dto(NotificationType.ORDER), {
        email: true,
      });
      expect(gateway.broadcastToUser).toHaveBeenCalled();
      expect(push.sendToUser).toHaveBeenCalled();
      expect(telegram.notifyUser).toHaveBeenCalled();
      await new Promise((r) => setImmediate(r));
      expect(mail.sendNotificationEmail).toHaveBeenCalled();
    });

    it('con el correo apagado no manda correo pero sí push y Telegram', async () => {
      prisma.profileSettings.findUnique.mockResolvedValue({
        notificationPrefs: { channels: { email: false } },
      });
      await service.createForUser('u1', dto(NotificationType.ORDER), {
        email: true,
      });
      await new Promise((r) => setImmediate(r));
      expect(mail.sendNotificationEmail).not.toHaveBeenCalled();
      expect(push.sendToUser).toHaveBeenCalled();
      expect(telegram.notifyUser).toHaveBeenCalled();
    });

    it('un tipo silenciado se guarda en la bandeja pero no sale por ningún canal', async () => {
      prisma.profileSettings.findUnique.mockResolvedValue({
        notificationPrefs: { muted: ['REVIEW'] },
      });
      const n = await service.createForUser(
        'u1',
        dto(NotificationType.REVIEW),
        {
          email: true,
        }
      );
      expect(n.id).toBe('n1');
      expect(prisma.notification.create).toHaveBeenCalled();
      expect(gateway.broadcastToUser).toHaveBeenCalled();
      await new Promise((r) => setImmediate(r));
      expect(push.sendToUser).not.toHaveBeenCalled();
      expect(mail.sendNotificationEmail).not.toHaveBeenCalled();
      expect(telegram.notifyUser).not.toHaveBeenCalled();
    });

    it('ACTIVITY (informativo) sí se puede silenciar, a diferencia de SYSTEM', async () => {
      prisma.profileSettings.findUnique.mockResolvedValue({
        notificationPrefs: { muted: ['ACTIVITY'] },
      });
      await service.createForUser('u1', dto(NotificationType.ACTIVITY));
      expect(prisma.notification.create).toHaveBeenCalled();
      expect(push.sendToUser).not.toHaveBeenCalled();
    });

    it('push:false deja el aviso solo en la bandeja, sin vibrar el teléfono', async () => {
      await service.createForUser('u1', dto(NotificationType.SYSTEM), {
        push: false,
      });
      expect(prisma.notification.create).toHaveBeenCalled();
      expect(gateway.broadcastToUser).toHaveBeenCalled();
      expect(push.sendToUser).not.toHaveBeenCalled();
    });

    it('SYSTEM llega siempre aunque esté en la lista guardada', async () => {
      prisma.profileSettings.findUnique.mockResolvedValue({
        notificationPrefs: { muted: ['SYSTEM'] },
      });
      await service.createForUser('u1', dto(NotificationType.SYSTEM));
      expect(push.sendToUser).toHaveBeenCalled();
    });

    it('los pedidos de un comercio respetan el push y Telegram del dueño', async () => {
      prisma.commerce.findUnique.mockResolvedValue({ userId: 'owner' });
      prisma.profileSettings.findUnique.mockResolvedValue({
        notificationPrefs: { channels: { push: false, telegram: false } },
      });
      await service.create('c1', dto(NotificationType.ORDER));
      expect(gateway.broadcast).toHaveBeenCalled();
      expect(push.sendToUser).not.toHaveBeenCalled();
      expect(telegram.notifyUser).not.toHaveBeenCalled();
    });

    it('sin bot de Telegram configurado, el estado lo indica', async () => {
      telegram.getBotUsername.mockReturnValueOnce(undefined);
      prisma.user.findUnique.mockResolvedValue({
        telegramChatId: null,
        emailVerified: false,
      });
      prisma.deviceToken.count.mockResolvedValue(0);
      const view = await service.getPreferencesView('u1');
      expect(view.status.telegramAvailable).toBe(false);
    });

    it('updatePreferences mezcla con lo guardado y devuelve el estado de cada canal', async () => {
      prisma.profileSettings.findUnique.mockResolvedValue({
        notificationPrefs: { channels: { push: false }, muted: ['REVIEW'] },
      });
      prisma.user.findUnique.mockResolvedValue({
        telegramChatId: '123',
        emailVerified: true,
      });
      prisma.deviceToken.count.mockResolvedValue(2);

      const view = await service.updatePreferences('u1', {
        channels: { email: false },
      });

      expect(prisma.profileSettings.upsert).toHaveBeenCalledWith({
        where: { userId: 'u1' },
        create: {
          userId: 'u1',
          notificationPrefs: {
            channels: { push: false, email: false, telegram: true },
            muted: ['REVIEW'],
          },
        },
        update: {
          notificationPrefs: {
            channels: { push: false, email: false, telegram: true },
            muted: ['REVIEW'],
          },
        },
      });
      expect(view.status).toEqual({
        telegramAvailable: true,
        telegramLinked: true,
        emailVerified: true,
        pushDevices: 2,
      });
      expect(view.unmutable).toEqual(['SYSTEM']);
    });
  });
});
