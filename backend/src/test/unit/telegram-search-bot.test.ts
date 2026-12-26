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
  let redis: { setex: jest.Mock; del: jest.Mock };
  let bot: TelegramSearchBot;

  beforeEach(() => {
    search = {
      suggest: jest
        .fn()
        .mockResolvedValue({ suggestions: [sug({ id: 'p1' })] }),
    };
    orders = { handle: jest.fn().mockResolvedValue(null) };
    redis = {
      setex: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };
    bot = new TelegramSearchBot(search as any, orders as any, redis as any, {
      registerTextHandler: jest.fn(),
    });
  });

  it('busca el texto normalizado y guarda la lista numerada del chat', async () => {
    const reply = await bot.handle('  pollo   asado  ', 'chat-1');
    expect(search.suggest).toHaveBeenCalledWith('pollo asado');
    expect(reply).toContain('Pollo asado');
    expect(redis.setex).toHaveBeenCalledWith(
      'telegram:search:chat-1',
      900,
      JSON.stringify(['p1'])
    );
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

  it('se registra como manejador al iniciar', () => {
    const registerTextHandler = jest.fn();
    const b = new TelegramSearchBot(
      search as any,
      orders as any,
      redis as any,
      { registerTextHandler }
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
