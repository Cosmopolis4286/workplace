import { ProfilesService } from '../../domains/identity-access/profiles/profiles.service';

describe('Listas públicas del perfil (seguidores, reseñas)', () => {
  let service: ProfilesService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      follow: { findMany: jest.fn().mockResolvedValue([]) },
      review: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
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

  it('seguidores: solo cuentas activas y con tope', async () => {
    await service.getFollowers('ana');
    const args = prisma.follow.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      followingId: 'owner-1',
      follower: { isActive: true },
    });
    expect(args.take).toBe(200);
  });

  it('seguidos: solo cuentas activas y con tope', async () => {
    await service.getFollowing('ana');
    const args = prisma.follow.findMany.mock.calls[0][0];
    expect(args.where.following).toEqual({ isActive: true });
    expect(args.take).toBe(200);
  });

  it('reseñas: page negativo o limit enorme se normalizan', async () => {
    await service.getReviews('ana', -5, 100000);
    const args = prisma.review.findMany.mock.calls[0][0];
    expect(args.skip).toBe(0);
    expect(args.take).toBe(50);
  });
});
