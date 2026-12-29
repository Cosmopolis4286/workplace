import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { CommunityService } from '../../domains/engagement/community/community.service';
import { POSTS_PER_DAY } from '../../domains/engagement/community/community.util';

function build(opts: { enabled?: boolean; phoneVerified?: boolean } = {}) {
  const { enabled = true, phoneVerified = true } = opts;
  const prisma: any = {
    platformSetting: {
      findUnique: jest.fn().mockResolvedValue(enabled ? { value: true } : null),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({
        phoneVerifiedAt: phoneVerified ? new Date() : null,
        municipality: 'Casacoima',
        parish: 'El Triunfo',
        firstName: 'Ana',
      }),
    },
    communityPost: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((a: any) => Promise.resolve({ id: 'p1', ...a.data })),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    communityComment: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((a: any) => Promise.resolve({ id: 'c1', ...a.data })),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    notification: { findFirst: jest.fn().mockResolvedValue(null) },
    communityFollow: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({}),
    },
    communityPostInterest: {
      findUnique: jest.fn().mockResolvedValue(null),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(1),
    },
    communityCaptain: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'cap1' }),
      findUnique: jest.fn(),
      delete: jest.fn().mockResolvedValue({}),
    },
    communityReport: {
      create: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(1),
      deleteMany: jest.fn().mockResolvedValue({}),
    },
  };
  const notifications: any = { createForUser: jest.fn().mockResolvedValue({}) };
  const audit: any = { log: jest.fn().mockResolvedValue(undefined) };
  const alerts: any = { notifyNewPost: jest.fn() };
  return {
    service: new CommunityService(prisma, notifications, audit, alerts),
    prisma,
    notifications,
    audit,
    alerts,
  };
}

const NEED = { type: 'NEED' as const, title: 'Necesito un electricista' };

