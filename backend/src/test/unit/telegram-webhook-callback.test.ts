import { UnauthorizedException } from '@nestjs/common';
import { TelegramController } from '../../domains/engagement/telegram/telegram.controller';

function setup(secretOk = true) {
  const telegram = {
    verifyWebhookSecret: jest.fn().mockReturnValue(secretOk),
    answerCallbackQuery: jest.fn().mockResolvedValue(undefined),
    clearButtons: jest.fn().mockResolvedValue(undefined),
    handleCallback: jest.fn().mockResolvedValue('Listo'),
    handleText: jest.fn().mockResolvedValue(null),
    sendReply: jest.fn().mockResolvedValue(undefined),
    sendMessage: jest.fn().mockResolvedValue(undefined),
    processStart: jest.fn(),
  };
  const controller = new TelegramController(
    telegram as any,
    {} as any,
    {} as any
  );
  return { controller, telegram };
}

const click = (data: any, extra: any = {}) => ({
  callback_query: {
    id: 'cq1',
    data,
    message: { message_id: 77, chat: { id: 555 } },
    ...extra,
  },
});

describe('webhook de Telegram — botones', () => {
  it('rechaza sin el secreto del webhook', async () => {
    const { controller, telegram } = setup(false);
    await expect(
      controller.webhook(click('o:ok'), 'mal')
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(telegram.handleCallback).not.toHaveBeenCalled();
  });

  it('un botón tocado: responde al instante, quita los botones y atiende el dato', async () => {
    const { controller, telegram } = setup();
    const res = await controller.webhook(click('o:ok'), 'secreto');
    expect(res).toEqual({ ok: true });
    expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('cq1');
    expect(telegram.clearButtons).toHaveBeenCalledWith('555', 77);
    expect(telegram.handleCallback).toHaveBeenCalledWith('555', 'o:ok');
    expect(telegram.sendReply).toHaveBeenCalledWith('555', 'Listo');
  });

  it('un dato inválido solo se confirma: no llega a ningún manejador', async () => {
    const { controller, telegram } = setup();
    await controller.webhook(click('o:p:<script>'), 'secreto');
    expect(telegram.answerCallbackQuery).toHaveBeenCalled();
    expect(telegram.handleCallback).not.toHaveBeenCalled();
    expect(telegram.sendReply).not.toHaveBeenCalled();
  });

  it('sin chat en el mensaje no hace nada más que confirmar', async () => {
    const { controller, telegram } = setup();
    await controller.webhook(click('o:ok', { message: undefined }), 'secreto');
    expect(telegram.handleCallback).not.toHaveBeenCalled();
  });

  it('los mensajes de texto siguen funcionando y responden con sendReply', async () => {
    const { controller, telegram } = setup();
    telegram.handleText.mockResolvedValue({ text: 'Resultados', buttons: [] });
    await controller.webhook(
      { message: { chat: { id: 9 }, text: 'pollo' } },
      'secreto'
    );
    expect(telegram.handleText).toHaveBeenCalledWith('9', 'pollo');
    expect(telegram.sendReply).toHaveBeenCalledWith('9', {
      text: 'Resultados',
      buttons: [],
    });
  });
});
