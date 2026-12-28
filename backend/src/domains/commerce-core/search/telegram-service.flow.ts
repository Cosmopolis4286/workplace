import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { ServiceStatus } from '@prisma/client';
import { appConfig } from '../../../config/app-config';
import { detectContactInfo } from '../../../common/utils/contact-redaction.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import type {
  TelegramButton,
  TelegramReply,
} from '../../engagement/telegram/telegram.facade';
import {
  KYC_POLICY_FACADE,
  KycPolicyFacade,
} from '../../platform/platform-settings/kyc-policy.facade';
import {
  SERVICES_FACADE,
  type ServicesFacade,
} from '../services/services.facade';
import {
  formatServiceDate,
  modalityFor,
  parseServiceDate,
} from './telegram-service.util';

const DRAFT_TTL_SECONDS = 15 * 60;
const MAX_DESCRIPTION = 600;
const SERVICE_ID = /^[\w-]{1,50}$/;

const draftKey = (chatId: string) => `telegram:service:${chatId}`;

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const CANCEL_BUTTON: TelegramButton = { text: '❌ Cancelar', data: 's:no' };
const CANCEL_WORDS = new Set(['cancelar', 'cancel', 'no', 'salir']);

interface Draft {
  step: 'date' | 'address' | 'description' | 'confirm';
  serviceId: string;
  serviceName: string;
  providerName: string;
  modality: 'IN_PERSON' | 'REMOTE' | 'ANY';
  date?: string;
  address?: string;
  description?: string;
}

/**
 * Solicitud de un servicio por Telegram, paso a paso: fecha → (dirección, si
 * el servicio es presencial) → detalles → confirmación. Crea la solicitud con
 * el mismo `createServiceRequest` de la web, así que aplican las mismas reglas
 * (proveedor activo, no pedirse a uno mismo, una solicitud abierta por
 * servicio, tope de solicitudes). Requiere cuenta vinculada con correo y
 * teléfono, y la política de verificación de `service.request`.
 */
@Injectable()
export class TelegramServiceFlow {
  private readonly logger = new Logger(TelegramServiceFlow.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(SERVICES_FACADE) private readonly services: ServicesFacade,
    @Inject(KYC_POLICY_FACADE) private readonly kyc: KycPolicyFacade
  ) {}

  /** Texto libre: solo lo atiende si hay una solicitud en curso. */
  async handle(chatId: string, rawText: string): Promise<TelegramReply | null> {
    const draft = await this.loadDraft(chatId);
    if (!draft) return null;
    const text = rawText.trim();
    if (CANCEL_WORDS.has(text.toLowerCase())) {
      await this.redis.del(draftKey(chatId));
      return '❌ Solicitud cancelada. Escribe lo que buscas cuando quieras.';
    }
    switch (draft.step) {
      case 'date':
        return this.stepDate(chatId, draft, text);
      case 'address':
        return this.stepAddress(chatId, draft, text);
      case 'description':
        return this.stepDescription(chatId, draft, text);
      case 'confirm':
        return this.stepConfirm(chatId, draft, text);
    }
  }

  /** Botones `s:…`. Cada uno solo vale en el paso para el que se mostró. */
  async handleCallback(
    chatId: string,
    data: string
  ): Promise<TelegramReply | null> {
    const [ns, kind, arg] = data.split(':');
    if (ns !== 's') return null;
    const stale =
      'Ese paso ya pasó. Escribe lo que buscas para empezar de nuevo.';

    if (kind === 'p') {
      if (!arg || !SERVICE_ID.test(arg)) return stale;
      return this.start(chatId, arg);
    }
    const draft = await this.loadDraft(chatId);
    if (!draft) return stale;
    if (kind === 'no') {
      await this.redis.del(draftKey(chatId));
      return '❌ Solicitud cancelada. Escribe lo que buscas cuando quieras.';
    }
    if (kind === 'd' && draft.step === 'date') {
      return this.stepDate(
        chatId,
        draft,
        ['hoy', 'mañana', 'pasado mañana'][Number(arg)] ?? ''
      );
    }
    if (kind === 'nd' && draft.step === 'description') {
      return this.toConfirm(chatId, { ...draft, description: undefined });
    }
    if (kind === 'ok' && draft.step === 'confirm') {
      return this.stepConfirm(chatId, draft, 'si');
    }
    return stale;
  }

