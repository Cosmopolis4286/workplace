import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { KycStatus, RideDriverProfileStatus, RideStatus } from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { NotificationsService } from '../../../engagement/notifications/notifications.service';
import {
  ReviewRideDriverProfileDto,
  SubmitRideDriverProfileDto,
} from './ride-driver-profile.dto';

/**
 * Habilitación de conductores de corridas y envíos. Antes `corridas:manage`
 * venía con cualquier perfil profesional (un plomero podía aceptar
 * pasajeros) sin verificar vehículo ni licencia. Ahora el conductor declara
 * su vehículo y licencia, un admin lo aprueba, y solo así puede aceptar.
 */
@Injectable()
export class RideDriverProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  getMine(userId: string) {
    return this.prisma.rideDriverProfile.findUnique({ where: { userId } });
  }

  async submit(userId: string, dto: SubmitRideDriverProfileDto) {
    const existing = await this.getMine(userId);
    if (existing?.status === RideDriverProfileStatus.PENDING) {
      throw new ConflictException('Tu solicitud ya está en revisión');
    }
    // Cambiar de vehículo con una corrida en marcha dejaría al pasajero con
    // un conductor que ya no coincide con lo aprobado.
    const onTrip = await this.prisma.ride.findFirst({
      where: {
        driverId: userId,
        status: { in: [RideStatus.ACCEPTED, RideStatus.IN_PROGRESS] },
      },
      select: { id: true },
    });
    if (onTrip) {
      throw new ConflictException(
        'Termina tu corrida en curso antes de cambiar tu vehículo o licencia'
      );
    }
    const vehiclePlate = dto.vehiclePlate.toUpperCase().replace(/[\s-]/g, '');
    const licenseNumber = dto.licenseNumber.toUpperCase().replace(/\s/g, '');
    // Una placa o licencia ya registrada por otra cuenta no se reutiliza:
    // evita cuentas múltiples sobre el mismo vehículo o documento.
    const taken = await this.prisma.rideDriverProfile.findFirst({
      where: {
        userId: { not: userId },
        status: { not: RideDriverProfileStatus.REJECTED },
        OR: [{ vehiclePlate }, { licenseNumber }],
      },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(
        'Esa placa o licencia ya está registrada en otra cuenta'
      );
    }
    const data = {
      vehicleType: dto.vehicleType,
      vehiclePlate,
      vehicleModel: dto.vehicleModel.trim(),
      vehicleColor: dto.vehicleColor?.trim() || null,
      licenseNumber,
      // Cambiar vehículo o licencia vuelve a revisión, aunque estuviera aprobado.
      status: RideDriverProfileStatus.PENDING,
      rejectionReason: null,
      reviewedById: null,
      reviewedAt: null,
    };
    return this.prisma.rideDriverProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  /** Para aceptar corridas: perfil aprobado y KYC aprobado. */
  async assertApprovedDriver(userId: string) {
    const profile = await this.getMine(userId);
    if (!profile || profile.status !== RideDriverProfileStatus.APPROVED) {
      throw new ForbiddenException(
        profile?.status === RideDriverProfileStatus.PENDING
          ? 'Tu perfil de conductor está en revisión'
          : 'Registra tu vehículo y licencia en "Conducir" para aceptar corridas'
      );
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { kycStatus: true },
    });
    if (user?.kycStatus !== KycStatus.APPROVED) {
      throw new ForbiddenException(
        'Verifica tu identidad (KYC) para aceptar corridas'
      );
    }
    return profile;
  }

  // ─── Admin ────────────────────────────────────────────────────────────────

  async list(status?: RideDriverProfileStatus) {
    const rows = await this.prisma.rideDriverProfile.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: {
        user: {
          select: {
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            kycStatus: true,
          },
        },
      },
    });
    return rows.map(({ user, ...p }) => ({
      ...p,
      userName: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim(),
      userEmail: user.email,
      userPhone: user.phone,
      kycStatus: user.kycStatus,
    }));
  }

  async review(adminId: string, id: string, dto: ReviewRideDriverProfileDto) {
    const profile = await this.prisma.rideDriverProfile.findUnique({
      where: { id },
      include: { user: { select: { kycStatus: true } } },
    });
    if (!profile) throw new NotFoundException('Solicitud no encontrada');
    if (profile.status !== RideDriverProfileStatus.PENDING) {
      throw new ConflictException('Esta solicitud ya fue revisada');
    }
    const reason = dto.reason?.trim();
    if (dto.status === 'REJECTED' && (!reason || reason.length < 5)) {
      throw new BadRequestException('Explica por qué se rechaza');
    }
    if (
      dto.status === 'APPROVED' &&
      profile.user.kycStatus !== KycStatus.APPROVED
    ) {
      throw new BadRequestException(
        'El conductor debe tener su identidad verificada (KYC) antes de aprobarlo'
      );
    }
    // Condicionado a PENDING: dos admins revisando a la vez no se pisan.
    const changed = await this.prisma.rideDriverProfile.updateMany({
      where: { id, status: RideDriverProfileStatus.PENDING },
      data: {
        status: dto.status,
        rejectionReason: dto.status === 'REJECTED' ? reason : null,
        reviewedById: adminId,
        reviewedAt: new Date(),
      },
    });
    if (changed.count !== 1) {
      throw new ConflictException('Esta solicitud ya fue revisada');
    }
    const updated = await this.prisma.rideDriverProfile.findUniqueOrThrow({
      where: { id },
    });
    this.notifications
      .notifyRideDriverProfileReviewed(profile.userId, dto.status, reason)
      .catch(() => {});
    return updated;
  }
}
