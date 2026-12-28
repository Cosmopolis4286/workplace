import { BadRequestException } from '@nestjs/common';
import { TelegramServiceFlow } from '../../domains/commerce-core/search/telegram-service.flow';

const USER = {
  id: 'u1',
  firstName: 'Ana',
  lastName: 'Pérez',
  phone: '04141234567',
  email: 'ana@example.com',
  emailVerified: true,
  phoneVerifiedAt: new Date(),
  kycStatus: 'APPROVED',
};
const SERVICE = {
  id: 'svc-1',
  name: 'Plomería',
  status: 'ACTIVE',
  userId: 'prov-1',
  modalities: ['IN_PERSON', 'REMOTE'],
  user: { firstName: 'Luis', lastName: 'Gómez', isActive: true },
};

function setup(over: { user?: any; service?: any; policy?: any } = {}) {
  const store = new Map<string, string>();
  const redis: any = {
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    setex: jest.fn(async (k: string, _s: number, v: string) => {
      store.set(k, v);
    }),
    del: jest.fn(async (k: string) => {
      store.delete(k);
    }),
    setNx: jest.fn(async (k: string) => {
      if (store.has(k)) return false;
      store.set(k, '1');
      return true;
    }),
  };
  const prisma: any = {
    user: {
      findFirst: jest
        .fn()
        .mockResolvedValue(over.user === undefined ? USER : over.user),
    },
    service: {
      findUnique: jest
        .fn()
        .mockResolvedValue(over.service === undefined ? SERVICE : over.service),
    },
  };
  const services: any = {
    createServiceRequest: jest.fn().mockResolvedValue({ id: 'req-1' }),
  };
  const kyc: any = {
    evaluateForUser: jest
      .fn()
      .mockResolvedValue(over.policy ?? { allowed: true }),
  };
  const flow = new TelegramServiceFlow(prisma, redis, services, kyc);
  return { flow, prisma, redis, services, kyc, store };
}

const text = (r: any) => (typeof r === 'string' ? r : r.text);

describe('TelegramServiceFlow — arranque', () => {
  it('sin cuenta vinculada pide vincularla', async () => {
    const { flow } = setup({ user: null });
    expect(text(await flow.handleCallback('c', 's:p:svc-1'))).toContain(
      'vincula tu cuenta'
    );
  });

  it('exige correo verificado y teléfono', async () => {
    let t = setup({ user: { ...USER, emailVerified: false } });
    expect(text(await t.flow.handleCallback('c', 's:p:svc-1'))).toContain(
      'Verifica tu correo'
    );
    t = setup({ user: { ...USER, phone: ' ' } });
    expect(text(await t.flow.handleCallback('c', 's:p:svc-1'))).toContain(
      'teléfono'
    );
  });

  it('respeta la política de verificación de service.request', async () => {
    const { flow, kyc } = setup({
      policy: { allowed: false, reason: 'Verifica tu identidad' },
    });
    expect(text(await flow.handleCallback('c', 's:p:svc-1'))).toContain(
      'Verifica tu identidad'
    );
    expect(kyc.evaluateForUser.mock.calls[0][0]).toBe('service.request');
  });

  it('servicio inactivo, inexistente o propio no se puede solicitar', async () => {
    expect(
      text(
        await setup({
          service: { ...SERVICE, status: 'PAUSED' },
        }).flow.handleCallback('c', 's:p:svc-1')
      )
    ).toContain('ya no está disponible');
    expect(
      text(await setup({ service: null }).flow.handleCallback('c', 's:p:svc-1'))
    ).toContain('ya no está disponible');
    expect(
      text(
        await setup({
          service: { ...SERVICE, userId: 'u1' },
        }).flow.handleCallback('c', 's:p:svc-1')
      )
    ).toContain('tuyo');
  });

  it('un id raro en el botón no consulta nada', async () => {
    const { flow, prisma } = setup();
    expect(text(await flow.handleCallback('c', 's:p:../x'))).toContain(
      'Ese paso ya pasó'
    );
    expect(prisma.service.findUnique).not.toHaveBeenCalled();
  });

  it('los botones de otro flujo (o sin borrador) no se atienden', async () => {
    const { flow } = setup();
    expect(await flow.handleCallback('c', 'o:ok')).toBeNull();
    expect(text(await flow.handleCallback('c', 's:ok'))).toContain(
      'Ese paso ya pasó'
    );
    expect(await flow.handle('c', 'hola')).toBeNull();
  });
});

