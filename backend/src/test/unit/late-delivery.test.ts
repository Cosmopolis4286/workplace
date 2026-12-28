import { DeliveryStatus } from '@prisma/client';
import {
  lateKind,
  type LateCandidate,
} from '../../domains/operations/delivery/late-delivery.util';
import { LateDeliveryScheduler } from '../../domains/operations/delivery/late-delivery.scheduler';

const now = new Date('2026-12-28T15:00:00Z');
const minAgo = (m: number) => new Date(now.getTime() - m * 60_000);

const cand = (over: Partial<LateCandidate> = {}): LateCandidate => ({
  status: DeliveryStatus.PENDING,
  createdAt: minAgo(20),
  estimatedTime: null,
  driverId: null,
  unassignedAlertSentAt: null,
  lateAlertSentAt: null,
  ...over,
});

describe('lateKind', () => {
  it('pendiente sin repartidor: avisa a los 15 min, no antes', () => {
    expect(lateKind(cand({ createdAt: minAgo(14) }), now)).toBeNull();
    expect(lateKind(cand({ createdAt: minAgo(15) }), now)).toBe('UNASSIGNED');
  });

  it('no repite el aviso de sin repartidor', () => {
    expect(
      lateKind(cand({ unassignedAlertSentAt: minAgo(1) }), now)
    ).toBeNull();
  });

  it('en curso: avisa pasado el tiempo previsto + 15 min de margen', () => {
    const base = {
      status: DeliveryStatus.IN_TRANSIT,
      driverId: 'd1',
      estimatedTime: 30,
    };
    expect(lateKind(cand({ ...base, createdAt: minAgo(45) }), now)).toBeNull();
    expect(lateKind(cand({ ...base, createdAt: minAgo(46) }), now)).toBe(
      'LATE'
    );
  });

  it('sin tiempo previsto usa 45 + 15 min', () => {
    const base = { status: DeliveryStatus.ASSIGNED, driverId: 'd1' };
    expect(lateKind(cand({ ...base, createdAt: minAgo(60) }), now)).toBeNull();
    expect(lateKind(cand({ ...base, createdAt: minAgo(61) }), now)).toBe(
      'LATE'
    );
  });

  it('no repite el aviso de demora', () => {
    expect(
      lateKind(
        cand({
          status: DeliveryStatus.IN_TRANSIT,
          driverId: 'd1',
          createdAt: minAgo(120),
          lateAlertSentAt: minAgo(5),
        }),
        now
      )
    ).toBeNull();
  });

  it('una entrega abandonada hace más de 12 h no genera avisos', () => {
    expect(lateKind(cand({ createdAt: minAgo(13 * 60) }), now)).toBeNull();
  });

  it('entregada o cancelada nunca avisa', () => {
    for (const status of [
      DeliveryStatus.DELIVERED,
      DeliveryStatus.CANCELLED,
      DeliveryStatus.FAILED,
    ]) {
      expect(
        lateKind(cand({ status, driverId: 'd1', createdAt: minAgo(200) }), now)
      ).toBeNull();
    }
  });
});

describe('LateDeliveryScheduler', () => {
  const row = (over: any = {}) => ({
    id: 'del-1',
    orderNumber: 'E-1',
    status: DeliveryStatus.PENDING,
    createdAt: minAgo(20),
    estimatedTime: null,
    driverId: null,
    commerceId: 'c1',
    customerUserId: 'u-cli',
    unassignedAlertSentAt: null,
    lateAlertSentAt: null,
    commerce: { name: 'Bodega Uno' },
    driver: null,
    ...over,
  });

  function setup(rows: any[], claimCount = 1) {
    const prisma: any = {
      delivery: {
        findMany: jest.fn().mockResolvedValue(rows),
        updateMany: jest.fn().mockResolvedValue({ count: claimCount }),
      },
    };
    const notifications: any = {
      notifyDeliveryUnassigned: jest.fn().mockResolvedValue(undefined),
      notifyDeliveryDelayed: jest.fn().mockResolvedValue(undefined),
      notifyCustomerDeliveryDelayed: jest.fn().mockResolvedValue(undefined),
    };
    return {
      prisma,
      notifications,
      scheduler: new LateDeliveryScheduler(prisma, notifications),
    };
  }

  it('sin repartidor: avisa solo al comercio y marca la entrega', async () => {
    const { scheduler, prisma, notifications } = setup([row()]);
    expect(await scheduler.check(now)).toBe(1);
    expect(prisma.delivery.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'del-1',
        status: 'PENDING',
        driverId: null,
        unassignedAlertSentAt: null,
      },
      data: { unassignedAlertSentAt: now },
    });
    expect(notifications.notifyDeliveryUnassigned).toHaveBeenCalledWith('c1', {
      orderNumber: 'E-1',
      minutes: 20,
    });
    expect(notifications.notifyCustomerDeliveryDelayed).not.toHaveBeenCalled();
  });

  it('demorada: avisa al comercio y al cliente con cuenta', async () => {
    const { scheduler, notifications } = setup([
      row({
        status: DeliveryStatus.IN_TRANSIT,
        driverId: 'd1',
        createdAt: minAgo(90),
        driver: { name: 'Luis' },
      }),
    ]);
    expect(await scheduler.check(now)).toBe(1);
    expect(notifications.notifyDeliveryDelayed).toHaveBeenCalledWith('c1', {
      orderNumber: 'E-1',
      driverName: 'Luis',
    });
    expect(notifications.notifyCustomerDeliveryDelayed).toHaveBeenCalledWith(
      'u-cli',
      { deliveryId: 'del-1', orderNumber: 'E-1', commerceName: 'Bodega Uno' }
    );
  });

  it('cliente sin cuenta: solo al comercio', async () => {
    const { scheduler, notifications } = setup([
      row({
        status: DeliveryStatus.IN_TRANSIT,
        driverId: 'd1',
        createdAt: minAgo(90),
        customerUserId: null,
      }),
    ]);
    await scheduler.check(now);
    expect(notifications.notifyDeliveryDelayed).toHaveBeenCalled();
    expect(notifications.notifyCustomerDeliveryDelayed).not.toHaveBeenCalled();
  });

  it('si otra pasada ya la marcó (count 0), no avisa dos veces', async () => {
    const { scheduler, notifications } = setup([row()], 0);
    expect(await scheduler.check(now)).toBe(0);
    expect(notifications.notifyDeliveryUnassigned).not.toHaveBeenCalled();
  });

  it('una entrega reciente o ya avisada no se toca', async () => {
    const { scheduler, prisma } = setup([
      row({ createdAt: minAgo(16), unassignedAlertSentAt: minAgo(1) }),
    ]);
    expect(await scheduler.check(now)).toBe(0);
    expect(prisma.delivery.updateMany).not.toHaveBeenCalled();
  });
});
