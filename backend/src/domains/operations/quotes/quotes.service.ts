import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';
import { toNumber } from '../../../common/money/money';
import { CapabilitiesService } from '../../../common/capabilities/capabilities.service';
import { CreateQuoteDto, RespondQuoteDto } from './dto/quote.dto';
import {
  MAX_OPEN_PER_USER,
  newQuoteToken,
  quoteTotal,
  validateItems,
  validUntilFrom,
  viewStatus,
  type QuoteItem,
} from './quote.util';

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade,
    private readonly capabilities: CapabilitiesService
  ) {}

  private present(q: {
    id: string;
    token: string;
    title: string;
    clientName: string | null;
    items: Prisma.JsonValue;
    total: Prisma.Decimal;
    currency: string;
    note: string | null;
    validUntil: Date;
    status: string;
    respondedAt: Date | null;
    responderName: string | null;
    responseNote: string | null;
    createdAt: Date;
  }) {
    return {
      id: q.id,
      token: q.token,
      title: q.title,
      clientName: q.clientName,
      items: q.items as unknown as QuoteItem[],
      total: toNumber(q.total),
      currency: q.currency,
      note: q.note,
      validUntil: q.validUntil,
      status: viewStatus(q),
      respondedAt: q.respondedAt,
      responderName: q.responderName,
      responseNote: q.responseNote,
      createdAt: q.createdAt,
    };
  }

  async create(userId: string, dto: CreateQuoteDto) {
    // Armar presupuestos es de quien vende o presta un servicio: un cliente
    // sin perfil de negocio ni profesional no los necesita.
    const caps = await this.capabilities.resolve(userId);
    if (
      !caps.HAS_COMMERCE &&
      !caps.HAS_BUSINESS_PROFILE &&
      !caps.HAS_PROFESSIONAL_PROFILE
    )
      throw new ForbiddenException(
        'Los presupuestos son para negocios y profesionales. Activa tu perfil de negocio o profesional para usarlos.'
      );
    const items: QuoteItem[] = dto.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    }));
    validateItems(items);

    // Tope de enlaces abiertos: una cuenta no debe poder inundar de
    // presupuestos pendientes (ni usar la plataforma como buzón de enlaces).
    const open = await this.prisma.quote.count({
      where: {
        ownerId: userId,
        status: 'PENDING',
        validUntil: { gt: new Date() },
      },
    });
    if (open >= MAX_OPEN_PER_USER) {
      throw new ConflictException(
        `Ya tienes ${MAX_OPEN_PER_USER} presupuestos abiertos. Cancela o espera a que venzan los que ya no uses.`
      );
    }

    const created = await this.prisma.quote.create({
      data: {
        token: newQuoteToken(),
        ownerId: userId,
        title: dto.title,
        clientName: dto.clientName || null,
        items: items as unknown as Prisma.InputJsonValue,
        total: quoteTotal(items),
        note: dto.note || null,
        validUntil: validUntilFrom(dto.validDays),
      },
    });
    return this.present(created);
  }

  async listMine(userId: string) {
    const rows = await this.prisma.quote.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { data: rows.map((r) => this.present(r)) };
  }

  async cancel(userId: string, id: string) {
    // Solo un presupuesto pendiente del propio usuario: updateMany condicionado
    // evita cancelar uno que el cliente acaba de aceptar.
    const done = await this.prisma.quote.updateMany({
      where: { id, ownerId: userId, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    if (done.count === 0) {
      const exists = await this.prisma.quote.findFirst({
        where: { id, ownerId: userId },
        select: { status: true },
      });
      if (!exists) throw new NotFoundException('Presupuesto no encontrado');
      throw new ConflictException(
        'Solo se puede cancelar un presupuesto que sigue pendiente'
      );
    }
    return { cancelled: true };
  }

  /**
   * Lo que ve el cliente desde el enlace: solo lo necesario para decidir. No
   * expone el id, el correo ni el teléfono de quien lo hizo; el nombre que se
   * muestra es el del comercio o, si no tiene, el nombre de pila.
   */
  async getPublic(token: string) {
    const q = await this.prisma.quote.findUnique({
      where: { token },
      include: {
        owner: {
          select: {
            firstName: true,
            lastName: true,
            commerce: { select: { name: true } },
          },
        },
      },
    });
    if (!q) throw new NotFoundException('Presupuesto no encontrado');
    const view = this.present(q);
    return {
      title: view.title,
      clientName: view.clientName,
      items: view.items,
      total: view.total,
      currency: view.currency,
      note: view.note,
      validUntil: view.validUntil,
      status: view.status,
      respondedAt: view.respondedAt,
      from:
        q.owner.commerce?.name ??
        `${q.owner.firstName} ${q.owner.lastName}`.trim(),
    };
  }

  async respond(token: string, dto: RespondQuoteDto) {
    const q = await this.prisma.quote.findUnique({ where: { token } });
    if (!q) throw new NotFoundException('Presupuesto no encontrado');
    const view = viewStatus(q);
    if (view === 'EXPIRED') {
      throw new BadRequestException(
        'Este presupuesto ya venció: pídele uno nuevo a quien te lo envió'
      );
    }
    if (view !== 'PENDING') {
      throw new ConflictException('Este presupuesto ya fue respondido');
    }

    // Condicionado a PENDING y vigente: dos respuestas a la vez (o aceptar
    // justo cuando vence) no se pisan.
    const now = new Date();
    const done = await this.prisma.quote.updateMany({
      where: { id: q.id, status: 'PENDING', validUntil: { gte: now } },
      data: {
        status: dto.accept ? 'ACCEPTED' : 'REJECTED',
        respondedAt: now,
        responderName: dto.name,
        responseNote: dto.note || null,
      },
    });
    if (done.count === 0) {
      throw new ConflictException('Este presupuesto ya fue respondido');
    }

    // Avisar nunca debe romper la respuesta del cliente.
    Promise.resolve()
      .then(() =>
        this.notifications.createForUser(q.ownerId, {
          type: NotificationType.ACTIVITY,
          title: dto.accept
            ? '✅ Aceptaron tu presupuesto'
            : '❌ Rechazaron tu presupuesto',
          message: `${dto.name} ${dto.accept ? 'aceptó' : 'rechazó'} «${q.title}» (${toNumber(q.total).toFixed(2)} ${q.currency}).${dto.note ? ` Dice: ${dto.note}` : ''}`,
          link: '/presupuestos',
          metadata: { quoteId: q.id, accepted: dto.accept },
        })
      )
      .catch(() => undefined);

    return { status: dto.accept ? 'ACCEPTED' : 'REJECTED' };
  }
}