describe('TelegramServiceFlow — recorrido completo', () => {
  it('servicio mixto: fecha → detalles → confirmar crea la solicitud', async () => {
    const { flow, services } = setup();
    expect(text(await flow.handleCallback('c', 's:p:svc-1'))).toContain(
      '¿Para qué día'
    );
    expect(text(await flow.handleCallback('c', 's:d:1'))).toContain(
      'qué necesitas'
    );
    const confirm: any = await flow.handle('c', 'Se me rompió la tubería');
    expect(confirm.text).toContain('Se me rompió la tubería');
    expect(confirm.buttons[0][0].data).toBe('s:ok');
    const done = await flow.handleCallback('c', 's:ok');
    expect(text(done)).toContain('Solicitud enviada');
    const [dto, userId] = services.createServiceRequest.mock.calls[0];
    expect(userId).toBe('u1');
    expect(dto).toMatchObject({
      serviceId: 'svc-1',
      clientName: 'Ana Pérez',
      clientPhone: '04141234567',
      clientEmail: 'ana@example.com',
      description: 'Se me rompió la tubería',
      modality: 'ANY',
    });
    expect(dto.preferredDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('servicio presencial pide dirección y la valida', async () => {
    const { flow, services } = setup({
      service: { ...SERVICE, modalities: ['IN_PERSON'] },
    });
    await flow.handleCallback('c', 's:p:svc-1');
    expect(text(await flow.handleCallback('c', 's:d:0'))).toContain(
      'presencial'
    );
    expect(text(await flow.handle('c', 'ab'))).toContain('entre 5 y 200');
    await flow.handle('c', 'Casacoima, calle 3');
    await flow.handleCallback('c', 's:nd');
    await flow.handleCallback('c', 's:ok');
    expect(services.createServiceRequest.mock.calls[0][0]).toMatchObject({
      modality: 'IN_PERSON',
      address: 'Casacoima, calle 3',
      description: undefined,
    });
  });

  it('rechaza fechas que no entiende sin avanzar', async () => {
    const { flow } = setup();
    await flow.handleCallback('c', 's:p:svc-1');
    const r: any = await flow.handle('c', 'pronto');
    expect(r.text).toContain('No entendí esa fecha');
  });

  it('no deja pasar teléfonos ni enlaces en los detalles', async () => {
    const { flow } = setup();
    await flow.handleCallback('c', 's:p:svc-1');
    await flow.handleCallback('c', 's:d:0');
    expect(text(await flow.handle('c', 'llámame al 0414 123 4567'))).toContain(
      'datos de contacto'
    );
    expect(text(await flow.handle('c', 'x'.repeat(601)))).toContain(
      'muy largo'
    );
  });

  it('cancelar borra el borrador', async () => {
    const { flow, store } = setup();
    await flow.handleCallback('c', 's:p:svc-1');
    expect(text(await flow.handle('c', 'cancelar'))).toContain('cancelada');
    expect(store.size).toBe(0);
    expect(await flow.handle('c', 'hola')).toBeNull();
  });

  it('confirmar dos veces no envía dos solicitudes', async () => {
    const { flow, services } = setup();
    await flow.handleCallback('c', 's:p:svc-1');
    await flow.handleCallback('c', 's:d:0');
    await flow.handleCallback('c', 's:nd');
    await Promise.all([
      flow.handleCallback('c', 's:ok'),
      flow.handleCallback('c', 's:ok'),
    ]);
    expect(services.createServiceRequest).toHaveBeenCalledTimes(1);
  });

  it('si el servicio rechaza (p. ej. ya hay una abierta), lo dice sin romper', async () => {
    const { flow, services } = setup();
    services.createServiceRequest.mockRejectedValue(
      new BadRequestException(
        'Ya tienes una solicitud en curso para este servicio'
      )
    );
    await flow.handleCallback('c', 's:p:svc-1');
    await flow.handleCallback('c', 's:d:0');
    await flow.handleCallback('c', 's:nd');
    expect(text(await flow.handleCallback('c', 's:ok'))).toContain(
      'Ya tienes una solicitud en curso'
    );
  });
});