  // ─── Paso 0: elegir el servicio ───────────────────────────────────────────

  private async start(
    chatId: string,
    serviceId: string
  ): Promise<TelegramReply> {
    const user = await this.prisma.user.findFirst({
      where: { telegramChatId: chatId },
      select: {
        id: true,
        emailVerified: true,
        phone: true,
        phoneVerifiedAt: true,
        kycStatus: true,
      },
    });
    if (!user) {
      return '🔗 Para solicitar un servicio por Telegram primero vincula tu cuenta: en WorkPlace abre tu perfil y toca «Recibir avisos por Telegram». Después vuelve y toca el servicio.';
    }
    if (!user.emailVerified) {
      return '📧 Verifica tu correo en WorkPlace para poder solicitar servicios.';
    }
    if (!user.phone?.trim()) {
      return '📱 Agrega tu teléfono en tu perfil de WorkPlace: el prestador lo necesita para coordinar contigo.';
    }
    const policy = await this.kyc.evaluateForUser(
      'service.request',
      {
        authenticated: true,
        phoneVerified: Boolean(user.phoneVerifiedAt),
        kycStatus: user.kycStatus,
      },
      user.id
    );
    if (!policy.allowed) {
      return `🔒 ${esc(policy.reason ?? 'Debes completar tu verificación en WorkPlace para solicitar servicios.')}`;
    }

    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
      select: {
        id: true,
        name: true,
        status: true,
        userId: true,
        modalities: true,
        user: { select: { firstName: true, lastName: true, isActive: true } },
      },
    });
    if (
      !service ||
      service.status !== ServiceStatus.ACTIVE ||
      !service.user.isActive
    ) {
      return 'Ese servicio ya no está disponible. Haz otra búsqueda.';
    }
    if (service.userId === user.id) {
      return 'Ese servicio es tuyo: no puedes solicitártelo a ti mismo.';
    }

    const draft: Draft = {
      step: 'date',
      serviceId: service.id,
      serviceName: service.name,
      providerName: `${service.user.firstName} ${service.user.lastName}`.trim(),
      modality: modalityFor(service.modalities),
    };
    await this.saveDraft(chatId, draft);
    return {
      text: `🛠️ <b>${esc(service.name)}</b> — ${esc(draft.providerName)}\n\n¿Para qué día lo necesitas? Toca una opción o escribe una fecha (por ejemplo <b>25/12</b>).`,
      buttons: [
        [
          { text: 'Hoy', data: 's:d:0' },
          { text: 'Mañana', data: 's:d:1' },
          { text: 'Pasado mañana', data: 's:d:2' },
        ],
        [CANCEL_BUTTON],
      ],
    };
  }

  // ─── Pasos ────────────────────────────────────────────────────────────────

  private async stepDate(
    chatId: string,
    draft: Draft,
    text: string
  ): Promise<TelegramReply> {
    const date = parseServiceDate(text, new Date());
    if (!date) {
      return {
        text: 'No entendí esa fecha, o ya pasó. Toca una opción o escribe algo como <b>25/12</b> (hasta 90 días adelante).',
        buttons: [
          [
            { text: 'Hoy', data: 's:d:0' },
            { text: 'Mañana', data: 's:d:1' },
            { text: 'Pasado mañana', data: 's:d:2' },
          ],
          [CANCEL_BUTTON],
        ],
      };
    }
    if (draft.modality === 'IN_PERSON') {
      await this.saveDraft(chatId, { ...draft, date, step: 'address' });
      return {
        text: '📍 Es un servicio presencial. Escribe la dirección o zona donde lo necesitas (por ejemplo: <i>Casacoima, calle 3 con av. principal</i>).',
        buttons: [[CANCEL_BUTTON]],
      };
    }
    return this.askDescription(chatId, { ...draft, date });
  }

  private async stepAddress(
    chatId: string,
    draft: Draft,
    text: string
  ): Promise<TelegramReply> {
    if (text.length < 5 || text.length > 200) {
      return 'La dirección debe tener entre 5 y 200 caracteres. Escríbela de nuevo.';
    }
    return this.askDescription(chatId, { ...draft, address: text });
  }

  private async askDescription(
    chatId: string,
    draft: Draft
  ): Promise<TelegramReply> {
    await this.saveDraft(chatId, { ...draft, step: 'description' });
    return {
      text: '📝 Cuéntale al prestador qué necesitas (opcional). Sin teléfonos, correos ni enlaces: la conversación se hace dentro de WorkPlace.',
      buttons: [[{ text: 'Sin detalles', data: 's:nd' }], [CANCEL_BUTTON]],
    };
  }

  private async stepDescription(
    chatId: string,
    draft: Draft,
    text: string
  ): Promise<TelegramReply> {
    if (text.length > MAX_DESCRIPTION) {
      return `Es muy largo (máximo ${MAX_DESCRIPTION} caracteres). Resúmelo un poco.`;
    }
    const contact = detectContactInfo(text);
    if (contact.length) {
      return `Por seguridad no se pueden compartir datos de contacto (${contact.join(', ')}). Quítalos y escribe de nuevo: el prestador te escribirá por WorkPlace.`;
    }
    return this.toConfirm(chatId, { ...draft, description: text });
  }

  private async toConfirm(
    chatId: string,
    draft: Draft
  ): Promise<TelegramReply> {
    await this.saveDraft(chatId, { ...draft, step: 'confirm' });
    const lines = [
      `🛠️ <b>${esc(draft.serviceName)}</b> — ${esc(draft.providerName)}`,
      `📅 ${esc(formatServiceDate(draft.date as string))}`,
    ];
    if (draft.address) lines.push(`📍 ${esc(draft.address)}`);
    if (draft.description) lines.push(`📝 ${esc(draft.description)}`);
    lines.push(
      '\nEl prestador recibirá tu solicitud y te responderá; el precio se acuerda con él. ¿La envío?'
    );
    return {
      text: lines.join('\n'),
      buttons: [
        [{ text: '✅ Enviar solicitud', data: 's:ok' }],
        [CANCEL_BUTTON],
      ],
    };
  }

  private async stepConfirm(
    chatId: string,
    draft: Draft,
    text: string
  ): Promise<TelegramReply> {
    if (
      !['si', 'sí', 's', 'ok', 'confirmar', 'confirmo'].includes(
        text.toLowerCase()
      )
    ) {
      return {
        text: 'Toca «Enviar solicitud» para confirmar, o escribe <b>cancelar</b>.',
        buttons: [
          [{ text: '✅ Enviar solicitud', data: 's:ok' }],
          [CANCEL_BUTTON],
        ],
      };
    }
    // Se borra antes de crear: un segundo toque no envía dos solicitudes.
    const taken = await this.redis.setNx(`${draftKey(chatId)}:send`, 60, '1');
    if (!taken) return 'Tu solicitud ya se está enviando.';
    await this.redis.del(draftKey(chatId));

    const user = await this.prisma.user.findFirst({
      where: { telegramChatId: chatId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        email: true,
      },
    });
    if (!user?.phone) {
      return '📱 Agrega tu teléfono en tu perfil de WorkPlace y vuelve a intentarlo.';
    }
    try {
      await this.services.createServiceRequest(
        {
          serviceId: draft.serviceId,
          serviceName: draft.serviceName,
          providerId: '',
          providerName: draft.providerName,
          modality: draft.modality as never,
          preferredDate: draft.date as string,
          address: draft.address,
          clientName: `${user.firstName} ${user.lastName}`.trim(),
          clientPhone: user.phone,
          clientEmail: user.email,
          description: draft.description,
        },
        user.id
      );
    } catch (e) {
      if (e instanceof HttpException) {
        return `⚠️ ${esc(e.message)}`;
      }
      this.logger.warn(`Solicitud por Telegram falló: ${(e as Error).message}`);
      return '⚠️ No pude enviar la solicitud ahora. Inténtalo de nuevo en un momento.';
    }
    return `✅ Solicitud enviada a <b>${esc(draft.providerName)}</b>. Te avisaremos por aquí cuando responda. También puedes seguirla en ${appConfig.frontendUrl()}/service-requests`;
  }

  // ─── Borrador ─────────────────────────────────────────────────────────────

  private async loadDraft(chatId: string): Promise<Draft | null> {
    const raw = await this.redis.get(draftKey(chatId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Draft;
    } catch {
      return null;
    }
  }

  private async saveDraft(chatId: string, draft: Draft): Promise<void> {
    await this.redis.setex(
      draftKey(chatId),
      DRAFT_TTL_SECONDS,
      JSON.stringify(draft)
    );
  }
}
