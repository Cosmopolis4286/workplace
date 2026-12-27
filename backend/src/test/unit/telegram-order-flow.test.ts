import { BadRequestException } from '@nestjs/common';
import { TelegramOrderFlow } from '../../domains/commerce-core/search/telegram-order.flow';

const CHAT = 'chat-1';

function setup(over: { user?: any; product?: any; settings?: any } = {}) {
  const store = new Map<string, string>();
  store.set('telegram:search:chat-1', JSON.stringify(['prod-1', 'prod-2']));
  const redis = {
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    setex: jest.fn(async (k: string, _t: number, v: string) => {
      store.set(k, v);
    }),
    del: jest.fn(async (k: string) => {
      store.delete(k);
    }),
  };
  const prisma = {
    user: {
      findFirst: jest.fn().mockResolvedValue(
        over.user === undefined
          ? {
              id: 'u1',
              firstName: 'Ana',
              lastName: 'Gil',
              phone: '0414-1234567',
              email: 'ana@test.com',
              emailVerified: true,
              phoneVerifiedAt: null,
              kycStatus: 'NONE',
            }
          : over.user
      ),
    },
    product: {
      findUnique: jest.fn().mockResolvedValue(
        over.product === undefined
          ? {
              id: 'prod-1',
              name: 'Pollo <asado>',
              price: 8,
              status: 'AVAILABLE',
              forSale: true,
              commerceId: 'c1',
              commerce: { name: 'La Granja', isPublic: true },
            }
          : over.product
      ),
    },
    commerce: {
      findUnique: jest.fn().mockResolvedValue({
        settings:
          over.settings === undefined
            ? {
                pickupEnabled: true,
                freeDeliveryMinimum: null,
                deliveryZones: [{ name: 'Centro', fee: 1.5 }],
              }
            : over.settings,
      }),
    },
  };
  const catalog = { createOrder: jest.fn().mockResolvedValue({ id: 'o1' }) };
  const kyc = {
    evaluateForUser: jest.fn().mockResolvedValue({ allowed: true }),
  };
  const flow = new TelegramOrderFlow(
    prisma as any,
    redis as any,
    catalog as any,
    kyc as any
  );
  // Los pasos que llevan botones responden { text, buttons }: los tests de
  // texto comparan solo el texto; `raw` conserva la respuesta completa.
  const rawHandle = flow.handle.bind(flow);
  (flow as any).handle = async (chat: string, text: string) => {
    const r = await rawHandle(chat, text);
    return r && typeof r === 'object' ? r.text : r;
  };
  const rawCallback = flow.handleCallback.bind(flow);
  (flow as any).handleCallback = async (chat: string, data: string) => {
    const r = await rawCallback(chat, data);
    return r && typeof r === 'object' ? r.text : r;
  };
  return { flow, store, prisma, catalog, kyc, redis, rawHandle, rawCallback };
}

