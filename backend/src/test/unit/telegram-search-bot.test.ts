import {
  TelegramSearchBot,
  formatSearchReply,
  formatSuggestion,
} from '../../domains/commerce-core/search/telegram-search.bot';
import { TelegramService } from '../../domains/engagement/telegram/telegram.service';

const sug = (o: Partial<any> = {}): any => ({
  id: 'x',
  tab: 'productos',
  title: 'Pollo asado',
  providerName: 'La Granja',
  price: 8.5,
  ...o,
});

describe('formato de resultados', () => {
  it('muestra nombre, comercio y precio, y escapa HTML', () => {
    expect(formatSuggestion(sug())).toBe(
      '• <b>Pollo asado</b> — La Granja · $8.50'
    );
    expect(
      formatSuggestion(
        sug({ title: '<script>&', providerName: null, price: null })
      )
    ).toBe('• <b>&lt;script&gt;&amp;</b>');
  });

  it('numera los productos pedibles', () => {
    expect(formatSuggestion(sug(), 2)).toBe(
      '2. <b>Pollo asado</b> — La Granja · $8.50'
    );
  });

  it('empleos muestran salario en vez de precio', () => {
    const s = sug({
      tab: 'empleos',
      title: 'Cocinero',
      price: null,
      salaryMin: 100,
      salaryMax: 150,
      salaryCurrency: 'USD',
    });
    expect(formatSuggestion(s)).toContain('· 100–150 USD');
  });

  it('agrupa por pestaña, limita a 3, numera solo productos y enlaza a /search', () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      sug({ id: `p${i}`, title: `P${i}` })
    );
    const { text, productIds } = formatSearchReply(
      'pollo asado',
      [...rows, sug({ id: 's1', tab: 'servicios', title: 'Plomería' })],
      'https://app.test'
    );
    expect(productIds).toEqual(['p0', 'p1', 'p2']);
    expect(text).toContain('1. <b>P0</b>');
    expect(text).toContain('3. <b>P2</b>');
    expect(text).not.toContain('P3');
    expect(text).toContain('• <b>Plomería</b>');
    expect(text).toContain('responde con su número');
    expect(text).toContain('https://app.test/search?q=pollo%20asado');
  });

  it('sin productos no invita a pedir', () => {
    const { text, productIds } = formatSearchReply(
      'plomero',
      [sug({ tab: 'servicios', title: 'Plomería' })],
      'https://app.test'
    );
    expect(productIds).toEqual([]);
    expect(text).not.toContain('responde con su número');
  });

  it('sin resultados sugiere otra palabra', () => {
    expect(formatSearchReply('zzz', [], 'https://app.test').text).toContain(
      'No encontré resultados'
    );
  });
});

