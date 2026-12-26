import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { ProductStatus } from '@prisma/client';
import { appConfig } from '../../../config/app-config';
import type {
  TelegramButton,
  TelegramReply,
} from '../../engagement/telegram/telegram.facade';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import {
  KYC_POLICY_FACADE,
  KycPolicyFacade,
} from '../../platform/platform-settings/kyc-policy.facade';
import {
  CatalogService,
  resolveCatalogDelivery,
} from '../catalog/catalog.service';

const DRAFT_TTL_SECONDS = 15 * 60;
const MAX_QTY = 99;

export const searchListKey = (chatId: string) => `telegram:search:${chatId}`;
const draftKey = (chatId: string) => `telegram:order:${chatId}`;

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (n: number) => `$${n.toFixed(2)}`;

const CANCEL_BUTTON: TelegramButton = { text: '❌ Cancelar', data: 'o:no' };
const withButtons = (
  text: string,
  buttons: TelegramButton[][]
): TelegramReply => ({
  text,
  buttons,
});
/** Id de producto válido para ir en un botón (callback_data ≤ 64 bytes). */
const PRODUCT_ID = /^[\w-]{1,50}$/;

interface DeliveryOption {
  label: string;
  deliveryType: 'PICKUP' | 'HOME_DELIVERY';
  zone?: string;
  fee: number;
}

interface Draft {
  step: 'qty' | 'delivery' | 'address' | 'confirm';
  productId: string;
  commerceId: string;
  title: string;
  commerceName: string;
  price: number;
  qty?: number;
  options?: DeliveryOption[];
  chosen?: DeliveryOption;
  address?: string;
}

const CANCEL = new Set(['cancelar', 'cancel', 'no', 'salir']);
const CONFIRM = new Set(['si', 'sí', 's', 'ok', 'confirmar', 'confirmo']);

/**
 * Pedido por Telegram, paso a paso: número del resultado → cantidad → entrega
 * → (dirección) → confirmación. Crea el pedido con el mismo `createOrder` de
 * la web, así que aplican las mismas reglas (stock, zonas, límites, Pago
 * Protegido). Requiere cuenta vinculada y la misma política de verificación.
 */
@Injectable()
export class TelegramOrderFlow {
  private readonly logger = new Logger(TelegramOrderFlow.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly catalog: CatalogService,
    @Inject(KYC_POLICY_FACADE) private readonly kyc: KycPolicyFacade
  ) {}

  /** Devuelve la respuesta si el mensaje es parte de un pedido; null si no. */
  async handle(chatId: string, rawText: string): Promise<TelegramReply | null> {
    const text = rawText.trim();
    const lower = text.toLowerCase();
    const draft = await this.loadDraft(chatId);

    if (draft) {
      if (CANCEL.has(lower)) {
        await this.redis.del(draftKey(chatId));
        return '❌ Pedido cancelado. Escribe lo que buscas cuando quieras.';
      }
      return this.advance(chatId, draft, text);
    }

    if (/^\d{1,2}$/.test(text)) return this.start(chatId, Number(text));
    return null;
  }

  // ─── Paso 0: elegir un resultado ──────────────────────────────────────────

  private async start(chatId: string, n: number): Promise<TelegramReply> {
    const raw = await this.redis.get(searchListKey(chatId));
    const ids: string[] = raw ? JSON.parse(raw) : [];
    if (!ids.length) {
      return 'Primero busca algo (por ejemplo: <i>pollo</i>) y luego responde con el número del producto que quieres.';
    }
    const productId = ids[n - 1];
    if (!productId) {
      return `Elige un número del 1 al ${ids.length}, o escribe otra búsqueda.`;
    }
    return this.startProduct(chatId, productId);
  }

