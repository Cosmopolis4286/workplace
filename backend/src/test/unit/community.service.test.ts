import {
  BadRequestException,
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
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((a: any) => Promise.resolve({ id: 'c1', ...a.data })),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    communityReport: {
      create: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(1),
      deleteMany: jest.fn().mockResolvedValue({}),
    },
  };
  const notifications: any = { createForUser: jest.fn().mockResolvedValue({}) };
  const audit: any = { log: jest.fn().mockResolvedValue(undefined) };
  return {
    service: new CommunityService(prisma, notifications, audit),
    prisma,
    notifications,
    audit,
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
      await Promise.resolve();
      await Promise.resolve();
      expect(notifications.createForUser).toHaveBeenCalledWith(
        'u9',
        expect.objectContaining({ link: '/nexo/p1' }),
        { telegram: true }
      );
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
  });
});
