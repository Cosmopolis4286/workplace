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

  it('agrupa por pestaña, limita a 3 y enlaza a /search con la consulta codificada', () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      sug({ id: String(i), title: `P${i}` })
    );
    const text = formatSearchReply(
      'pollo asado',
      [...rows, sug({ tab: 'servicios', title: 'Plomería' })],
      'https://app.test'
    );
    expect(text).toContain('🛒 Productos');
    expect(text).toContain('🛠️ Servicios');
    expect(text).not.toContain('💼 Empleos');
    expect(text).toContain('P2');
    expect(text).not.toContain('P3');
    expect(text).toContain('https://app.test/search?q=pollo%20asado');
  });

  it('sin resultados sugiere otra palabra', () => {
    expect(formatSearchReply('zzz', [], 'https://app.test')).toContain(
      'No encontré resultados'
    );
  });
});

describe('TelegramSearchBot', () => {
  let search: { suggest: jest.Mock };
  let bot: TelegramSearchBot;

  beforeEach(() => {
    search = { suggest: jest.fn().mockResolvedValue({ suggestions: [sug()] }) };
    bot = new TelegramSearchBot(search as any, {
      registerTextHandler: jest.fn(),
    });
  });

  it('busca el texto normalizado y recortado', async () => {
    const reply = await bot.handle('  pollo   asado  ');
    expect(search.suggest).toHaveBeenCalledWith('pollo asado');
    expect(reply).toContain('Pollo asado');
  });

  it('rechaza consultas de menos de 2 letras sin buscar', async () => {
    const reply = await bot.handle(' a ');
    expect(search.suggest).not.toHaveBeenCalled();
    expect(reply).toContain('al menos 2 letras');
  });

  it('recorta consultas larguísimas a 80 caracteres', async () => {
    await bot.handle('a'.repeat(500));
    expect(search.suggest.mock.calls[0][0]).toHaveLength(80);
  });

  it('se registra como manejador al iniciar', () => {
    const registerTextHandler = jest.fn();
    const b = new TelegramSearchBot(search as any, { registerTextHandler });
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
