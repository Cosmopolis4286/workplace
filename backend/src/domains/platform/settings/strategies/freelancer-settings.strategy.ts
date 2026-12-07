import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import {
  UpdatePaymentSettingsDto,
  UpdateNotificationSettingsDto,
  UpdateModuleSettingsDto,
  UpdateLocationDto,
  UpdateFreelancerProfileDto,
} from '../dto/update-settings.dto';
import { SettingsAccountStrategy } from './settings-account.strategy.interface';

@Injectable()
export class FreelancerSettingsStrategy implements SettingsAccountStrategy {
  constructor(private readonly prisma: PrismaService) {}

  private async getOrCreateFreelancerSettings(userId: string) {
    const existing = await this.prisma.freelancerSettings.findUnique({
      where: { userId },
    });
    if (existing) return existing;
    return this.prisma.freelancerSettings.create({ data: { userId } });
  }

  // `commerce` va poblado si el profesional tiene uno ("opción 2": vende
  // producto según su categoría) — sin esto no podía editar el nombre ni la
  // URL /loja/ de su tienda. Solo lectura: nunca se crea acá.
  async getSettings(userId: string) {
    const [settings, commerce] = await Promise.all([
      this.getOrCreateFreelancerSettings(userId),
      this.prisma.commerce.findUnique({ where: { userId } }),
    ]);
    return { commerce, settings };
  }

  async updateProfessionalName(userId: string, name: string) {
    await this.getOrCreateFreelancerSettings(userId);
    return this.prisma.freelancerSettings.update({
      where: { userId },
      data: { professionalName: name },
    });
  }

  // Mismo criterio que CommerceSettingsStrategy.updateCommerceInfo:
  // socialLinks llega como instancia de SocialLinksDto, Prisma exige un
  // plain object para el campo Json.
  async updateProfileInfo(userId: string, dto: UpdateFreelancerProfileDto) {
    await this.getOrCreateFreelancerSettings(userId);
    const { socialLinks, ...rest } = dto;
    return this.prisma.freelancerSettings.update({
      where: { userId },
      data: {
        ...rest,
        ...(socialLinks !== undefined && { socialLinks: { ...socialLinks } }),
      },
    });
  }

  async updatePaymentSettings(userId: string, dto: UpdatePaymentSettingsDto) {
    // tax/suggestedTip/paymentMethods no existen en FreelancerSettings —
    // se ignoran silenciosamente si un freelancer los envía por error.
    await this.getOrCreateFreelancerSettings(userId);
    return this.prisma.freelancerSettings.update({
      where: { userId },
      data: { currency: dto.currency },
    });
  }

  async updateNotificationSettings(
    userId: string,
    dto: UpdateNotificationSettingsDto
  ) {
    const {
      notifyNewRequests,
      notifyRequestUpdates,
      notifyDailyReports,
      notifyCustomerReviews,
    } = dto;
    await this.getOrCreateFreelancerSettings(userId);
    return this.prisma.freelancerSettings.update({
      where: { userId },
      data: {
        notifyNewRequests,
        notifyRequestUpdates,
        notifyDailyReports,
        notifyCustomerReviews,
      },
    });
  }

  async getModuleSettings(userId: string, availableModules: string[]) {
    const settings = await this.getOrCreateFreelancerSettings(userId);
    return { availableModules, disabledModules: settings.disabledModules };
  }

  async updateModuleSettings(userId: string, dto: UpdateModuleSettingsDto) {
    await this.getOrCreateFreelancerSettings(userId);
    return this.prisma.freelancerSettings.update({
      where: { userId },
      data: { disabledModules: dto.disabledModules },
    });
  }

  async updateLocation(userId: string, dto: UpdateLocationDto) {
    await this.getOrCreateFreelancerSettings(userId);
    return this.prisma.freelancerSettings.update({
      where: { userId },
      data: { latitude: dto.latitude, longitude: dto.longitude },
    });
  }
}
