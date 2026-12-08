import { ProfilesService } from '../../domains/identity-access/profiles/profiles.service';

describe('Listas públicas del perfil (seguidores, reseñas)', () => {
  let service: ProfilesService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      follow: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      review: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue({
          _avg: { rating: null },
          _count: { rating: 0 },
        }),
      },
    };
    service = new ProfilesService(prisma, {} as any, {} as any, {} as any);
    jest
      .spyOn(service as any, 'findSocialUser')
      .mockResolvedValue({ id: 'owner-1' });
  });

  it('seguidores: solo cuentas activas y paginado', async () => {
    await service.getFollowers('ana');
    const args = prisma.follow.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      followingId: 'owner-1',
      follower: { isActive: true },
    });
    expect(args.take).toBe(30);
    expect(args.skip).toBe(0);
  });

  it('seguidos: solo cuentas activas y paginado', async () => {
    await service.getFollowing('ana');
    const args = prisma.follow.findMany.mock.calls[0][0];
    expect(args.where.following).toEqual({ isActive: true });
    expect(args.take).toBe(30);
  });

  it('seguidores: página 2, límite acotado y hasMore', async () => {
    prisma.follow.findMany.mockResolvedValue([
      { follower: { id: 'u1' } },
      { follower: { id: 'u2' } },
    ]);
    prisma.follow.count.mockResolvedValue(10);
    const res = await service.getFollowers('ana', 2, 100000);
    const args = prisma.follow.findMany.mock.calls[0][0];
    expect(args.take).toBe(100);
    expect(args.skip).toBe(100);
    expect(res.hasMore).toBe(false);
    const res2 = await service.getFollowers('ana', 1, 2);
    expect(res2.hasMore).toBe(true);
    expect(res2.data).toEqual([{ id: 'u1' }, { id: 'u2' }]);
  });

  it('reseñas: page negativo o limit enorme se normalizan', async () => {
    await service.getReviews('ana', -5, 100000);
    const args = prisma.review.findMany.mock.calls[0][0];
    expect(args.skip).toBe(0);
    expect(args.take).toBe(50);
  });

  it('reseñas: devuelve el desglose por estrellas de todas las reseñas', async () => {
    prisma.review.groupBy.mockResolvedValue([
      { rating: 5, _count: { _all: 7 } },
      { rating: 2, _count: { _all: 1 } },
    ]);
    const res = await service.getReviews('ana', 1, 10);
    expect(res.distribution).toEqual({
      '1': 0,
      '2': 1,
      '3': 0,
      '4': 0,
      '5': 7,
    });
  });
});
