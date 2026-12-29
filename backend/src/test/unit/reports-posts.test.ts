import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ReportsService } from '../../domains/engagement/reports/reports.service';

describe('ReportsService — publicaciones y comentarios', () => {
  let prisma: any;
  let service: ReportsService;

  beforeEach(() => {
    prisma = {
      post: {
        findUnique: jest.fn().mockResolvedValue({ userId: 'autor' }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      postComment: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ userId: 'autor', postId: 'p1' }),
        delete: jest.fn(),
        count: jest.fn().mockResolvedValue(2),
      },
      report: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        update: jest.fn().mockImplementation(({ data }) => data),
        create: jest
          .fn()
          .mockImplementation(({ data }) => ({ id: 'r1', ...data })),
      },
    };
    service = new ReportsService(
      prisma,
      { notifyReportFiled: jest.fn().mockResolvedValue(null) } as any,
      {} as any
    );
  });

  it('cualquiera reporta una publicación o un comentario ajenos', async () => {
    const a = await service.create('otro', {
      entityType: 'POST',
      entityId: 'p1',
      reason: 'Contenido ofensivo',
    });
    const b = await service.create('otro', {
      entityType: 'POST_COMMENT',
      entityId: 'c1',
      reason: 'Insultos',
    });
    expect(a.entityType).toBe('POST');
    expect(b.entityType).toBe('POST_COMMENT');
  });

  it('no se reporta lo propio ni lo que no existe', async () => {
    await expect(
      service.create('autor', {
        entityType: 'POST',
        entityId: 'p1',
        reason: 'x',
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
    prisma.postComment.findUnique.mockResolvedValue(null);
    await expect(
      service.create('otro', {
        entityType: 'POST_COMMENT',
        entityId: 'c1',
        reason: 'x',
      })
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('resolver la denuncia de una publicación la elimina', async () => {
    prisma.report.findUnique.mockResolvedValue({
      entityType: 'POST',
      entityId: 'p1',
    });
    await service.moderate('r1', { status: 'RESOLVED' } as any);
    expect(prisma.post.deleteMany).toHaveBeenCalledWith({
      where: { id: 'p1' },
    });
  });

  it('resolver la de un comentario lo borra y recalcula el contador', async () => {
    prisma.report.findUnique.mockResolvedValue({
      entityType: 'POST_COMMENT',
      entityId: 'c1',
    });
    await service.moderate('r1', { status: 'RESOLVED' } as any);
    expect(prisma.postComment.delete).toHaveBeenCalledWith({
      where: { id: 'c1' },
    });
    expect(prisma.post.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { commentsCount: 2 },
    });
  });

  it('descartar la denuncia no borra nada', async () => {
    prisma.report.findUnique.mockResolvedValue({
      entityType: 'POST',
      entityId: 'p1',
    });
    await service.moderate('r1', { status: 'DISMISSED' } as any);
    expect(prisma.post.deleteMany).not.toHaveBeenCalled();
  });
});
