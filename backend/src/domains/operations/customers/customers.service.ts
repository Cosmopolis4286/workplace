import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { toNumber } from '../../../common/money/money';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    private readonly i18n: I18nService
  ) {}

  // ─── Helpers ────────────────────────────────────────────────────────────────

  private async getCommerceId(userId: string): Promise<string> {
    return this.commerceResolver.resolve(userId);
  }

  private async assertOwnership(customerId: string, commerceId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
    });
    if (!customer)
      throw new NotFoundException(this.i18n.t('customers.not_found'));
    if (customer.commerceId !== commerceId)
      throw new ForbiddenException(this.i18n.t('common.errors.access_denied'));
    return customer;
  }

  // "Ana@x.com" y "ana@x.com" son el mismo cliente: la unicidad de la base
  // distingue mayúsculas, así que se compara sin ellas.
  private findByEmail(commerceId: string, email: string) {
    return this.prisma.customer.findFirst({
      where: { commerceId, email: { equals: email, mode: 'insensitive' } },
    });
  }

  // ─── Stats ──────────────────────────────────────────────────────────────────

  async getStats(userId: string) {
    const commerceId = await this.getCommerceId(userId);

    const [total, active, avgResult] = await Promise.all([
      this.prisma.customer.count({ where: { commerceId } }),
      this.prisma.customer.count({ where: { commerceId, isActive: true } }),
      this.prisma.customer.aggregate({
        where: { commerceId, totalOrders: { gt: 0 } },
        _avg: { totalSpent: true },
      }),
    ]);

    return {
      totalClients: total,
      activeClients: active,
      avgSpent: toNumber(avgResult._avg.totalSpent ?? 0),
    };
  }

  // ─── CRUD ───────────────────────────────────────────────────────────────────

  async findAll(userId: string) {
    const commerceId = await this.getCommerceId(userId);
    return this.prisma.customer.findMany({
      where: { commerceId },
      orderBy: [{ segment: 'asc' }, { name: 'asc' }],
    });
  }

  async findOne(userId: string, customerId: string) {
    const commerceId = await this.getCommerceId(userId);
    return this.assertOwnership(customerId, commerceId);
  }

  async create(userId: string, dto: CreateCustomerDto) {
    const commerceId = await this.getCommerceId(userId);

    if (dto.email) {
      dto.email = dto.email.trim();
      const exists = await this.findByEmail(commerceId, dto.email);
      if (exists)
        throw new ConflictException(this.i18n.t('customers.email_taken'));
    }

    return this.prisma.customer.create({
      data: { ...dto, commerceId },
    });
  }

  async update(userId: string, customerId: string, dto: UpdateCustomerDto) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertOwnership(customerId, commerceId);

    if (dto.email) {
      dto.email = dto.email.trim();
      const exists = await this.findByEmail(commerceId, dto.email);
      if (exists && exists.id !== customerId)
        throw new ConflictException(this.i18n.t('customers.email_taken'));
    }

    return this.prisma.customer.update({
      where: { id: customerId },
      data: dto,
    });
  }

  async remove(userId: string, customerId: string) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertOwnership(customerId, commerceId);
    await this.prisma.customer.delete({ where: { id: customerId } });
  }

  async toggleStatus(userId: string, customerId: string) {
    const commerceId = await this.getCommerceId(userId);
    const customer = await this.assertOwnership(customerId, commerceId);
    return this.prisma.customer.update({
      where: { id: customerId },
      data: { isActive: !customer.isActive },
    });
  }
}
