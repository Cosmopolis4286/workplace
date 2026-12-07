import { NotificationsGateway } from '../../domains/engagement/notifications/notifications.gateway';

describe('NotificationsGateway.handleJoin', () => {
  const gateway = new NotificationsGateway({} as any, {} as any, {} as any);

  const socket = (commerceId?: string) =>
    ({ data: { commerceId }, join: jest.fn() }) as any;

  it('deja unirse a la sala del propio negocio', () => {
    const client = socket('c1');
    const res = gateway.handleJoin(client, { commerceId: 'c1' });
    expect(client.join).toHaveBeenCalledWith('commerce:c1');
    expect(res.event).toBe('joined');
  });

  it('rechaza unirse a la sala de otro negocio', () => {
    const client = socket('c1');
    const res = gateway.handleJoin(client, { commerceId: 'otro' });
    expect(client.join).not.toHaveBeenCalled();
    expect(res.event).toBe('error');
  });

  it('rechaza si el usuario no tiene negocio', () => {
    const client = socket(undefined);
    const res = gateway.handleJoin(client, { commerceId: 'c1' });
    expect(client.join).not.toHaveBeenCalled();
    expect(res.event).toBe('error');
  });
});