describe('pedido por Telegram', () => {
  it('ignora mensajes que no son parte de un pedido', async () => {
    const { flow } = setup();
    expect(await flow.handle(CHAT, 'pollo')).toBeNull();
  });

  it('un número sin búsqueda previa pide buscar primero', async () => {
    const { flow, store } = setup();
    store.clear();
    expect(await flow.handle(CHAT, '1')).toContain('Primero busca algo');
  });

  it('un número fuera de la lista avisa el rango', async () => {
    const { flow } = setup();
    expect(await flow.handle(CHAT, '9')).toContain('del 1 al 2');
  });

  it('sin cuenta vinculada pide vincularla y no crea nada', async () => {
    const { flow, catalog } = setup({ user: null });
    expect(await flow.handle(CHAT, '1')).toContain('vincula tu cuenta');
    expect(catalog.createOrder).not.toHaveBeenCalled();
  });

  it('exige correo verificado, teléfono y la política de verificación', async () => {
    const a = setup({ user: { id: 'u', emailVerified: false, phone: '1' } });
    expect(await a.flow.handle(CHAT, '1')).toContain('Verifica tu correo');
    const b = setup({ user: { id: 'u', emailVerified: true, phone: '' } });
    expect(await b.flow.handle(CHAT, '1')).toContain('Agrega tu teléfono');
    const c = setup();
    c.kyc.evaluateForUser.mockResolvedValue({
      allowed: false,
      reason: 'Verifica tu identidad',
    });
    expect(await c.flow.handle(CHAT, '1')).toContain('Verifica tu identidad');
    expect(c.kyc.evaluateForUser).toHaveBeenCalledWith(
      'catalog.order',
      expect.objectContaining({ authenticated: true }),
      'u1'
    );
  });

  it('producto ya no disponible', async () => {
    const { flow } = setup({
      product: {
        id: 'prod-1',
        name: 'X',
        price: 1,
        status: 'OUT_OF_STOCK',
        forSale: true,
        commerceId: 'c1',
        commerce: { name: 'L', isPublic: true },
      },
    });
    expect(await flow.handle(CHAT, '1')).toContain('ya no está disponible');
  });

  it('flujo completo a domicilio: cantidad → zona → dirección → SI crea el pedido', async () => {
    const { flow, catalog } = setup();
    const start = await flow.handle(CHAT, '1');
    expect(start).toContain('Pollo &lt;asado&gt;');
    expect(start).toContain('¿Cuántas unidades');

    const qty = await flow.handle(CHAT, '2');
    expect(qty).toContain('2 × Pollo &lt;asado&gt; = $16.00');
    expect(qty).toContain('1. Retiro en el local');
    expect(qty).toContain('2. Entrega a Centro (+$1.50)');

    expect(await flow.handle(CHAT, '2')).toContain('¿A qué dirección');
    const summary = await flow.handle(CHAT, 'Calle 5, casa azul');
    expect(summary).toContain('<b>Total: $17.50</b>');
    expect(summary).toContain('Calle 5, casa azul');
    expect(catalog.createOrder).not.toHaveBeenCalled();

    const done = await flow.handle(CHAT, 'SI');
    expect(done).toContain('Pedido enviado a <b>La Granja</b>');
    expect(catalog.createOrder).toHaveBeenCalledTimes(1);
    expect(catalog.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        commerceId: 'c1',
        items: [{ productId: 'prod-1', quantity: 2 }],
        deliveryType: 'HOME_DELIVERY',
        deliveryZone: 'Centro',
        address: 'Calle 5, casa azul',
        buyerName: 'Ana Gil',
        buyerPhone: '0414-1234567',
        buyerEmail: 'ana@test.com',
      }),
      'u1'
    );
  });

  it('retiro en el local no pide dirección y manda PICKUP', async () => {
    const { flow, catalog } = setup();
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    const summary = await flow.handle(CHAT, '1');
    expect(summary).toContain('Retiro en el local');
    expect(summary).not.toContain('Dirección');
    await flow.handle(CHAT, 'si');
    expect(catalog.createOrder.mock.calls[0][0]).toMatchObject({
      deliveryType: 'PICKUP',
    });
  });

  it('valida cantidad, opción y dirección sin avanzar', async () => {
    const { flow } = setup();
    await flow.handle(CHAT, '1');
    expect(await flow.handle(CHAT, 'abc')).toContain('entre 1 y 99');
    expect(await flow.handle(CHAT, '0')).toContain('entre 1 y 99');
    await flow.handle(CHAT, '1');
    expect(await flow.handle(CHAT, '7')).toContain('del 1 al 2');
    await flow.handle(CHAT, '2');
    expect(await flow.handle(CHAT, 'ya')).toContain('entre 5 y 300');
  });

  it('cancelar en cualquier paso borra el borrador y nunca crea', async () => {
    const { flow, catalog, store } = setup();
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    expect(await flow.handle(CHAT, 'cancelar')).toContain('Pedido cancelado');
    expect(store.has('telegram:order:chat-1')).toBe(false);
    expect(await flow.handle(CHAT, 'si')).toBeNull();
    expect(catalog.createOrder).not.toHaveBeenCalled();
  });

  it('en la confirmación, algo distinto de SI/NO no crea el pedido', async () => {
    const { flow, catalog } = setup();
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    expect(await flow.handle(CHAT, 'quizás')).toContain('<b>SI</b>');
    expect(catalog.createOrder).not.toHaveBeenCalled();
  });

  it('un segundo SI no duplica el pedido', async () => {
    const { flow, catalog } = setup();
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, 'si');
    expect(await flow.handle(CHAT, 'si')).toBeNull();
    expect(catalog.createOrder).toHaveBeenCalledTimes(1);
  });

  it('si createOrder rechaza, muestra el motivo y limpia el borrador', async () => {
    const { flow, catalog, store } = setup();
    catalog.createOrder.mockRejectedValue(
      new BadRequestException('Stock insuficiente de Pollo')
    );
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    const reply = await flow.handle(CHAT, 'si');
    expect(reply).toContain('No se pudo crear el pedido');
    expect(reply).toContain('Stock insuficiente de Pollo');
    expect(store.has('telegram:order:chat-1')).toBe(false);
  });

  it('un error inesperado no filtra detalles internos', async () => {
    const { flow, catalog } = setup();
    catalog.createOrder.mockRejectedValue(
      new Error('prisma: conexión secreta')
    );
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    await flow.handle(CHAT, '1');
    const reply = await flow.handle(CHAT, 'si');
    expect(reply).not.toContain('secreta');
    expect(reply).toContain('Intenta de nuevo');
  });

  it('comercio sin retiro ni zonas ofrece entrega a domicilio sin costo', async () => {
    const { flow } = setup({
      settings: {
        pickupEnabled: false,
        freeDeliveryMinimum: null,
        deliveryZones: [],
      },
    });
    await flow.handle(CHAT, '1');
    const qty = await flow.handle(CHAT, '1');
    expect(qty).toContain('1. Entrega a domicilio');
    expect(qty).not.toContain('Retiro');
  });
});