  /** Inicia el pedido de un producto (por número o por botón). */
  private async startProduct(
    chatId: string,
    productId: string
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
      return `🔗 Para pedir por Telegram primero vincula tu cuenta: en WorkPlace abre tu perfil y toca «Recibir avisos por Telegram». Después vuelve y responde con el número.`;
    }
    if (!user.emailVerified) {
      return '📧 Verifica tu correo en WorkPlace para poder pedir.';
    }
    if (!user.phone?.trim()) {
      return '📱 Agrega tu teléfono en tu perfil de WorkPlace: el comercio lo necesita para coordinar la entrega.';
    }
    const policy = await this.kyc.evaluateForUser(
      'catalog.order',
      {
        authenticated: true,
        phoneVerified: Boolean(user.phoneVerifiedAt),
        kycStatus: user.kycStatus,
      },
      user.id
    );
    if (!policy.allowed) {
      return `🔒 ${esc(policy.reason ?? 'Debes completar tu verificación en WorkPlace para pedir.')}`;
    }

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        name: true,
        price: true,
        status: true,
        forSale: true,
        commerceId: true,
        commerce: { select: { name: true, isPublic: true } },
      },
    });
    if (
      !product ||
      !product.forSale ||
      product.status !== ProductStatus.AVAILABLE ||
      product.commerce.isPublic === false
    ) {
      return 'Ese producto ya no está disponible. Haz otra búsqueda.';
    }

    const draft: Draft = {
      step: 'qty',
      productId: product.id,
      commerceId: product.commerceId,
      title: product.name,
      commerceName: product.commerce.name,
      price: Number(product.price),
    };
    await this.saveDraft(chatId, draft);
    return withButtons(
      `🛒 <b>${esc(product.name)}</b> — ${esc(product.commerce.name)} · ${money(draft.price)}\n\n¿Cuántas unidades quieres? Toca una o escribe el número (1 a ${MAX_QTY}).`,
      [
        [1, 2, 3, 5].map((n) => ({ text: String(n), data: `o:q:${n}` })),
        [CANCEL_BUTTON],
      ]
    );
  }

  // ─── Botones ──────────────────────────────────────────────────────────────

  /**
   * Un botón tocado. Cada uno equivale a escribir lo mismo, y solo vale en el
   * paso para el que se mostró: un botón viejo no puede saltarse pasos ni
   * confirmar un pedido que ya no está en curso.
   */
  async handleCallback(
    chatId: string,
    data: string
  ): Promise<TelegramReply | null> {
    const [ns, kind, arg] = data.split(':');
    if (ns !== 'o') return null;
    const stale =
      'Ese paso ya pasó. Escribe lo que buscas para empezar de nuevo.';

    if (kind === 'p') {
      if (!arg || !PRODUCT_ID.test(arg)) return stale;
      return this.startProduct(chatId, arg);
    }

    const draft = await this.loadDraft(chatId);
    if (kind === 'no') {
      if (!draft) return stale;
      await this.redis.del(draftKey(chatId));
      return '❌ Pedido cancelado. Escribe lo que buscas cuando quieras.';
    }
    if (!draft) return stale;
    if (kind === 'q' && draft.step === 'qty') {
      return this.stepQty(chatId, draft, arg ?? '');
    }
    if (kind === 'd' && draft.step === 'delivery') {
      return this.stepDelivery(chatId, draft, String(Number(arg) + 1));
    }
    if (kind === 'ok' && draft.step === 'confirm') {
      return this.stepConfirm(chatId, draft, 'si');
    }
    return stale;
  }

  // ─── Pasos siguientes ─────────────────────────────────────────────────────

  private async advance(
    chatId: string,
    draft: Draft,
    text: string
  ): Promise<TelegramReply> {
    switch (draft.step) {
      case 'qty':
        return this.stepQty(chatId, draft, text);
      case 'delivery':
        return this.stepDelivery(chatId, draft, text);
      case 'address':
        return this.stepAddress(chatId, draft, text);
      case 'confirm':
        return this.stepConfirm(chatId, draft, text);
    }
  }

  private async stepQty(chatId: string, draft: Draft, text: string) {
    const qty = /^\d{1,2}$/.test(text) ? Number(text) : 0;
    if (qty < 1 || qty > MAX_QTY) {
      return `Escribe una cantidad entre 1 y ${MAX_QTY}, o <b>cancelar</b>.`;
    }
    const subtotal = draft.price * qty;
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: draft.commerceId },
      select: {
        settings: {
          select: {
            deliveryZones: true,
            pickupEnabled: true,
            freeDeliveryMinimum: true,
          },
        },
      },
    });
    const settings = commerce?.settings ?? null;
    const options = this.buildOptions(settings, subtotal);
    if (!options.length) {
      await this.redis.del(draftKey(chatId));
      return 'Este comercio no tiene formas de entrega configuradas por ahora. Pídelo desde la web o prueba con otro.';
    }
    const next: Draft = { ...draft, step: 'delivery', qty, options };
    await this.saveDraft(chatId, next);
    const lines = options.map(
      (o, i) =>
        `${i + 1}. ${esc(o.label)}${o.fee > 0 ? ` (+${money(o.fee)})` : ''}`
    );
    return withButtons(
      `${qty} × ${esc(draft.title)} = ${money(subtotal)}\n\n¿Cómo lo recibes?\n${lines.join('\n')}\n\nToca una opción o responde con el número.`,
      [
        ...options.map((o, i) => [
          {
            text: `${i + 1}. ${o.label}${o.fee > 0 ? ` (+${money(o.fee)})` : ''}`.slice(
              0,
              60
            ),
            data: `o:d:${i}`,
          },
        ]),
        [CANCEL_BUTTON],
      ]
    );
  }

  /** Mismas reglas de envío que la web (resolveCatalogDelivery) para cada opción. */
  private buildOptions(
    settings: {
      deliveryZones: any;
      pickupEnabled: boolean;
      freeDeliveryMinimum: any;
    } | null,
    subtotal: number
  ): DeliveryOption[] {
    const options: DeliveryOption[] = [];
    if (!settings || settings.pickupEnabled !== false) {
      options.push({
        label: 'Retiro en el local',
        deliveryType: 'PICKUP',
        fee: 0,
      });
    }
    const zones: { name: string }[] = Array.isArray(settings?.deliveryZones)
      ? settings!.deliveryZones.filter(
          (z: any) =>
            z && typeof z.name === 'string' && typeof z.fee === 'number'
        )
      : [];
    if (!zones.length) {
      options.push({
        label: 'Entrega a domicilio',
        deliveryType: 'HOME_DELIVERY',
        fee: 0,
      });
    }
    for (const z of zones) {
      try {
        const { deliveryFee } = resolveCatalogDelivery(
          { deliveryType: 'HOME_DELIVERY', deliveryZone: z.name },
          settings,
          subtotal
        );
        options.push({
          label: `Entrega a ${z.name}`,
          deliveryType: 'HOME_DELIVERY',
          zone: z.name,
          fee: Number(deliveryFee ?? 0),
        });
      } catch {
        // zona inválida: no se ofrece
      }
    }
    return options;
  }

  private async stepDelivery(chatId: string, draft: Draft, text: string) {
    const options = draft.options ?? [];
    const idx = /^\d{1,2}$/.test(text) ? Number(text) - 1 : -1;
    const chosen = options[idx];
    if (!chosen) {
      return `Elige un número del 1 al ${options.length}, o <b>cancelar</b>.`;
    }
    if (chosen.deliveryType === 'HOME_DELIVERY') {
      await this.saveDraft(chatId, { ...draft, step: 'address', chosen });
      return withButtons(
        '📍 ¿A qué dirección lo llevamos? Escribe la calle, casa o un punto de referencia.',
        [[CANCEL_BUTTON]]
      );
    }
    const next: Draft = { ...draft, step: 'confirm', chosen };
    await this.saveDraft(chatId, next);
    return this.summary(next);
  }

  private async stepAddress(chatId: string, draft: Draft, text: string) {
    if (text.length < 5 || text.length > 300) {
      return 'Escribe una dirección o referencia de entre 5 y 300 caracteres, o <b>cancelar</b>.';
    }
    const next: Draft = { ...draft, step: 'confirm', address: text };
    await this.saveDraft(chatId, next);
    return this.summary(next);
  }

  private summary(d: Draft): TelegramReply {
    const subtotal = d.price * (d.qty ?? 1);
    const fee = d.chosen?.fee ?? 0;
    const lines = [
      '📝 <b>Confirma tu pedido</b>',
      `${d.qty} × ${esc(d.title)} — ${esc(d.commerceName)}`,
      `Subtotal: ${money(subtotal)}`,
    ];
    if (fee > 0) lines.push(`Envío: ${money(fee)}`);
    lines.push(`<b>Total: ${money(subtotal + fee)}</b>`);
    lines.push(`Entrega: ${esc(d.chosen?.label ?? '')}`);
    if (d.address) lines.push(`Dirección: ${esc(d.address)}`);
    lines.push(
      '\nEl pago lo acuerdas con el comercio.',
      'Toca un botón, o responde <b>SI</b> para confirmar o <b>NO</b> para cancelar.'
    );
    return withButtons(lines.join('\n'), [
      [{ text: '✅ Confirmar pedido', data: 'o:ok' }, CANCEL_BUTTON],
    ]);
  }

  private async stepConfirm(chatId: string, draft: Draft, text: string) {
    if (!CONFIRM.has(text.toLowerCase())) {
      return 'Responde <b>SI</b> para confirmar el pedido o <b>NO</b> para cancelarlo.';
    }
    // Se borra antes de crear: un segundo «SI» no puede duplicar el pedido.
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
      return 'No pude identificar tu cuenta. Vuelve a vincular Telegram desde tu perfil.';
    }

    try {
      await this.catalog.createOrder(
        {
          commerceId: draft.commerceId,
          items: [{ productId: draft.productId, quantity: draft.qty ?? 1 }],
          deliveryType: draft.chosen?.deliveryType ?? 'PICKUP',
          deliveryZone: draft.chosen?.zone,
          address: draft.address,
          buyerName: `${user.firstName} ${user.lastName}`.trim().slice(0, 100),
          buyerPhone: user.phone.slice(0, 30),
          buyerEmail: user.email,
          notes: 'Pedido hecho por Telegram',
        } as any,
        user.id
      );
    } catch (e) {
      if (e instanceof HttpException) {
        const body = e.getResponse() as any;
        const message =
          typeof body === 'string' ? body : (body?.message ?? e.message);
        return `⚠️ No se pudo crear el pedido: ${esc(Array.isArray(message) ? message.join(', ') : String(message))}`;
      }
      this.logger.error(`Telegram order failed: ${(e as Error).message}`);
      return '⚠️ No pude crear el pedido ahora. Intenta de nuevo en unos minutos.';
    }
    return `✅ ¡Pedido enviado a <b>${esc(draft.commerceName)}</b>! El comercio te avisará cuando lo confirme. Míralo aquí: ${appConfig.frontendUrl()}/my-orders`;
  }

  // ─── Estado en Redis ──────────────────────────────────────────────────────

  private async loadDraft(chatId: string): Promise<Draft | null> {
    const raw = await this.redis.get(draftKey(chatId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Draft;
    } catch {
      return null;
    }
  }

  private saveDraft(chatId: string, draft: Draft) {
    return this.redis.setex(
      draftKey(chatId),
      DRAFT_TTL_SECONDS,
      JSON.stringify(draft)
    );
  }
}