describe('CommunityService', () => {
  it('no deja publicar si el módulo está apagado', async () => {
    const { service } = build({ enabled: false });
    await expect(service.create('u1', NEED)).rejects.toBeInstanceOf(
      ForbiddenException
    );
  });

  it('el feed apagado responde vacío, sin error', async () => {
    const { service, prisma } = build({ enabled: false });
    await expect(service.feed({})).resolves.toEqual({
      enabled: false,
      data: [],
      nextCursor: null,
    });
    expect(prisma.communityPost.findMany).not.toHaveBeenCalled();
  });

  it('exige teléfono verificado para publicar', async () => {
    const { service } = build({ phoneVerified: false });
    await expect(service.create('u1', NEED)).rejects.toBeInstanceOf(
      ForbiddenException
    );
  });

  it('publica con la zona del usuario y vigencia por tipo', async () => {
    const { service, prisma } = build();
    const res = await service.create('u1', NEED);
    expect(res.data.inReview).toBe(false);
    const data = prisma.communityPost.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      status: 'OPEN',
      municipality: 'Casacoima',
      parish: 'El Triunfo',
    });
    expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('al publicar avisa a las alertas de la zona; en revisión no, hasta que la aprueben', async () => {
    const { service, alerts } = build();
    await service.create('u1', NEED);
    expect(alerts.notifyNewPost).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'p1',
        municipality: 'Casacoima',
        authorId: 'u1',
      })
    );
    alerts.notifyNewPost.mockClear();
    await service.create('u1', { ...NEED, title: 'Eres un idiota' });
    expect(alerts.notifyNewPost).not.toHaveBeenCalled();
  });

  it('manda a revisión una publicación con groserías, con el motivo para el capitán', async () => {
    const { service, prisma } = build();
    const res = await service.create('u1', {
      type: 'NOTICE',
      title: 'Aviso para los marico del barrio',
    });
    expect(res.data.inReview).toBe(true);
    const data = prisma.communityPost.create.mock.calls[0][0].data;
    expect(data.status).toBe('REVIEW');
    expect(data.reviewReason).toBe('posible lenguaje inapropiado');
  });

  it('manda a revisión lo que parece política o religión', async () => {
    const { service, prisma } = build();
    const res = await service.create('u1', {
      type: 'NOTICE',
      title: 'Reunión del partido político este sábado',
    });
    expect(res.data.inReview).toBe(true);
    expect(prisma.communityPost.create.mock.calls[0][0].data.status).toBe(
      'REVIEW'
    );
  });

  it('guarda el precio solo en «Vendo»', async () => {
    const { service, prisma } = build();
    await service.create('u1', { ...NEED, priceUsd: 10 });
    expect(
      prisma.communityPost.create.mock.calls[0][0].data.priceUsd
    ).toBeNull();
    await service.create('u1', {
      type: 'SELL',
      title: 'Vendo una nevera',
      priceUsd: 80,
    });
    expect(
      Number(prisma.communityPost.create.mock.calls[1][0].data.priceUsd)
    ).toBe(80);
  });

  it('limita las publicaciones por día', async () => {
    const { service, prisma } = build();
    prisma.communityPost.count.mockResolvedValue(POSTS_PER_DAY);
    await expect(service.create('u1', NEED)).rejects.toBeInstanceOf(
      HttpException
    );
  });

  it('pide municipio si el usuario no tiene', async () => {
    const { service, prisma } = build();
    prisma.user.findUnique.mockResolvedValue({
      phoneVerifiedAt: new Date(),
      municipality: null,
      parish: null,
    });
    await expect(service.create('u1', NEED)).rejects.toBeInstanceOf(
      BadRequestException
    );
  });

  describe('reportes', () => {
    it('no deja reportar lo propio', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue({
        id: 'p1',
        authorId: 'u1',
        status: 'OPEN',
      });
      await expect(
        service.report('u1', { postId: 'p1', reason: 'SPAM' })
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('con 3 reportes distintos la publicación pasa a revisión', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue({
        id: 'p1',
        authorId: 'u9',
        status: 'OPEN',
      });
      prisma.communityReport.count.mockResolvedValue(3);
      await service.report('u2', { postId: 'p1', reason: 'SCAM' });
      expect(prisma.communityPost.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: expect.objectContaining({ status: 'REVIEW' }),
      });
    });

    it('con menos de 3 reportes sigue visible', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue({
        id: 'p1',
        authorId: 'u9',
        status: 'OPEN',
      });
      prisma.communityReport.count.mockResolvedValue(2);
      await service.report('u2', { postId: 'p1', reason: 'SPAM' });
      expect(prisma.communityPost.update).not.toHaveBeenCalled();
    });

    it('exige indicar publicación o comentario, no ambos', async () => {
      const { service } = build();
      await expect(
        service.report('u2', { reason: 'SPAM' })
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.report('u2', { postId: 'a', commentId: 'b', reason: 'SPAM' })
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('comentarios', () => {
    const open = {
      id: 'p1',
      title: 'Necesito',
      status: 'OPEN',
      authorId: 'u9',
      expiresAt: new Date(Date.now() + 86_400_000),
    };

    it('avisa al autor de un comentario normal', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open);
      const res = await service.comment('u2', 'p1', {
        body: 'Yo puedo ayudarte',
      });
      expect(res.data.inReview).toBe(false);
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'u9',
        expect.objectContaining({
          link: '/nexo/p1',
          message: expect.stringContaining('Yo puedo ayudarte'),
        }),
        { telegram: true }
      );
    });

    it('no repite Telegram si ya avisamos de esa publicación hace poco (la campana sí)', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open);
      prisma.notification.findFirst.mockResolvedValue({ id: 'n1' });
      await service.comment('u2', 'p1', { body: 'Otra respuesta' });
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'u9',
        expect.anything(),
        { telegram: false }
      );
    });

    it('avisa también a quienes ya comentaron, sin avisarse a sí mismo ni al autor dos veces', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open);
      prisma.communityComment.findMany.mockResolvedValue([
        { authorId: 'u5' },
        { authorId: 'u6' },
      ]);
      await service.comment('u2', 'p1', { body: 'Yo también' });
      await new Promise((r) => setImmediate(r));
      const to = notifications.createForUser.mock.calls.map((c: any[]) => c[0]);
      expect(to.sort()).toEqual(['u5', 'u6', 'u9']);
      expect(
        prisma.communityComment.findMany.mock.calls[0][0].where.authorId
      ).toEqual({ notIn: ['u2', 'u9'] });
      const hilo = notifications.createForUser.mock.calls.find(
        (c: any[]) => c[0] === 'u5'
      );
      expect(hilo[1].title).toBe('También respondieron donde comentaste');
    });

    it('un comentario en revisión no avisa a nadie', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open);
      await service.comment('u2', 'p1', { body: 'mira https://spam.example' });
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).not.toHaveBeenCalled();
    });

    it('oculta y no avisa un comentario dudoso', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open);
      const res = await service.comment('u2', 'p1', {
        body: 'Vota por el candidato',
      });
      expect(res.data.inReview).toBe(true);
      expect(prisma.communityComment.create.mock.calls[0][0].data.hidden).toBe(
        true
      );
      expect(notifications.createForUser).not.toHaveBeenCalled();
    });

    it('oculta un comentario con groserías', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open);
      const res = await service.comment('u2', 'p1', {
        body: 'Eres un idiota',
      });
      expect(res.data.inReview).toBe(true);
      expect(prisma.communityComment.create.mock.calls[0][0].data.hidden).toBe(
        true
      );
      expect(notifications.createForUser).not.toHaveBeenCalled();
    });

    it('no comenta una publicación cerrada', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue({
        ...open,
        status: 'RESOLVED',
      });
      await expect(
        service.comment('u2', 'p1', { body: 'hola' })
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('detalle', () => {
    const post = (extra: object = {}) => ({
      id: 'p1',
      type: 'SELL',
      title: 'Vendo',
      body: null,
      priceUsd: null,
      municipality: 'Casacoima',
      parish: null,
      status: 'OPEN',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
      authorId: 'u9',
      allowWhatsapp: true,
      reviewReason: null,
      author: {
        firstName: 'Luis',
        phone: '04141234567',
        phoneVerifiedAt: new Date(),
      },
      _count: { comments: 0 },
      ...extra,
    });

    it('solo el autor ve cuándo vence y si puede renovarla', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(post());
      const mine = await service.detail('p1', { id: 'u9' });
      expect(mine.data.expiresAt).toBeInstanceOf(Date);
      expect(mine.data.canRenew).toBe(true);
      const other = await service.detail('p1', { id: 'u2' });
      expect(other.data.expiresAt).toBeNull();
      expect(other.data.canRenew).toBe(false);
    });

    it('oculta el WhatsApp a quien no tiene sesión', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(post());
      const res = await service.detail('p1', null);
      expect(res.data.whatsapp).toBeNull();
    });

    it('con sesión devuelve el WhatsApp solo si el autor lo permitió', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(post());
      expect((await service.detail('p1', { id: 'u2' })).data.whatsapp).toBe(
        '584141234567'
      );
      prisma.communityPost.findUnique.mockResolvedValue(
        post({ allowWhatsapp: false })
      );
      expect(
        (await service.detail('p1', { id: 'u2' })).data.whatsapp
      ).toBeNull();
    });

    it('una publicación en revisión solo la ve su autor o un administrador', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(
        post({ status: 'REVIEW', reviewReason: 'posible tema político' })
      );
      await expect(service.detail('p1', null)).rejects.toBeInstanceOf(
        NotFoundException
      );
      await expect(service.detail('p1', { id: 'u2' })).rejects.toBeInstanceOf(
        NotFoundException
      );
      expect((await service.detail('p1', { id: 'u9' })).data.reviewReason).toBe(
        'posible tema político'
      );
      expect(
        (await service.detail('p1', { id: 'a1', role: 'ADMIN' })).data.id
      ).toBe('p1');
    });
  });

  describe('moderación', () => {
    it('retirar notifica al autor y deja auditoría', async () => {
      const { service, prisma, notifications, audit } = build();
      prisma.communityPost.findUnique.mockResolvedValue({
        id: 'p1',
        status: 'REVIEW',
        authorId: 'u9',
        title: 'X',
      });
      await service.moderatePost('a1', 'p1', 'REMOVE', 'política');
      expect(prisma.communityPost.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: { status: 'REMOVED', reviewReason: 'política' },
      });
      expect(audit.log).toHaveBeenCalled();
      await Promise.resolve();
      await Promise.resolve();
      expect(notifications.createForUser).toHaveBeenCalled();
    });

    it('aprobar vuelve a abrir y limpia los reportes', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue({
        id: 'p1',
        status: 'REVIEW',
        authorId: 'u9',
        title: 'X',
      });
      await service.moderatePost('a1', 'p1', 'APPROVE');
      expect(prisma.communityPost.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: { status: 'OPEN', reviewReason: null },
      });
      expect(prisma.communityReport.deleteMany).toHaveBeenCalledWith({
        where: { postId: 'p1' },
      });
    });

    it('al aprobar lo que estaba en revisión avisa a las alertas; aprobar algo ya abierto no', async () => {
      const { service, prisma, alerts } = build();
      const base = {
        id: 'p1',
        authorId: 'u9',
        title: 'Vendo bici',
        body: null,
        municipality: 'Casacoima',
      };
      prisma.communityPost.findUnique.mockResolvedValue({
        ...base,
        status: 'REVIEW',
      });
      await service.moderatePost('a1', 'p1', 'APPROVE');
      expect(alerts.notifyNewPost).toHaveBeenCalledTimes(1);
      prisma.communityPost.findUnique.mockResolvedValue({
        ...base,
        status: 'OPEN',
      });
      await service.moderatePost('a1', 'p1', 'APPROVE');
      expect(alerts.notifyNewPost).toHaveBeenCalledTimes(1);
    });
  });

  describe('vecino útil', () => {
    const comment = (extra: object = {}) => ({
      id: 'c1',
      authorId: 'u2',
      helpful: false,
      hidden: false,
      post: { id: 'p1', authorId: 'u1', title: 'Necesito' },
      ...extra,
    });

    it('solo quien publicó puede marcar «me ayudó»', async () => {
      const { service, prisma } = build();
      prisma.communityComment.findUnique.mockResolvedValue(comment());
      await expect(service.setHelpful('u3', 'c1', true)).rejects.toBeInstanceOf(
        ForbiddenException
      );
    });

    it('no se puede marcar la propia respuesta', async () => {
      const { service, prisma } = build();
      prisma.communityComment.findUnique.mockResolvedValue(
        comment({ authorId: 'u1' })
      );
      await expect(service.setHelpful('u1', 'c1', true)).rejects.toBeInstanceOf(
        BadRequestException
      );
    });

    it('marca, agradece al vecino y es idempotente', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityComment.findUnique.mockResolvedValue(comment());
      await service.setHelpful('u1', 'c1', true);
      expect(prisma.communityComment.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { helpful: true },
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'u2',
        expect.objectContaining({ title: '¡Tu respuesta ayudó!' }),
        { telegram: true }
      );
      prisma.communityComment.update.mockClear();
      prisma.communityComment.findUnique.mockResolvedValue(
        comment({ helpful: true })
      );
      await service.setHelpful('u1', 'c1', true);
      expect(prisma.communityComment.update).not.toHaveBeenCalled();
    });
  });

  describe('seguir vecinos', () => {
    it('no te puedes seguir a ti mismo', async () => {
      const { service } = build();
      await expect(service.follow('u1', 'u1')).rejects.toBeInstanceOf(
        BadRequestException
      );
    });

    it('sigue a un vecino activo y no falla si ya lo seguías', async () => {
      const { service, prisma } = build();
      prisma.user.findUnique.mockResolvedValue({ id: 'u2', isActive: true });
      await expect(service.follow('u1', 'u2')).resolves.toEqual({
        data: { following: true },
      });
      prisma.communityFollow.create.mockRejectedValue({ code: 'P2002' });
      await expect(service.follow('u1', 'u2')).resolves.toEqual({
        data: { following: true },
      });
    });

    it('respeta el tope de vecinos seguidos', async () => {
      const { service, prisma } = build();
      prisma.user.findUnique.mockResolvedValue({ id: 'u2', isActive: true });
      prisma.communityFollow.count.mockResolvedValue(100);
      await expect(service.follow('u1', 'u2')).rejects.toBeInstanceOf(
        BadRequestException
      );
    });

    it('avisa a los seguidores cuando publica (y no si queda en revisión)', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityFollow.findMany.mockResolvedValue([
        { followerId: 'f1' },
        { followerId: 'f2' },
      ]);
      await service.create('u1', NEED);
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).toHaveBeenCalledTimes(2);
      notifications.createForUser.mockClear();
      await service.create('u1', {
        type: 'NOTICE',
        title: 'Reunión del partido político',
      });
      await new Promise((r) => setImmediate(r));
      expect(notifications.createForUser).not.toHaveBeenCalled();
    });
  });

  describe('perfil del vecino', () => {
    it('muestra solo el primer nombre y la insignia', async () => {
      const { service, prisma } = build();
      prisma.user.findUnique.mockResolvedValue({
        id: 'u2',
        firstName: 'María José',
        municipality: 'Casacoima',
        parish: null,
        createdAt: new Date('2026-01-01'),
        isActive: true,
      });
      prisma.communityComment.groupBy.mockResolvedValue([
        { authorId: 'u2', _count: { _all: 4 } },
      ]);
      const res = await service.neighbor('u2', { id: 'u1' });
      expect(res.data).toMatchObject({
        name: 'María',
        helpfulCount: 4,
        tier: 'USEFUL',
        isMe: false,
        following: false,
      });
      expect(JSON.stringify(res.data)).not.toMatch(/lastName|email|phone/i);
    });

    it('un usuario inactivo no existe para la red', async () => {
      const { service, prisma } = build();
      prisma.user.findUnique.mockResolvedValue({ id: 'u2', isActive: false });
      await expect(service.neighbor('u2', null)).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });

  describe('capitanes de zona', () => {
    const zona = [{ municipality: 'Casacoima', parish: '' }];
    const enRevision = {
      id: 'p9',
      status: 'REVIEW',
      authorId: 'otro',
      title: 'x',
      photos: [],
      municipality: 'Casacoima',
      parish: 'El Triunfo',
    };

    it('quien no es capitán no entra a la cola', async () => {
      const { service } = build();
      await expect(service.captainQueue('u1')).rejects.toBeInstanceOf(
        ForbiddenException
      );
    });

    it('la cola del capitán filtra por su zona y oculta el apellido', async () => {
      const { service, prisma } = build();
      prisma.communityCaptain.findMany.mockResolvedValue(zona);
      prisma.communityPost.findMany.mockResolvedValue([
        {
          id: 'p9',
          type: 'NEED',
          title: 't',
          body: null,
          municipality: 'Casacoima',
          createdAt: new Date(),
          reviewReason: 'enlace',
          author: { firstName: 'Luis', lastName: 'Pérez' },
          _count: { reports: 0 },
        },
      ]);
      const r = await service.captainQueue('cap');
      expect(
        prisma.communityPost.findMany.mock.calls[0][0].where
      ).toMatchObject({
        status: 'REVIEW',
        OR: [{ municipality: 'Casacoima' }],
      });
      expect(r.data.posts[0].authorName).toBe('Luis');
    });

    it('un capitán no decide fuera de su zona (responde como si no existiera)', async () => {
      const { service, prisma } = build();
      prisma.communityCaptain.findMany.mockResolvedValue(zona);
      prisma.communityPost.findUnique.mockResolvedValue({
        ...enRevision,
        municipality: 'Sucre',
      });
      await expect(
        service.captainModeratePost('cap', 'p9', 'REMOVE')
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.communityPost.update).not.toHaveBeenCalled();
    });

    it('un capitán no modera su propio contenido', async () => {
      const { service, prisma } = build();
      prisma.communityCaptain.findMany.mockResolvedValue(zona);
      prisma.communityPost.findUnique.mockResolvedValue({
        ...enRevision,
        authorId: 'cap',
      });
      await expect(
        service.captainModeratePost('cap', 'p9', 'APPROVE')
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('un capitán solo decide sobre lo que está en revisión', async () => {
      const { service, prisma } = build();
      prisma.communityCaptain.findMany.mockResolvedValue(zona);
      prisma.communityPost.findUnique.mockResolvedValue({
        ...enRevision,
        status: 'OPEN',
      });
      await expect(
        service.captainModeratePost('cap', 'p9', 'REMOVE')
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('aprueba lo de su zona y queda en la auditoría como acción de capitán', async () => {
      const { service, prisma, audit } = build();
      prisma.communityCaptain.findMany.mockResolvedValue(zona);
      prisma.communityPost.findUnique.mockResolvedValue(enRevision);
      await service.captainModeratePost('cap', 'p9', 'APPROVE');
      expect(prisma.communityPost.update).toHaveBeenCalled();
      expect(audit.log.mock.calls[0][0].details).toMatchObject({
        byCaptain: true,
      });
    });

    it('un comentario oculto ajeno de su zona se puede aprobar; uno propio no', async () => {
      const { service, prisma } = build();
      prisma.communityCaptain.findMany.mockResolvedValue(zona);
      prisma.communityComment.findUnique.mockResolvedValue({
        id: 'c9',
        authorId: 'otro',
        hidden: true,
        post: { municipality: 'Casacoima', parish: null },
      });
      await expect(
        service.captainModerateComment('cap', 'c9', 'APPROVE')
      ).resolves.toBeDefined();
      prisma.communityComment.findUnique.mockResolvedValue({
        id: 'c9',
        authorId: 'cap',
        hidden: true,
        post: { municipality: 'Casacoima', parish: null },
      });
      await expect(
        service.captainModerateComment('cap', 'c9', 'APPROVE')
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('al quedar algo en revisión avisa a los capitanes de esa zona', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityCaptain.findMany.mockResolvedValue([{ userId: 'cap' }]);
      await service.create('u1', {
        type: 'NEED',
        title: 'Escríbeme a https://spam.example',
      } as any);
      await new Promise((r) => setImmediate(r));
      expect(prisma.communityCaptain.findMany.mock.calls[0][0].where).toEqual({
        municipality: 'Casacoima',
        parish: { in: ['', 'El Triunfo'] },
      });
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'cap',
        expect.objectContaining({ link: '/nexo/capitan' }),
        { telegram: true }
      );
    });

    it('la administración no designa a quien no tiene teléfono verificado', async () => {
      const { service, prisma } = build();
      prisma.user.findUnique.mockResolvedValue({
        id: 'u2',
        isActive: true,
        phoneVerifiedAt: null,
      });
      await expect(
        service.addCaptain('admin', {
          email: 'a@b.com',
          municipality: 'Casacoima',
        })
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('designa, audita y evita duplicados', async () => {
      const { service, prisma, audit } = build();
      prisma.user.findUnique.mockResolvedValue({
        id: 'u2',
        isActive: true,
        phoneVerifiedAt: new Date(),
      });
      await service.addCaptain('admin', {
        email: 'A@B.com',
        municipality: 'Casacoima',
      });
      expect(prisma.user.findUnique.mock.calls[0][0].where).toEqual({
        email: 'a@b.com',
      });
      expect(
        prisma.communityCaptain.create.mock.calls[0][0].data
      ).toMatchObject({
        userId: 'u2',
        municipality: 'Casacoima',
        parish: '',
      });
      expect(audit.log).toHaveBeenCalled();
      prisma.communityCaptain.create.mockRejectedValue({ code: 'P2002' });
      await expect(
        service.addCaptain('admin', {
          email: 'a@b.com',
          municipality: 'Casacoima',
        })
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('métricas del piloto', () => {
    const t0 = new Date('2026-12-20T10:00:00Z');
    it('calcula tasa de respuesta, mediana y recurrencia sin contar auto-respuestas', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findMany.mockResolvedValue([
        { id: 'a', type: 'NEED', authorId: 'u1', createdAt: t0 },
        { id: 'b', type: 'NEED', authorId: 'u2', createdAt: t0 },
        { id: 'c', type: 'OFFER', authorId: 'u1', createdAt: t0 },
      ]);
      prisma.communityComment.findMany.mockResolvedValue([
        // u1 se responde a sí mismo: no cuenta
        {
          postId: 'a',
          authorId: 'u1',
          createdAt: new Date(t0.getTime() + 60_000),
        },
        {
          postId: 'b',
          authorId: 'u3',
          createdAt: new Date(t0.getTime() + 30 * 60_000),
        },
      ]);
      prisma.communityReport.count.mockResolvedValue(1);
      prisma.communityComment.count.mockResolvedValue(2);
      prisma.communityPost.count.mockResolvedValue(0);
      const { data } = await service.metrics(28);
      expect(data).toMatchObject({
        posts: 3,
        needPosts: 2,
        needAnswered: 1,
        answerRate: 50,
        medianFirstReplyMin: 30,
        authors: 2,
        repeatAuthors: 1,
        repeatRate: 50,
        reports: 1,
        helpfulMarks: 2,
      });
      expect(data.reportsPer100Posts).toBeCloseTo(33.3, 1);
    });

    it('acota la ventana entre 7 y 90 días y no falla sin datos', async () => {
      const { service } = build();
      expect((await service.metrics(1)).data.windowDays).toBe(7);
      expect((await service.metrics(999)).data.windowDays).toBe(90);
      const { data } = await service.metrics();
      expect(data).toMatchObject({ posts: 0, answerRate: 0, repeatRate: 0 });
    });
  });

  describe('enlace a VTP', () => {
    it('hoy devuelve el enlace guardado si es https y null si no lo es', async () => {
      const { service, prisma } = build();
      prisma.platformSetting.findUnique.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.key === 'community.vtpUrl'
            ? { value: 'https://vtp.example.com/' }
            : { value: true }
        )
      );
      prisma.stockNotice = { findMany: jest.fn().mockResolvedValue([]) };
      prisma.preorderLot = { findMany: jest.fn().mockResolvedValue([]) };
      const r: any = await service.today('Casacoima');
      expect(r.vtpUrl).toBe('https://vtp.example.com/');

      const b = build();
      b.prisma.platformSetting.findUnique.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where.key === 'community.vtpUrl'
            ? { value: 'javascript:alert(1)' }
            : { value: true }
        )
      );
      b.prisma.stockNotice = { findMany: jest.fn().mockResolvedValue([]) };
      b.prisma.preorderLot = { findMany: jest.fn().mockResolvedValue([]) };
      expect(((await b.service.today('Casacoima')) as any).vtpUrl).toBeNull();
    });
  });

  describe('«Se busca»', () => {
    const old = new Date(Date.now() - 49 * 3_600_000);
    const fresh = new Date(Date.now() - 5 * 3_600_000);
    const row = (over: any = {}) => ({
      id: 'p1',
      type: 'NEED',
      title: 't',
      body: null,
      priceUsd: null,
      municipality: 'C',
      parish: null,
      status: 'OPEN',
      photos: [],
      createdAt: old,
      author: { firstName: 'Ana' },
      _count: { comments: 0, interests: 0 },
      ...over,
    });

    it('marca como «se busca» el pedido de más de 48 h sin respuestas', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findMany.mockResolvedValue([
        row(),
        row({ id: 'p2', createdAt: fresh }),
        row({ id: 'p3', _count: { comments: 2, interests: 0 } }),
        row({ id: 'p4', type: 'OFFER' }),
      ]);
      const res = await service.feed({});
      expect(res.data.map((p: any) => p.seeking)).toEqual([
        true,
        false,
        false,
        false,
      ]);
    });

    it('el filtro pide pedidos viejos sin respuestas visibles', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findMany.mockResolvedValue([]);
      await service.feed({ seeking: true, type: 'SELL' as any });
      const where = prisma.communityPost.findMany.mock.calls[0][0].where;
      expect(where.type).toBe('NEED');
      expect(where.comments).toEqual({ none: { hidden: false } });
      expect(where.createdAt.lte.getTime()).toBeLessThan(
        Date.now() - 47 * 3_600_000
      );
    });
  });

  describe('buscar en el feed', () => {
    it('cada palabra debe estar en el título o el detalle, con o sin tilde', async () => {
      const { service, prisma } = build();
      await service.feed({ municipality: 'Casacoima', q: 'cilindro gas' });
      const where = prisma.communityPost.findMany.mock.calls[0][0].where;
      expect(where.AND).toHaveLength(2);
      const flat = JSON.stringify(where.AND[0]);
      expect(flat).toContain('"title"');
      expect(flat).toContain('"body"');
      expect(flat).toContain('insensitive');
      const tilde = JSON.stringify(
        await (async () => {
          await service.feed({ q: 'reparación' });
          return prisma.communityPost.findMany.mock.calls[1][0].where.AND;
        })()
      );
      expect(tilde).toContain('reparacion');
      expect(tilde).toContain('reparación');
    });

    it('sin texto no agrega condiciones de búsqueda', async () => {
      const { service, prisma } = build();
      await service.feed({ q: '  ' });
      expect(
        prisma.communityPost.findMany.mock.calls[0][0].where.AND
      ).toBeUndefined();
    });
  });

  describe('cerrar con agradecimiento', () => {
    const OWN = {
      id: 'p1',
      authorId: 'u1',
      status: 'OPEN',
      title: 'Necesito plomero',
    };
    const flush = () => new Promise((r) => setImmediate(r));

    it('sin agradecer se cierra igual que siempre', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(OWN);
      const res = await service.resolve('u1', 'p1');
      expect(res.data).toEqual({ id: 'p1', status: 'RESOLVED', thanked: 0 });
      expect(prisma.communityComment.findMany).not.toHaveBeenCalled();
      expect(notifications.createForUser).not.toHaveBeenCalled();
    });

    it('marca «me ayudó» y avisa una vez a cada vecino que ayudó', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(OWN);
      prisma.communityComment.findMany.mockResolvedValue([
        { id: 'c1', authorId: 'u2', helpful: false },
        { id: 'c2', authorId: 'u2', helpful: false },
        { id: 'c3', authorId: 'u3', helpful: true },
      ]);
      const res = await service.resolve('u1', 'p1', ['c1', 'c2', 'c3', 'c1']);
      await flush();
      expect(prisma.communityComment.findMany.mock.calls[0][0].where).toEqual({
        id: { in: ['c1', 'c2', 'c3'] },
        postId: 'p1',
        hidden: false,
        authorId: { not: 'u1' },
      });
      expect(prisma.communityComment.update).not.toHaveBeenCalled();
      expect(res.data.thanked).toBe(2);
      // c3 ya estaba marcada: no se vuelve a marcar ni a avisar a su autor
      expect(notifications.createForUser).toHaveBeenCalledTimes(1);
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'u2',
        expect.objectContaining({
          title: '¡Te dieron las gracias!',
          link: '/nexo/p1',
        }),
        expect.anything()
      );
    });

    it('si alguna respuesta no corresponde, no cierra nada', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(OWN);
      prisma.communityComment.findMany.mockResolvedValue([]);
      await expect(
        service.resolve('u1', 'p1', ['ajeno'])
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.communityPost.update).not.toHaveBeenCalled();
    });

    it('solo su autor la cierra y no se cierra lo retirado', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue({
        ...OWN,
        authorId: 'otro',
      });
      await expect(service.resolve('u1', 'p1')).rejects.toBeInstanceOf(
        ForbiddenException
      );
      prisma.communityPost.findUnique.mockResolvedValue({
        ...OWN,
        status: 'REMOVED',
      });
      await expect(service.resolve('u1', 'p1')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });

    it('un fallo al avisar no rompe el cierre', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(OWN);
      prisma.communityComment.findMany.mockResolvedValue([
        { id: 'c1', authorId: 'u2', helpful: false },
      ]);
      notifications.createForUser.mockRejectedValue(new Error('caído'));
      await expect(service.resolve('u1', 'p1', ['c1'])).resolves.toBeDefined();
      await flush();
    });
  });

  describe('yo también', () => {
    const flush = () => new Promise((r) => setImmediate(r));
    const open = (over: any = {}) => ({
      id: 'p1',
      authorId: 'autor',
      type: 'NEED',
      status: 'OPEN',
      title: 'Necesito plomero',
      expiresAt: new Date(Date.now() + 86_400_000),
      ...over,
    });

    it('suma el interés y avisa al autor en el primer hito', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open());
      const res = await service.setInterest('u2', 'p1', true);
      await flush();
      expect(prisma.communityPostInterest.createMany).toHaveBeenCalledWith({
        data: [{ postId: 'p1', userId: 'u2' }],
        skipDuplicates: true,
      });
      expect(res.data).toEqual({ interested: true, count: 1 });
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'autor',
        expect.objectContaining({
          link: '/nexo/p1',
          message: expect.stringContaining('1 vecino dijo'),
        })
      );
    });

    it('solo avisa en hitos: ni entre medio ni al repetir', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open());
      prisma.communityPostInterest.count.mockResolvedValue(3);
      await service.setInterest('u2', 'p1', true);
      prisma.communityPostInterest.count.mockResolvedValue(5);
      prisma.communityPostInterest.createMany.mockResolvedValue({ count: 0 });
      await service.setInterest('u2', 'p1', true);
      await flush();
      expect(notifications.createForUser).not.toHaveBeenCalled();
      prisma.communityPostInterest.createMany.mockResolvedValue({ count: 1 });
      await service.setInterest('u3', 'p1', true);
      await flush();
      expect(notifications.createForUser).toHaveBeenCalledTimes(1);
    });

    it('sumar, quitar y volver a sumar no repite el aviso del mismo hito', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open());
      prisma.notification.findFirst.mockResolvedValue({ id: 'ya' });
      await service.setInterest('u2', 'p1', true);
      await flush();
      expect(notifications.createForUser).not.toHaveBeenCalled();
    });

    it('quitarlo borra y no avisa', async () => {
      const { service, prisma, notifications } = build();
      prisma.communityPost.findUnique.mockResolvedValue(open());
      prisma.communityPostInterest.count.mockResolvedValue(0);
      const res = await service.setInterest('u2', 'p1', false);
      await flush();
      expect(prisma.communityPostInterest.deleteMany).toHaveBeenCalledWith({
        where: { postId: 'p1', userId: 'u2' },
      });
      expect(res.data).toEqual({ interested: false, count: 0 });
      expect(notifications.createForUser).not.toHaveBeenCalled();
    });

    it('no en lo propio, ni en otros tipos, ni en lo cerrado o vencido', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(
        open({ authorId: 'u2' })
      );
      await expect(
        service.setInterest('u2', 'p1', true)
      ).rejects.toBeInstanceOf(BadRequestException);
      prisma.communityPost.findUnique.mockResolvedValue(open({ type: 'SELL' }));
      await expect(
        service.setInterest('u2', 'p1', true)
      ).rejects.toBeInstanceOf(BadRequestException);
      prisma.communityPost.findUnique.mockResolvedValue(
        open({ status: 'RESOLVED' })
      );
      await expect(
        service.setInterest('u2', 'p1', true)
      ).rejects.toBeInstanceOf(NotFoundException);
      prisma.communityPost.findUnique.mockResolvedValue(
        open({ expiresAt: new Date(Date.now() - 1000) })
      );
      await expect(
        service.setInterest('u2', 'p1', true)
      ).rejects.toBeInstanceOf(NotFoundException);
      prisma.communityPost.findUnique.mockResolvedValue(null);
      await expect(
        service.setInterest('u2', 'p1', true)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.communityPostInterest.createMany).not.toHaveBeenCalled();
    });

    it('con Nexo apagado no suma', async () => {
      const { service } = build({ enabled: false });
      await expect(
        service.setInterest('u2', 'p1', true)
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('el detalle dice si ya dijiste «yo también» y cuántos fueron', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue({
        id: 'p1',
        type: 'NEED',
        title: 't',
        body: null,
        priceUsd: null,
        municipality: 'C',
        parish: null,
        status: 'OPEN',
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 86_400_000),
        authorId: 'autor',
        allowWhatsapp: true,
        reviewReason: null,
        photos: [],
        author: { firstName: 'Ana', phone: null, phoneVerifiedAt: null },
        _count: { comments: 0, interests: 4 },
      });
      prisma.communityPostInterest.findUnique.mockResolvedValue({ id: 'i1' });
      const mine = await service.detail('p1', { id: 'u2' });
      expect(mine.data).toMatchObject({ interested: true, interestCount: 4 });
      const anon = await service.detail('p1', null);
      expect(anon.data.interested).toBe(false);
    });
  });

  describe('renovar', () => {
    const inDays = (d: number) => new Date(Date.now() + d * 86_400_000);
    const own = (over: any = {}) => ({
      id: 'p1',
      authorId: 'u1',
      type: 'NEED',
      status: 'OPEN',
      expiresAt: inDays(1),
      ...over,
    });

    it('extiende por el período completo de su tipo', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(own());
      const res = await service.renew('u1', 'p1');
      const days = (res.data.expiresAt.getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(13.9);
      expect(days).toBeLessThan(14.1);
      expect(prisma.communityPost.update).toHaveBeenCalledWith({
        where: { id: 'p1' },
        data: { expiresAt: res.data.expiresAt },
      });
    });

    it('también una que venció hace poco', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(
        own({ expiresAt: inDays(-5) })
      );
      await expect(service.renew('u1', 'p1')).resolves.toBeDefined();
    });

    it('no si todavía le queda tiempo, ni si venció hace mucho', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(
        own({ expiresAt: inDays(10) })
      );
      await expect(service.renew('u1', 'p1')).rejects.toThrow(
        /Todavía le queda tiempo/
      );
      prisma.communityPost.findUnique.mockResolvedValue(
        own({ expiresAt: inDays(-30) })
      );
      await expect(service.renew('u1', 'p1')).rejects.toThrow(
        /venció hace mucho/
      );
      expect(prisma.communityPost.update).not.toHaveBeenCalled();
    });

    it('solo el autor, y solo si sigue activa', async () => {
      const { service, prisma } = build();
      prisma.communityPost.findUnique.mockResolvedValue(
        own({ authorId: 'otro' })
      );
      await expect(service.renew('u1', 'p1')).rejects.toBeInstanceOf(
        ForbiddenException
      );
      for (const status of ['REVIEW', 'RESOLVED', 'REMOVED']) {
        prisma.communityPost.findUnique.mockResolvedValue(own({ status }));
        await expect(service.renew('u1', 'p1')).rejects.toBeInstanceOf(
          BadRequestException
        );
      }
      prisma.communityPost.findUnique.mockResolvedValue(null);
      await expect(service.renew('u1', 'p1')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });

    it('con Nexo apagado no renueva', async () => {
      const { service } = build({ enabled: false });
      await expect(service.renew('u1', 'p1')).rejects.toBeInstanceOf(
        ForbiddenException
      );
    });
  });

  it('mis publicaciones traen cuándo vencen y si se pueden renovar', async () => {
    const { service, prisma } = build();
    const soon = new Date(Date.now() + 86_400_000);
    prisma.communityPost.findMany.mockResolvedValue([
      {
        id: 'a',
        type: 'NEED',
        title: 't',
        body: null,
        priceUsd: null,
        municipality: 'C',
        parish: null,
        status: 'OPEN',
        photos: [],
        createdAt: new Date(),
        author: { firstName: 'Ana' },
        _count: { comments: 0 },
        reviewReason: null,
        expiresAt: soon,
      },
      {
        id: 'b',
        type: 'NEED',
        title: 't',
        body: null,
        priceUsd: null,
        municipality: 'C',
        parish: null,
        status: 'RESOLVED',
        photos: [],
        createdAt: new Date(),
        author: { firstName: 'Ana' },
        _count: { comments: 0 },
        reviewReason: null,
        expiresAt: soon,
      },
    ]);
    const { data } = await service.mine('u1');
    expect(data[0]).toMatchObject({ expiresAt: soon, canRenew: true });
    expect(data[1].canRenew).toBe(false);
  });
});
