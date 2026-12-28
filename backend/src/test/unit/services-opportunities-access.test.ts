import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ServicesController } from '../../domains/commerce-core/services/services.controller';

// Oportunidades: demanda por categoría para quien ofrece. Un cliente sin
// perfil de negocio ni profesional no la ve; la administración sí.
describe('ServicesController.getOpportunities', () => {
  const servicesService: any = {
    getOpportunities: jest.fn().mockResolvedValue({ data: [] }),
  };
  const capabilities: any = { resolve: jest.fn() };
  const controller = new ServicesController(servicesService, capabilities);
  const none = {
    HAS_COMMERCE: false,
    HAS_BUSINESS_PROFILE: false,
    HAS_PROFESSIONAL_PROFILE: false,
  };

  beforeEach(() => jest.clearAllMocks());

  it('un cliente sin perfil recibe 403 y no se consulta la demanda', async () => {
    capabilities.resolve.mockResolvedValue(none);
    await expect(
      controller.getOpportunities({ id: 'u1', role: Role.NORMAL }, 'Maracay')
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(servicesService.getOpportunities).not.toHaveBeenCalled();
  });

  it.each(['HAS_COMMERCE', 'HAS_BUSINESS_PROFILE', 'HAS_PROFESSIONAL_PROFILE'])(
    'quien tiene %s la ve',
    async (cap) => {
      capabilities.resolve.mockResolvedValue({ ...none, [cap]: true });
      await controller.getOpportunities(
        { id: 'u1', role: Role.PROFESIONAL },
        'Maracay'
      );
      expect(servicesService.getOpportunities).toHaveBeenCalledWith('Maracay');
    }
  );

  it('la administración la ve sin perfil propio', async () => {
    await controller.getOpportunities({ id: 'a1', role: Role.ADMIN });
    expect(capabilities.resolve).not.toHaveBeenCalled();
    expect(servicesService.getOpportunities).toHaveBeenCalled();
  });
});
