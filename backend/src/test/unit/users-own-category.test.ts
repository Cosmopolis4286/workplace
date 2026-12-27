import { BadRequestException } from '@nestjs/common';
import { UsersService } from '../../domains/identity-access/users/users.service';

function setup(current = { categoryId: 'cat-a', subcategoryId: 'sub-a1' }) {
  const prisma: any = {
    user: {
      findUnique: jest.fn().mockResolvedValue(current),
      update: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          id: 'u1',
          password: 'x',
          twoFactorSecret: null,
          authVersion: 1,
          commerce: null,
          ...data,
        })
      ),
      findUniqueOrThrow: jest.fn(),
    },
    userCategory: {
      findUnique: jest
        .fn()
        .mockImplementation(({ where }) =>
          Promise.resolve(['cat-a', 'cat-b'].includes(where.id) ? where : null)
        ),
    },
    userSubcategory: {
      findUnique: jest.fn().mockImplementation(({ where }) =>
        Promise.resolve(
          {
            'sub-a1': { categoryId: 'cat-a' },
            'sub-b1': { categoryId: 'cat-b' },
          }[where.id as string] ?? null
        )
      ),
    },
    $transaction: jest.fn((fn: any) => fn(prisma)),
  };
  const redis: any = { del: jest.fn().mockResolvedValue(undefined) };
  const service = new UsersService(
    prisma,
    redis,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    { ensureForUser: jest.fn().mockResolvedValue(null) } as any,
    {} as any
  );
  return { service, prisma };
}

describe('UsersService.updateOwnProfile — rubro y subrubro coherentes', () => {
  it('un rubro que no existe da error claro (antes, 500 de clave foránea)', async () => {
    const { service, prisma } = setup();
    await expect(
      service.updateOwnProfile('u1', { categoryId: 'inventado' })
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('un subrubro de otro rubro se rechaza', async () => {
    const { service, prisma } = setup();
    await expect(
      service.updateOwnProfile('u1', {
        categoryId: 'cat-a',
        subcategoryId: 'sub-b1',
      })
    ).rejects.toThrow('El subrubro no pertenece al rubro elegido');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('un subrubro inexistente se rechaza', async () => {
    const { service } = setup();
    await expect(
      service.updateOwnProfile('u1', { subcategoryId: 'nada' })
    ).rejects.toThrow(BadRequestException);
  });

  it('al cambiar de rubro sin indicar subrubro, el anterior se quita', async () => {
    const { service, prisma } = setup();
    await service.updateOwnProfile('u1', { categoryId: 'cat-b' });
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      categoryId: 'cat-b',
      subcategoryId: null,
    });
  });

  it('cambiar solo el subrubro dentro del mismo rubro es válido', async () => {
    const { service, prisma } = setup({
      categoryId: 'cat-b',
      subcategoryId: null as any,
    });
    await service.updateOwnProfile('u1', { subcategoryId: 'sub-b1' });
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      categoryId: 'cat-b',
      subcategoryId: 'sub-b1',
    });
  });

  it('rubro y subrubro juntos y coherentes se guardan', async () => {
    const { service, prisma } = setup();
    await service.updateOwnProfile('u1', {
      categoryId: 'cat-b',
      subcategoryId: 'sub-b1',
    });
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      categoryId: 'cat-b',
      subcategoryId: 'sub-b1',
    });
  });

  it('quitar el rubro (null) limpia también el subrubro', async () => {
    const { service, prisma } = setup();
    await service.updateOwnProfile('u1', { categoryId: null });
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      categoryId: null,
      subcategoryId: null,
    });
  });

  it('sin tocar rubro no consulta nada ni cambia datos', async () => {
    const { service, prisma } = setup();
    await service.updateOwnProfile('u1', {});
    expect(prisma.userCategory.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({});
  });
});