describe('pedido por Telegram con botones', () => {
  const buttonsOf = (r: any) =>
    typeof r === 'object' && r ? r.buttons : undefined;

  it('cada paso muestra sus botones', async () => {
    const { rawHandle } = setup();
    const qty = await rawHandle(CHAT, '1');
    expect(buttonsOf(qty)).toEqual([
      [
        { text: '1', data: 'o:q:1' },
        { text: '2', data: 'o:q:2' },
        { text: '3', data: 'o:q:3' },
        { text: '5', data: 'o:q:5' },
      ],
      [{ text: '❌ Cancelar', data: 'o:no' }],
    ]);

    const delivery = await rawHandle(CHAT, '2');
    expect(buttonsOf(delivery)).toEqual([
      [{ text: '1. Retiro en el local', data: 'o:d:0' }],
      [{ text: '2. Entrega a Centro (+$1.50)', data: 'o:d:1' }],
      [{ text: '❌ Cancelar', data: 'o:no' }],
    ]);

    const summary = await rawHandle(CHAT, '1');
    expect(buttonsOf(summary)).toEqual([
      [
        { text: '✅ Confirmar pedido', data: 'o:ok' },
        { text: '❌ Cancelar', data: 'o:no' },
      ],
    ]);
  });

  it('el pedido completo se puede hacer solo tocando botones', async () => {
    const { flow, catalog } = setup();
    expect(await flow.handleCallback(CHAT, 'o:p:prod-1')).toContain(
      '¿Cuántas unidades'
    );
    expect(await flow.handleCallback(CHAT, 'o:q:2')).toContain(
      '¿Cómo lo recibes?'
    );
    expect(await flow.handleCallback(CHAT, 'o:d:0')).toContain(
      'Confirma tu pedido'
    );
    expect(await flow.handleCallback(CHAT, 'o:ok')).toContain('Pedido enviado');
    expect(catalog.createOrder).toHaveBeenCalledTimes(1);
    expect(catalog.createOrder.mock.calls[0][0]).toMatchObject({
      items: [{ productId: 'prod-1', quantity: 2 }],
      deliveryType: 'PICKUP',
    });
  });

  it('el botón de producto lleva el id: sirve aunque la lista guardada sea otra', async () => {
    const { flow, store, prisma } = setup();
    store.set('telegram:search:chat-1', JSON.stringify(['otro']));
    await flow.handleCallback(CHAT, 'o:p:prod-1');
    expect(prisma.product.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'prod-1' } })
    );
  });

  it('el botón de producto exige cuenta vinculada igual que el número', async () => {
    const { flow, catalog } = setup({ user: null });
    expect(await flow.handleCallback(CHAT, 'o:p:prod-1')).toContain(
      'vincula tu cuenta'
    );
    expect(catalog.createOrder).not.toHaveBeenCalled();
  });

  it('un botón viejo no salta pasos: confirmar sin pedido en curso no crea nada', async () => {
    const { flow, catalog } = setup();
    expect(await flow.handleCallback(CHAT, 'o:ok')).toContain(
      'Ese paso ya pasó'
    );
    expect(catalog.createOrder).not.toHaveBeenCalled();
  });

  it('un botón de otro paso no cuenta: «confirmar» estando en cantidad no confirma', async () => {
    const { flow, catalog } = setup();
    await flow.handleCallback(CHAT, 'o:p:prod-1');
    expect(await flow.handleCallback(CHAT, 'o:ok')).toContain(
      'Ese paso ya pasó'
    );
    expect(await flow.handleCallback(CHAT, 'o:d:0')).toContain(
      'Ese paso ya pasó'
    );
    expect(catalog.createOrder).not.toHaveBeenCalled();
  });

  it('cancelar por botón borra el borrador', async () => {
    const { flow, store } = setup();
    await flow.handleCallback(CHAT, 'o:p:prod-1');
    expect(await flow.handleCallback(CHAT, 'o:no')).toContain(
      'Pedido cancelado'
    );
    expect(store.has('telegram:order:chat-1')).toBe(false);
  });

  it('un segundo toque en confirmar no duplica el pedido', async () => {
    const { flow, catalog } = setup();
    await flow.handleCallback(CHAT, 'o:p:prod-1');
    await flow.handleCallback(CHAT, 'o:q:1');
    await flow.handleCallback(CHAT, 'o:d:0');
    await flow.handleCallback(CHAT, 'o:ok');
    expect(await flow.handleCallback(CHAT, 'o:ok')).toContain(
      'Ese paso ya pasó'
    );
    expect(catalog.createOrder).toHaveBeenCalledTimes(1);
  });

  it('ignora datos que no son de pedidos o con id raro', async () => {
    const { flow, prisma } = setup();
    expect(await flow.handleCallback(CHAT, 'x:p:prod-1')).toBeNull();
    expect(await flow.handleCallback(CHAT, 'o:p:../../etc')).toContain(
      'Ese paso ya pasó'
    );
    expect(prisma.product.findUnique).not.toHaveBeenCalled();
  });
});
