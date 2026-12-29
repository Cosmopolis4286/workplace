import { BadRequestException } from '@nestjs/common';
import { ProfilesService } from '../../domains/identity-access/profiles/profiles.service';

describe('Texto público de reseñas, respuestas y comentarios', () => {
  const prisma: any = {
    review: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    post: { findUnique: jest.fn().mockResolvedValue({ id: 'p1' }) },
    postComment: { create: jest.fn(), count: jest.fn() },
    user: { findUnique: jest.fn() },
  };
  const service = new ProfilesService(prisma, {} as any, {} as any, {} as any);

  beforeEach(() => jest.clearAllMocks());

  it('un comentario con groserías, política, enlaces o teléfono se rechaza antes de guardar', async () => {
    for (const content of [
      'qué mierda de foto',
      'vota por el candidato',
      'mira www.estafa.com',
      'escríbeme al 0414 123 4567',
    ]) {
      await expect(
        service.createComment('p1', 'u1', { content } as any)
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.postComment.create).not.toHaveBeenCalled();
  });

  it('un comentario normal pasa el filtro', async () => {
    prisma.postComment.create.mockResolvedValue({ id: 'c1' });
    prisma.postComment.count.mockResolvedValue(1);
    prisma.post.update = jest.fn();
    await expect(
      service.createComment('p1', 'u1', {
        content: '¡Qué buen trabajo!',
      } as any)
    ).resolves.toBeDefined();
  });

  it('una reseña con groserías se rechaza y no toca la base', async () => {
    await expect(
      service.createReview('u1', {
        targetId: 'u2',
        rating: 1,
        comment: 'son unos hijueputa',
      } as any)
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('la respuesta del negocio a una reseña también se filtra', async () => {
    await expect(
      service.respondToReview('u2', 'r1', { response: 'eres un idiota' } as any)
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.review.findUnique).not.toHaveBeenCalled();
  });
});
