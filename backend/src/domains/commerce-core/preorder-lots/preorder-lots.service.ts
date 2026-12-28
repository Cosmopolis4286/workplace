import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { assertBusinessText } from '../../../common/utils/business-text.util';
import { NotificationType, PreorderLotStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';
import { toNumber } from '../../../common/money/money';
import { randomBytes } from 'crypto';
import {
  AdjustOrderDto,
  CreateClaimDto,
  CreateLotDto,
  ReadingDto,
  GuestReserveDto,
  ReserveDto,
  ResolveClaimDto,
} from './dto/preorder-lot.dto';
import {
  canTransition,
  checkReservationItems,
  decideCutoff,
  depositAmount,
  normalizePhone,
  orderTotal,
  tempOutOfRange,
} from './preorder-lot.util';

const MAX_OPEN_LOTS_PER_ORGANIZER = 5;
// Tope de reservas sin cuenta por lote: sin él, cualquiera podría llenar el cupo.
const MAX_GUEST_ORDERS_PER_LOT = 150;
const MAX_CUTOFF_DAYS = 45;
const DAY_MS = 86_400_000;
const LINK = '/lotes';

const lotInclude = {
  products: true,
  organizer: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.PreorderLotInclude;

const orderInclude = {
  items: { include: { product: true } },
} satisfies Prisma.PreorderOrderInclude;

type OrderWithItems = Prisma.PreorderOrderGetPayload<{
  include: typeof orderInclude;
}>;

@Injectable()
export class PreorderLotsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade
  ) {}

  // Avisar nunca debe romper la operación.
  private notify(
    userId: string | null,
    title: string,
    message: string,
    color = 'blue'
  ) {
    // Una reserva sin cuenta no tiene a quién avisar dentro de la app.
    if (!userId) return;
    Promise.resolve()
      .then(() =>
        this.notifications.createForUser(
          userId,
          {
            type: NotificationType.ACTIVITY,
            title,
            message,
            color,
            link: LINK,
          },
          // Con poca señal el push puede no llegar: copia por Telegram.
          { telegram: true }
        )
      )
      .catch(() => undefined);
  }

  // ── Presentación ─────────────────────────────────────────────────────────────

  private shapeOrder(order: OrderWithItems, depositPct: number) {
    const items = order.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      name: i.product.name,
      presentation: i.product.presentation,
      currencyCode: i.product.currencyCode,
      requestedKg: toNumber(i.requestedKg, 3),
      finalKg: i.finalKg === null ? null : toNumber(i.finalKg, 3),
      unitPrice: toNumber(i.unitPrice),
    }));
    const total = orderTotal(items);
    return {
      id: order.id,
      lotId: order.lotId,
      buyerId: order.buyerId,
      isGuest: !order.buyerId,
      status: order.status,
      notes: order.notes,
      depositConfirmed: order.depositConfirmed,
      items,
      total,
      depositDue: depositAmount(total, depositPct),
      createdAt: order.createdAt,
    };
  }

  private shapeLot(
    lot: Prisma.PreorderLotGetPayload<{ include: typeof lotInclude }>,
    reservedKg: number
  ) {
    return {
      id: lot.id,
      title: lot.title,
      description: lot.description,
      origin: lot.origin,
      pickupPoint: lot.pickupPoint,
      cutoffAt: lot.cutoffAt,
      deliveryAt: lot.deliveryAt,
      minKg: toNumber(lot.minKg, 3),
      maxKg: lot.maxKg === null ? null : toNumber(lot.maxKg, 3),
      reservedKg: toNumber(reservedKg, 3),
      depositPct: lot.depositPct,
      requiresColdChain: lot.requiresColdChain,
      maxTempC: lot.maxTempC === null ? null : toNumber(lot.maxTempC, 1),
      status: lot.status,
      cancelReason: lot.cancelReason,
      departedAt: lot.departedAt,
      arrivedAt: lot.arrivedAt,
      organizer: lot.organizer,
      products: lot.products.map((p) => ({
        id: p.id,
        name: p.name,
        presentation: p.presentation,
        pricePerKg: toNumber(p.pricePerKg),
        currencyCode: p.currencyCode,
        minOrderKg: toNumber(p.minOrderKg, 3),
      })),
    };
  }

  /** Kilos reservados (sin pedidos cancelados) por lote. */
  private async reservedKgByLot(lotIds: string[]) {
    const out = new Map<string, number>();
    if (!lotIds.length) return out;
    const items = await this.prisma.preorderOrderItem.findMany({
      where: { order: { lotId: { in: lotIds }, status: { not: 'CANCELLED' } } },
      select: { requestedKg: true, order: { select: { lotId: true } } },
    });
    for (const i of items) {
      const lotId = i.order.lotId;
      out.set(lotId, (out.get(lotId) ?? 0) + Number(i.requestedKg));
    }
    return out;
  }

  // ── Lotes ────────────────────────────────────────────────────────────────────

  async createLot(organizerId: string, dto: CreateLotDto) {
    assertBusinessText(dto.title, dto.description);
    const now = Date.now();
    const cutoffAt = new Date(dto.cutoffAt);
    const deliveryAt = new Date(dto.deliveryAt);
    if (cutoffAt.getTime() <= now) {
      throw new BadRequestException('La fecha de corte debe ser futura');
    }
    if (cutoffAt.getTime() - now > MAX_CUTOFF_DAYS * DAY_MS) {
      throw new BadRequestException(
        `La fecha de corte no puede pasar de ${MAX_CUTOFF_DAYS} días`
      );
    }
    if (deliveryAt.getTime() <= cutoffAt.getTime()) {
      throw new BadRequestException(
        'La entrega debe ser después de la fecha de corte'
      );
    }
    if (dto.maxKg !== undefined && dto.maxKg < dto.minKg) {
      throw new BadRequestException('El máximo no puede ser menor al mínimo');
    }
    if (dto.requiresColdChain && dto.maxTempC === undefined) {
      throw new BadRequestException(
        'Con cadena de frío indica la temperatura máxima permitida'
      );
    }
    const names = dto.products.map((p) => p.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) {
      throw new BadRequestException('Hay productos repetidos en el lote');
    }

    const open = await this.prisma.preorderLot.count({
      where: { organizerId, status: 'OPEN' },
    });
    if (open >= MAX_OPEN_LOTS_PER_ORGANIZER) {
      throw new BadRequestException(
        `Máximo ${MAX_OPEN_LOTS_PER_ORGANIZER} lotes abiertos a la vez`
      );
    }

    const lot = await this.prisma.preorderLot.create({
      data: {
        organizerId,
        title: dto.title.trim(),
        description: dto.description?.trim(),
        origin: dto.origin.trim(),
        pickupPoint: dto.pickupPoint?.trim(),
        cutoffAt,
        deliveryAt,
        minKg: dto.minKg,
        maxKg: dto.maxKg,
        depositPct: dto.depositPct ?? 0,
        requiresColdChain: dto.requiresColdChain ?? false,
        maxTempC: dto.requiresColdChain ? dto.maxTempC : null,
        products: {
          create: dto.products.map((p) => ({
            name: p.name.trim(),
            presentation: p.presentation,
            pricePerKg: p.pricePerKg,
            currencyCode: (p.currencyCode ?? 'USD').toUpperCase(),
            minOrderKg: p.minOrderKg ?? 1,
          })),
        },
      },
      include: lotInclude,
    });
    return this.shapeLot(lot, 0);
  }

  async listOpen(userId: string) {
    const lots = await this.prisma.preorderLot.findMany({
      where: { status: 'OPEN', cutoffAt: { gt: new Date() } },
      include: lotInclude,
      orderBy: { cutoffAt: 'asc' },
      take: 50,
    });
    const reserved = await this.reservedKgByLot(lots.map((l) => l.id));
    const mine = await this.prisma.preorderOrder.findMany({
      where: { buyerId: userId, lotId: { in: lots.map((l) => l.id) } },
      select: { lotId: true, status: true },
    });
    const mineByLot = new Map(mine.map((o) => [o.lotId, o.status]));
    return {
      data: lots.map((l) => ({
        ...this.shapeLot(l, reserved.get(l.id) ?? 0),
        myOrderStatus: mineByLot.get(l.id) ?? null,
      })),
    };
  }

  async listMine(organizerId: string) {
    const lots = await this.prisma.preorderLot.findMany({
      where: { organizerId },
      include: lotInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const reserved = await this.reservedKgByLot(lots.map((l) => l.id));
    return {
      data: lots.map((l) => this.shapeLot(l, reserved.get(l.id) ?? 0)),
    };
  }

  async listMyOrders(buyerId: string) {
    const orders = await this.prisma.preorderOrder.findMany({
      where: { buyerId },
      include: {
        ...orderInclude,
        lot: { include: lotInclude },
        claims: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return {
      data: orders.map((o) => ({
        ...this.shapeOrder(o, o.lot.depositPct),
        lot: this.shapeLot(o.lot, 0),
        claims: o.claims,
      })),
    };
  }

  /**
   * Detalle del lote. El organizador ve todos los pedidos y reclamos; un
   * comprador ve el lote, su propio pedido y la trazabilidad de temperatura.
   */
  async getLot(lotId: string, userId: string) {
    const lot = await this.prisma.preorderLot.findUnique({
      where: { id: lotId },
      include: lotInclude,
    });
    if (!lot) throw new NotFoundException('Lote no encontrado');
    const isOrganizer = lot.organizerId === userId;
    const myOrder = await this.prisma.preorderOrder.findUnique({
      where: { lotId_buyerId: { lotId, buyerId: userId } },
      include: orderInclude,
    });
    if (!isOrganizer && !myOrder && lot.status !== 'OPEN') {
      throw new NotFoundException('Lote no encontrado');
    }
    const reserved = await this.reservedKgByLot([lotId]);
    const readings =
      isOrganizer || myOrder
        ? await this.prisma.coldChainReading.findMany({
            where: { lotId },
            orderBy: { recordedAt: 'asc' },
          })
        : [];
    const base = {
      ...this.shapeLot(lot, reserved.get(lotId) ?? 0),
      readings: readings.map((r) => ({
        id: r.id,
        stage: r.stage,
        tempC: toNumber(r.tempC, 1),
        outOfRange: r.outOfRange,
        note: r.note,
        photoUrl: r.photoUrl,
        recordedAt: r.recordedAt,
      })),
      myOrder: myOrder ? this.shapeOrder(myOrder, lot.depositPct) : null,
    };
    if (!isOrganizer) return base;

    const orders = await this.prisma.preorderOrder.findMany({
      where: { lotId },
      include: {
        ...orderInclude,
        buyer: {
          select: { id: true, firstName: true, lastName: true, phone: true },
        },
        claims: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return {
      ...base,
      orders: orders.map((o) => ({
        ...this.shapeOrder(o, lot.depositPct),
        // Reserva sin cuenta: se muestra con el nombre y teléfono que dejó.
        buyer: o.buyer ?? {
          id: null,
          firstName: o.guestName ?? 'Invitado',
          lastName: '',
          phone: o.guestPhone,
        },
        isGuest: !o.buyer,
        claims: o.claims,
      })),
    };
  }

  // ── Reserva del comprador ────────────────────────────────────────────────────

  async reserve(buyerId: string, lotId: string, dto: ReserveDto) {
    const lot = await this.prisma.preorderLot.findUnique({
      where: { id: lotId },
      include: { products: true },
    });
    if (!lot) throw new NotFoundException('Lote no encontrado');
    if (lot.organizerId === buyerId) {
      throw new ForbiddenException('No puedes reservar en tu propio lote');
    }
    if (lot.status !== 'OPEN' || lot.cutoffAt.getTime() <= Date.now()) {
      throw new BadRequestException('Este lote ya no recibe reservas');
    }

    const { byId, requested } = checkReservationItems(lot.products, dto.items);

    if (lot.maxKg !== null) {
      const reservedAll = (await this.reservedKgByLot([lotId])).get(lotId) ?? 0;
      const mine = await this.prisma.preorderOrder.findUnique({
        where: { lotId_buyerId: { lotId, buyerId } },
        include: { items: true },
      });
      const myCurrent =
        mine && mine.status !== 'CANCELLED'
          ? mine.items.reduce((n, i) => n + Number(i.requestedKg), 0)
          : 0;
      if (reservedAll - myCurrent + requested > Number(lot.maxKg)) {
        throw new BadRequestException(
          'Ya no queda cupo suficiente en este lote'
        );
      }
    }

    const order = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.preorderOrder.upsert({
        where: { lotId_buyerId: { lotId, buyerId } },
        create: { lotId, buyerId, notes: dto.notes?.trim() },
        update: { status: 'RESERVED', notes: dto.notes?.trim() },
      });
      await tx.preorderOrderItem.deleteMany({ where: { orderId: saved.id } });
      await tx.preorderOrderItem.createMany({
        data: dto.items.map((i) => ({
          orderId: saved.id,
          productId: i.productId,
          requestedKg: i.kg,
          // Precio congelado al reservar.
          unitPrice: byId.get(i.productId)!.pricePerKg,
        })),
      });
      return tx.preorderOrder.findUniqueOrThrow({
        where: { id: saved.id },
        include: orderInclude,
      });
    });
    return this.shapeOrder(order, lot.depositPct);
  }

  async cancelOrder(buyerId: string, orderId: string) {
    const order = await this.prisma.preorderOrder.findUnique({
      where: { id: orderId },
      include: { lot: true },
    });
    if (!order || order.buyerId !== buyerId) {
      throw new NotFoundException('Pedido no encontrado');
    }
    if (order.lot.status !== 'OPEN') {
      throw new BadRequestException(
        'El lote ya se confirmó: habla con el organizador para cancelar'
      );
    }
    if (order.status === 'CANCELLED') return { cancelled: true };
    await this.prisma.preorderOrder.update({
      where: { id: orderId },
      data: { status: 'CANCELLED' },
    });
    return { cancelled: true };
  }

  // ── Reservas sin cuenta (enlace público) ─────────────────────────────────────

  private organizerName(lot: {
    organizer: { firstName: string; lastName: string };
  }) {
    return `${lot.organizer.firstName} ${lot.organizer.lastName}`.trim();
  }

  /** Lo que ve cualquiera con el enlace del lote: solo lotes abiertos, sin datos de contacto. */
  async getPublicLot(lotId: string) {
    const lot = await this.prisma.preorderLot.findUnique({
      where: { id: lotId },
      include: lotInclude,
    });
    if (!lot || lot.status !== 'OPEN') {
      throw new NotFoundException('Este lote ya no está disponible');
    }
    const reserved = (await this.reservedKgByLot([lotId])).get(lotId) ?? 0;
    const shaped = this.shapeLot(lot, reserved);
    return {
      id: shaped.id,
      title: shaped.title,
      description: shaped.description,
      origin: shaped.origin,
      pickupPoint: shaped.pickupPoint,
      cutoffAt: shaped.cutoffAt,
      deliveryAt: shaped.deliveryAt,
      minKg: shaped.minKg,
      maxKg: shaped.maxKg,
      reservedKg: shaped.reservedKg,
      depositPct: shaped.depositPct,
      requiresColdChain: shaped.requiresColdChain,
      maxTempC: shaped.maxTempC,
      status: shaped.status,
      products: shaped.products,
      organizerName: this.organizerName(lot),
      open: lot.cutoffAt.getTime() > Date.now(),
    };
  }

  /**
   * Reserva sin cuenta: nombre y teléfono. Devuelve un enlace secreto para ver
   * o cancelar la reserva. Un mismo teléfono no puede reservar dos veces en el
   * lote ni pisar la reserva de otra persona: sin su enlace solo se puede
   * reservar de nuevo si la anterior se canceló.
   */
  async reserveAsGuest(lotId: string, dto: GuestReserveDto) {
    const phone = normalizePhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        'Escribe un número de teléfono válido, con código de área'
      );
    }
    const lot = await this.prisma.preorderLot.findUnique({
      where: { id: lotId },
      include: { products: true, organizer: { select: { id: true } } },
    });
    if (!lot || lot.status !== 'OPEN' || lot.cutoffAt.getTime() <= Date.now()) {
      throw new BadRequestException('Este lote ya no recibe reservas');
    }
    const { byId, requested } = checkReservationItems(lot.products, dto.items);

    const existing = await this.prisma.preorderOrder.findUnique({
      where: { lotId_guestPhone: { lotId, guestPhone: phone } },
    });
    if (existing && existing.status !== 'CANCELLED') {
      throw new ConflictException(
        'Ya hay una reserva con este número. Usa el enlace que te dimos para verla o cancelarla.'
      );
    }
    if (!existing) {
      const guests = await this.prisma.preorderOrder.count({
        where: { lotId, buyerId: null, status: { not: 'CANCELLED' } },
      });
      if (guests >= MAX_GUEST_ORDERS_PER_LOT) {
        throw new BadRequestException(
          'Este lote ya no recibe más reservas por enlace. Pídele al organizador que te reserve.'
        );
      }
    }
    if (lot.maxKg !== null) {
      const reservedAll = (await this.reservedKgByLot([lotId])).get(lotId) ?? 0;
      if (reservedAll + requested > Number(lot.maxKg)) {
        throw new BadRequestException(
          'Ya no queda cupo suficiente en este lote'
        );
      }
    }

    const token = randomBytes(18).toString('base64url');
    const order = await this.prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.preorderOrder.update({
            where: { id: existing.id },
            data: {
              status: 'RESERVED',
              guestName: dto.name,
              guestToken: token,
              notes: dto.notes?.trim(),
              depositConfirmed: false,
              depositConfirmedAt: null,
            },
          })
        : await tx.preorderOrder.create({
            data: {
              lotId,
              guestName: dto.name,
              guestPhone: phone,
              guestToken: token,
              notes: dto.notes?.trim(),
            },
          });
      await tx.preorderOrderItem.deleteMany({ where: { orderId: saved.id } });
      await tx.preorderOrderItem.createMany({
        data: dto.items.map((i) => ({
          orderId: saved.id,
          productId: i.productId,
          requestedKg: i.kg,
          unitPrice: byId.get(i.productId)!.pricePerKg,
        })),
      });
      return tx.preorderOrder.findUniqueOrThrow({
        where: { id: saved.id },
        include: orderInclude,
      });
    });

    this.notify(
      lot.organizerId,
      'Nueva reserva por enlace',
      `${dto.name} reservó en "${lot.title}" (${requested} kg). Su teléfono: ${phone}.`,
      'green'
    );
    return { token, order: this.shapeOrder(order, lot.depositPct) };
  }

  /** Seguimiento de una reserva sin cuenta con su enlace secreto. */
  async getGuestOrder(token: string) {
    const order = await this.prisma.preorderOrder.findUnique({
      where: { guestToken: token },
      include: {
        ...orderInclude,
        lot: {
          include: {
            organizer: {
              select: { firstName: true, lastName: true, phone: true },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Reserva no encontrada');
    const { lot } = order;
    const shaped = this.shapeOrder(order, lot.depositPct);
    return {
      order: {
        id: shaped.id,
        status: shaped.status,
        guestName: order.guestName,
        notes: shaped.notes,
        depositConfirmed: shaped.depositConfirmed,
        items: shaped.items,
        total: shaped.total,
        depositDue: shaped.depositDue,
      },
      lot: {
        id: lot.id,
        title: lot.title,
        status: lot.status,
        cancelReason: lot.cancelReason,
        pickupPoint: lot.pickupPoint,
        deliveryAt: lot.deliveryAt,
        cutoffAt: lot.cutoffAt,
        depositPct: lot.depositPct,
        organizerName: this.organizerName(lot),
        // Solo quien reservó lo ve: es a quien le paga el adelanto.
        organizerPhone: lot.organizer.phone,
        canCancel: lot.status === 'OPEN' && order.status !== 'CANCELLED',
      },
    };
  }

  async cancelGuestOrder(token: string) {
    const order = await this.prisma.preorderOrder.findUnique({
      where: { guestToken: token },
      include: { lot: true },
    });
    if (!order) throw new NotFoundException('Reserva no encontrada');
    if (order.status === 'CANCELLED') return { cancelled: true };
    if (order.lot.status !== 'OPEN') {
      throw new BadRequestException(
        'El lote ya se confirmó: habla con el organizador para cancelar'
      );
    }
    await this.prisma.preorderOrder.update({
      where: { id: order.id },
      data: { status: 'CANCELLED' },
    });
    this.notify(
      order.lot.organizerId,
      'Reserva cancelada',
      `${order.guestName ?? 'Un invitado'} canceló su reserva en "${order.lot.title}".`,
      'orange'
    );
    return { cancelled: true };
  }

  // ── Gestión del organizador ──────────────────────────────────────────────────

  private async ownedLot(organizerId: string, lotId: string) {
    const lot = await this.prisma.preorderLot.findUnique({
      where: { id: lotId },
    });
    if (!lot) throw new NotFoundException('Lote no encontrado');
    if (lot.organizerId !== organizerId) {
      throw new ForbiddenException('Este lote no es tuyo');
    }
    return lot;
  }

  private async activeBuyers(lotId: string) {
    const orders = await this.prisma.preorderOrder.findMany({
      where: { lotId, status: { not: 'CANCELLED' } },
      select: { id: true, buyerId: true },
    });
    return orders;
  }

  private async reservedKg(lotId: string) {
    return (await this.reservedKgByLot([lotId])).get(lotId) ?? 0;
  }

  async confirmLot(organizerId: string, lotId: string) {
    const lot = await this.ownedLot(organizerId, lotId);
    this.assertTransition(lot.status, 'CONFIRMED');
    const reserved = await this.reservedKg(lotId);
    if (decideCutoff(reserved, Number(lot.minKg)) === 'CANCEL') {
      throw new BadRequestException(
        `Faltan kilos: hay ${reserved} de ${Number(lot.minKg)} mínimos`
      );
    }
    await this.applyConfirm(lot.id, lot.title);
    return this.getLot(lotId, organizerId);
  }

  private async applyConfirm(lotId: string, title: string) {
    await this.prisma.$transaction([
      this.prisma.preorderLot.update({
        where: { id: lotId },
        data: { status: 'CONFIRMED' },
      }),
      this.prisma.preorderOrder.updateMany({
        where: { lotId, status: 'RESERVED' },
        data: { status: 'CONFIRMED' },
      }),
    ]);
    for (const o of await this.activeBuyers(lotId)) {
      this.notify(
        o.buyerId,
        'Lote confirmado',
        `Se juntó el mínimo de "${title}". Tu pedido está confirmado.`,
        'green'
      );
    }
  }

  async cancelLot(organizerId: string, lotId: string, reason: string) {
    const lot = await this.ownedLot(organizerId, lotId);
    this.assertTransition(lot.status, 'CANCELLED');
    await this.applyCancel(lot.id, lot.title, reason.trim());
    return this.getLot(lotId, organizerId);
  }

  private async applyCancel(lotId: string, title: string, reason: string) {
    const buyers = await this.activeBuyers(lotId);
    await this.prisma.$transaction([
      this.prisma.preorderLot.update({
        where: { id: lotId },
        data: { status: 'CANCELLED', cancelReason: reason },
      }),
      this.prisma.preorderOrder.updateMany({
        where: { lotId, status: { not: 'CANCELLED' } },
        data: { status: 'CANCELLED' },
      }),
    ]);
    for (const o of buyers) {
      this.notify(
        o.buyerId,
        'Lote cancelado',
        `"${title}" se canceló: ${reason}. No se te cobra nada por la plataforma.`,
        'red'
      );
    }
  }

  async depart(organizerId: string, lotId: string) {
    const lot = await this.ownedLot(organizerId, lotId);
    this.assertTransition(lot.status, 'IN_TRANSIT');
    await this.prisma.preorderLot.update({
      where: { id: lotId },
      data: { status: 'IN_TRANSIT', departedAt: new Date() },
    });
    for (const o of await this.activeBuyers(lotId)) {
      this.notify(
        o.buyerId,
        'Tu lote va en camino',
        `"${lot.title}" salió de ${lot.origin}.`
      );
    }
    return this.getLot(lotId, organizerId);
  }

  async arrive(organizerId: string, lotId: string) {
    const lot = await this.ownedLot(organizerId, lotId);
    this.assertTransition(lot.status, 'ARRIVED');
    if (lot.requiresColdChain) {
      const arrival = await this.prisma.coldChainReading.count({
        where: { lotId, stage: 'ARRIVAL' },
      });
      if (arrival === 0) {
        throw new BadRequestException(
          'Registra la temperatura de llegada antes de marcar el lote como llegado'
        );
      }
    }
    await this.prisma.preorderLot.update({
      where: { id: lotId },
      data: { status: 'ARRIVED', arrivedAt: new Date() },
    });
    for (const o of await this.activeBuyers(lotId)) {
      this.notify(
        o.buyerId,
        'Llegó tu lote',
        `"${lot.title}" ya llegó${lot.pickupPoint ? `: retíralo en ${lot.pickupPoint}` : ''}.`,
        'green'
      );
    }
    return this.getLot(lotId, organizerId);
  }

  async deliver(organizerId: string, lotId: string) {
    const lot = await this.ownedLot(organizerId, lotId);
    this.assertTransition(lot.status, 'DELIVERED');
    const orders = await this.prisma.preorderOrder.findMany({
      where: { lotId, status: { not: 'CANCELLED' } },
      include: { items: true },
    });
    await this.prisma.$transaction([
      this.prisma.preorderLot.update({
        where: { id: lotId },
        data: { status: 'DELIVERED' },
      }),
      // Lo no ajustado se entrega tal como se reservó.
      ...orders.flatMap((o) =>
        o.items
          .filter((i) => i.finalKg === null)
          .map((i) =>
            this.prisma.preorderOrderItem.update({
              where: { id: i.id },
              data: { finalKg: i.requestedKg },
            })
          )
      ),
      this.prisma.preorderOrder.updateMany({
        where: { lotId, status: { not: 'CANCELLED' } },
        data: { status: 'DELIVERED' },
      }),
    ]);
    return this.getLot(lotId, organizerId);
  }

  async reschedule(organizerId: string, lotId: string, deliveryAt: Date) {
    const lot = await this.ownedLot(organizerId, lotId);
    if (lot.status !== 'CONFIRMED' && lot.status !== 'IN_TRANSIT') {
      throw new BadRequestException(
        'Solo se reprograma un lote confirmado o en camino'
      );
    }
    if (deliveryAt.getTime() <= Date.now()) {
      throw new BadRequestException('La nueva fecha debe ser futura');
    }
    await this.prisma.$transaction([
      this.prisma.preorderLot.update({
        where: { id: lotId },
        data: { deliveryAt },
      }),
      this.prisma.preorderOrder.updateMany({
        where: { lotId, status: { in: ['CONFIRMED', 'ADJUSTED'] } },
        data: { status: 'RESCHEDULED' },
      }),
    ]);
    for (const o of await this.activeBuyers(lotId)) {
      this.notify(
        o.buyerId,
        'Entrega reprogramada',
        `"${lot.title}" cambió su fecha de entrega.`,
        'orange'
      );
    }
    return this.getLot(lotId, organizerId);
  }

  async adjustOrder(organizerId: string, orderId: string, dto: AdjustOrderDto) {
    const order = await this.prisma.preorderOrder.findUnique({
      where: { id: orderId },
      include: { items: true, lot: true },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.lot.organizerId !== organizerId) {
      throw new ForbiddenException('Este pedido no es de tu lote');
    }
    if (!['CONFIRMED', 'IN_TRANSIT', 'ARRIVED'].includes(order.lot.status)) {
      throw new BadRequestException(
        'Solo se ajusta un pedido de un lote confirmado, en camino o llegado'
      );
    }
    if (order.status === 'CANCELLED') {
      throw new BadRequestException('El pedido está cancelado');
    }
    const byProduct = new Map(order.items.map((i) => [i.productId, i]));
    for (const i of dto.items) {
      if (!byProduct.has(i.productId)) {
        throw new BadRequestException(
          'Hay un producto que no es de este pedido'
        );
      }
    }
    await this.prisma.$transaction([
      ...dto.items.map((i) =>
        this.prisma.preorderOrderItem.update({
          where: { id: byProduct.get(i.productId)!.id },
          data: { finalKg: i.kg },
        })
      ),
      this.prisma.preorderOrder.update({
        where: { id: orderId },
        data: { status: 'ADJUSTED' },
      }),
    ]);
    this.notify(
      order.buyerId,
      'Tu pedido fue ajustado',
      `Cambiaron los kilos de tu pedido en "${order.lot.title}". Revísalo.`,
      'orange'
    );
    const fresh = await this.prisma.preorderOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: orderInclude,
    });
    return this.shapeOrder(fresh, order.lot.depositPct);
  }

  async setDeposit(organizerId: string, orderId: string, confirmed: boolean) {
    const order = await this.prisma.preorderOrder.findUnique({
      where: { id: orderId },
      include: { lot: true },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.lot.organizerId !== organizerId) {
      throw new ForbiddenException('Este pedido no es de tu lote');
    }
    if (order.status === 'CANCELLED') {
      throw new BadRequestException('El pedido está cancelado');
    }
    await this.prisma.preorderOrder.update({
      where: { id: orderId },
      data: {
        depositConfirmed: confirmed,
        depositConfirmedAt: confirmed ? new Date() : null,
      },
    });
    return { depositConfirmed: confirmed };
  }

  // ── Cadena de frío ───────────────────────────────────────────────────────────

  async addReading(organizerId: string, lotId: string, dto: ReadingDto) {
    const lot = await this.ownedLot(organizerId, lotId);
    if (!lot.requiresColdChain) {
      throw new BadRequestException('Este lote no lleva cadena de frío');
    }
    if (lot.status === 'OPEN' || lot.status === 'CANCELLED') {
      throw new BadRequestException(
        'Las lecturas se registran con el lote confirmado o en movimiento'
      );
    }
    const outOfRange = tempOutOfRange(
      dto.tempC,
      lot.maxTempC === null ? null : Number(lot.maxTempC)
    );
    const reading = await this.prisma.coldChainReading.create({
      data: {
        lotId,
        stage: dto.stage,
        tempC: dto.tempC,
        outOfRange,
        note: dto.note?.trim(),
        photoUrl: dto.photoUrl,
        recordedById: organizerId,
      },
    });
    if (outOfRange) {
      for (const o of await this.activeBuyers(lotId)) {
        this.notify(
          o.buyerId,
          'Temperatura fuera de rango',
          `En "${lot.title}" se registró ${dto.tempC} °C (máx. ${Number(lot.maxTempC)} °C). Revisa tu pedido al recibirlo.`,
          'red'
        );
      }
    }
    return { ...reading, tempC: toNumber(reading.tempC, 1) };
  }

  // ── Reclamos ─────────────────────────────────────────────────────────────────

  async createClaim(buyerId: string, orderId: string, dto: CreateClaimDto) {
    const order = await this.prisma.preorderOrder.findUnique({
      where: { id: orderId },
      include: { lot: true },
    });
    if (!order || order.buyerId !== buyerId) {
      throw new NotFoundException('Pedido no encontrado');
    }
    if (order.lot.status !== 'ARRIVED' && order.lot.status !== 'DELIVERED') {
      throw new BadRequestException('Puedes reclamar cuando el lote ya llegó');
    }
    if (order.status === 'CANCELLED') {
      throw new BadRequestException('El pedido está cancelado');
    }
    const open = await this.prisma.preorderClaim.count({
      where: { orderId, status: 'OPEN' },
    });
    if (open >= 3) {
      throw new BadRequestException(
        'Ya tienes reclamos abiertos en este pedido'
      );
    }
    const claim = await this.prisma.preorderClaim.create({
      data: {
        orderId,
        buyerId,
        reason: dto.reason,
        description: dto.description.trim(),
        photoUrl: dto.photoUrl,
      },
    });
    this.notify(
      order.lot.organizerId,
      'Nuevo reclamo en tu lote',
      `Un comprador reclamó en "${order.lot.title}".`,
      'red'
    );
    return claim;
  }

  async resolveClaim(
    organizerId: string,
    claimId: string,
    dto: ResolveClaimDto
  ) {
    const claim = await this.prisma.preorderClaim.findUnique({
      where: { id: claimId },
      include: { order: { include: { lot: true } } },
    });
    if (!claim) throw new NotFoundException('Reclamo no encontrado');
    if (claim.order.lot.organizerId !== organizerId) {
      throw new ForbiddenException('Este reclamo no es de tu lote');
    }
    if (claim.status !== 'OPEN') {
      throw new BadRequestException('El reclamo ya fue resuelto');
    }
    const updated = await this.prisma.preorderClaim.update({
      where: { id: claimId },
      data: {
        status: dto.accepted ? 'RESOLVED' : 'REJECTED',
        resolution: dto.resolution.trim(),
        resolvedAt: new Date(),
      },
    });
    this.notify(
      claim.buyerId,
      dto.accepted ? 'Reclamo resuelto' : 'Reclamo respondido',
      dto.resolution.trim(),
      dto.accepted ? 'green' : 'orange'
    );
    return updated;
  }

  // ── Fecha de corte ───────────────────────────────────────────────────────────

  /**
   * Cierra los lotes abiertos cuya fecha de corte pasó: con el mínimo se
   * confirman, sin él se cancelan (nadie pagó nada por la plataforma).
   */
  async closeDueLots(now = new Date()) {
    const due = await this.prisma.preorderLot.findMany({
      where: { status: 'OPEN', cutoffAt: { lte: now } },
      take: 100,
    });
    let confirmed = 0;
    let cancelled = 0;
    for (const lot of due) {
      const reserved = await this.reservedKg(lot.id);
      if (decideCutoff(reserved, Number(lot.minKg)) === 'CONFIRM') {
        await this.applyConfirm(lot.id, lot.title);
        confirmed++;
      } else {
        await this.applyCancel(
          lot.id,
          lot.title,
          `no se juntó el mínimo (${reserved} de ${Number(lot.minKg)} kg)`
        );
        cancelled++;
      }
    }
    return { confirmed, cancelled };
  }

  private assertTransition(from: PreorderLotStatus, to: PreorderLotStatus) {
    if (!canTransition(from, to)) {
      throw new BadRequestException(
        `El lote está ${from} y no puede pasar a ${to}`
      );
    }
  }
}