describe('TelegramSearchBot', () => {
  let search: { suggest: jest.Mock };
  let orders: { handle: jest.Mock };
  let serviceFlow: { handle: jest.Mock; handleCallback: jest.Mock };
  let redis: { setex: jest.Mock; del: jest.Mock };
  let bot: TelegramSearchBot;

  beforeEach(() => {
    search = {
      suggest: jest
        .fn()
        .mockResolvedValue({ suggestions: [sug({ id: 'p1' })] }),
    };
    orders = { handle: jest.fn().mockResolvedValue(null) };
    serviceFlow = {
      handle: jest.fn().mockResolvedValue(null),
      handleCallback: jest.fn().mockResolvedValue(null),
    };
    redis = {
      setex: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };
    bot = new TelegramSearchBot(
      search as any,
      orders as any,
      serviceFlow as any,
      redis as any,
      {
        registerTextHandler: jest.fn(),
        registerCallbackHandler: jest.fn(),
      }
    );
  });

  it('busca el texto normalizado y guarda la lista numerada del chat', async () => {
    const reply: any = await bot.handle('  pollo   asado  ', 'chat-1');
    expect(search.suggest).toHaveBeenCalledWith('pollo asado');
    expect(reply.text).toContain('Pollo asado');
    expect(redis.setex).toHaveBeenCalledWith(
      'telegram:search:chat-1',
      900,
      JSON.stringify(['p1'])
    );
  });

  it('los productos salen con un botón «Pedir» que lleva su id', async () => {
    search.suggest.mockResolvedValue({
      suggestions: ['a', 'b', 'c', 'd'].map((id) => sug({ id, title: id })),
    });
    const reply: any = await bot.handle('pollo', 'chat-1');
    expect(reply.buttons).toEqual([
      [
        { text: '🛒 Pedir 1', data: 'o:p:a' },
        { text: '🛒 Pedir 2', data: 'o:p:b' },
        { text: '🛒 Pedir 3', data: 'o:p:c' },
      ],
    ]);
  });

  it('sin productos ni servicios no hay botones: la respuesta es solo texto', async () => {
    search.suggest.mockResolvedValue({
      suggestions: [sug({ tab: 'empleos', title: 'Cocinero' })],
    });
    expect(typeof (await bot.handle('cocinero', 'chat-1'))).toBe('string');
  });

  it('cada servicio lleva su botón para solicitarlo (con el id del servicio)', () => {
    const { buttons, text } = formatSearchReply(
      'plomero',
      [
        sug({ tab: 'servicios', id: 'svc-1', title: 'Plomería a domicilio' }),
        sug({ tab: 'servicios', id: 'svc-2', title: 'Electricidad' }),
      ],
      'https://app.test'
    );
    expect(buttons).toEqual([
      [{ text: '🛠️ Plomería a domicilio', data: 's:p:svc-1' }],
      [{ text: '🛠️ Electricidad', data: 's:p:svc-2' }],
    ]);
    expect(text).toContain('Para solicitar un servicio');
  });

  it('un id demasiado largo no genera un botón inválido', () => {
    const { buttons } = formatSearchReply(
      'x',
      [sug({ id: 'a'.repeat(80) })],
      'https://app.test'
    );
    expect(buttons).toEqual([]);
  });

  it('si el flujo de pedido responde, no busca', async () => {
    orders.handle.mockResolvedValue('¿Cuántas unidades?');
    expect(await bot.handle('2', 'chat-1')).toBe('¿Cuántas unidades?');
    expect(search.suggest).not.toHaveBeenCalled();
  });

  it('una búsqueda sin productos borra la lista anterior', async () => {
    search.suggest.mockResolvedValue({ suggestions: [] });
    await bot.handle('zzz', 'chat-1');
    expect(redis.del).toHaveBeenCalledWith('telegram:search:chat-1');
    expect(redis.setex).not.toHaveBeenCalled();
  });

  it('rechaza consultas de menos de 2 letras sin buscar', async () => {
    const reply = await bot.handle(' a ', 'chat-1');
    expect(search.suggest).not.toHaveBeenCalled();
    expect(reply).toContain('al menos 2 letras');
  });

  it('recorta consultas larguísimas a 80 caracteres', async () => {
    await bot.handle('a'.repeat(500), 'chat-1');
    expect(search.suggest.mock.calls[0][0]).toHaveLength(80);
  });

  it('registra el manejador de botones y le pasa los datos al flujo de pedido', async () => {
    const registerCallbackHandler = jest.fn();
    const b = new TelegramSearchBot(
      search as any,
      { ...orders, handleCallback: jest.fn().mockResolvedValue('ok') } as any,
      serviceFlow as any,
      redis as any,
      { registerTextHandler: jest.fn(), registerCallbackHandler }
    );
    b.onModuleInit();
    const handler = registerCallbackHandler.mock.calls[0][0];
    expect(await handler('chat-1', 'o:ok')).toBe('ok');
  });

  it('una solicitud de servicio en curso tiene prioridad sobre la búsqueda y el pedido', async () => {
    serviceFlow.handle.mockResolvedValue('paso del servicio');
    expect(await bot.handle('25/12', 'chat-1')).toBe('paso del servicio');
    expect(orders.handle).not.toHaveBeenCalled();
    expect(search.suggest).not.toHaveBeenCalled();
  });

  it('los botones s:… van al flujo de servicios y los demás al de pedidos', async () => {
    const registerCallbackHandler = jest.fn();
    serviceFlow.handleCallback.mockImplementation(
      async (_c: string, d: string) => (d.startsWith('s:') ? 'servicio' : null)
    );
    const ordersWithCb = {
      ...orders,
      handleCallback: jest.fn().mockResolvedValue('pedido'),
    };
    const b = new TelegramSearchBot(
      search as any,
      ordersWithCb as any,
      serviceFlow as any,
      redis as any,
      { registerTextHandler: jest.fn(), registerCallbackHandler }
    );
    b.onModuleInit();
    const handler = registerCallbackHandler.mock.calls[0][0];
    expect(await handler('c', 's:p:abc')).toBe('servicio');
    expect(await handler('c', 'o:ok')).toBe('pedido');
  });

  it('se registra como manejador al iniciar', () => {
    const registerTextHandler = jest.fn();
    const b = new TelegramSearchBot(
      search as any,
      orders as any,
      serviceFlow as any,
      redis as any,
      { registerTextHandler, registerCallbackHandler: jest.fn() }
    );
    b.onModuleInit();
    expect(registerTextHandler).toHaveBeenCalledTimes(1);
  });
});

describe('TelegramService.handleText', () => {
  const make = () =>
    new TelegramService(
      { get: jest.fn().mockReturnValue('') } as any,
      {} as any,
      {} as any
    );

  it('sin manejadores no responde', async () => {
    expect(await make().handleText('1', 'hola')).toBeNull();
  });

  it('usa el primer manejador que responda', async () => {
    const svc = make();
    svc.registerTextHandler(async () => null);
    svc.registerTextHandler(async () => 'B');
    svc.registerTextHandler(async () => 'C');
    expect(await svc.handleText('1', 'x')).toBe('B');
  });

  it('si un manejador falla, responde un aviso genérico y no tumba el webhook', async () => {
    const svc = make();
    svc.registerTextHandler(async () => {
      throw new Error('boom');
    });
    expect(await svc.handleText('1', 'x')).toContain('No pude procesar');
  });
});

describe('TelegramService — botones', () => {
  const make = () =>
    new TelegramService(
      { get: jest.fn().mockReturnValue('') } as any,
      {} as any,
      {} as any
    );

  it('valida el dato del botón: solo [\\w:.-] y hasta 64', () => {
    expect(TelegramService.isValidCallbackData('o:p:abc-123')).toBe(true);
    expect(TelegramService.isValidCallbackData('')).toBe(false);
    expect(TelegramService.isValidCallbackData('a'.repeat(65))).toBe(false);
    expect(TelegramService.isValidCallbackData('o:p:<script>')).toBe(false);
    expect(TelegramService.isValidCallbackData(42)).toBe(false);
  });

  it('un dato inválido no llega a ningún manejador', async () => {
    const svc = make();
    const handler = jest.fn().mockResolvedValue('x');
    svc.registerCallbackHandler(handler);
    expect(await svc.handleCallback('1', 'o:p:<x>')).toBeNull();
    expect(handler).not.toHaveBeenCalled();
  });

  it('usa el primer manejador que responda', async () => {
    const svc = make();
    svc.registerCallbackHandler(async () => null);
    svc.registerCallbackHandler(async () => 'B');
    expect(await svc.handleCallback('1', 'o:ok')).toBe('B');
  });

  it('sin manejador que lo reconozca, avisa que la opción venció', async () => {
    const svc = make();
    svc.registerCallbackHandler(async () => null);
    expect(await svc.handleCallback('1', 'zz:1')).toContain(
      'ya no está disponible'
    );
  });

  it('si un manejador falla, responde un aviso genérico', async () => {
    const svc = make();
    svc.registerCallbackHandler(async () => {
      throw new Error('boom');
    });
    expect(await svc.handleCallback('1', 'o:ok')).toContain('No pude procesar');
  });

  it('sendMessage arma el teclado en línea con callback_data', async () => {
    const svc = new TelegramService(
      {
        get: jest.fn((k: string) => (k === 'TELEGRAM_BOT_TOKEN' ? 'tok' : '')),
      } as any,
      {} as any,
      {} as any
    );
    const fetchMock = jest
      .spyOn(global, 'fetch' as any)
      .mockResolvedValue({ ok: true, text: async () => '' } as any);
    await svc.sendReply('55', {
      text: 'Hola',
      buttons: [
        [
          { text: 'Sí', data: 'o:ok' },
          { text: 'No', data: 'o:no' },
        ],
      ],
    });
    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.reply_markup).toEqual({
      inline_keyboard: [
        [
          { text: 'Sí', callback_data: 'o:ok' },
          { text: 'No', callback_data: 'o:no' },
        ],
      ],
    });
    await svc.sendReply('55', 'solo texto');
    const plain = JSON.parse((fetchMock.mock.calls[1][1] as any).body);
    expect(plain.reply_markup).toBeUndefined();
    fetchMock.mockRestore();
  });
});
