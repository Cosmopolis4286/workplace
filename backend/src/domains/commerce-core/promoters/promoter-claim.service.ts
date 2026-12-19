import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuditAction,
  Prisma,
  ProfileStatus,
  ProfileType,
  Role,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { RedisService } from '../../../redis/redis.service';
import { CURRENT_TERMS_VERSION } from '../../../common/constants/terms';
import { normalizeVenezuelanPhone } from '../../../common/utils/phone.util';
import {
  AUDIT_FACADE,
  type AuditFacade,
} from '../../identity-access/audit/audit.facade';
import { MessangiSmsProvider } from '../../identity-access/auth/messangi-sms.provider';
import { PROMOTER_AUDIT_MODULE } from './promoters.service';
import { ClaimCompleteDto } from './dto/promoter.dto';

const CODE_TTL_SECONDS = 10 * 60;
const MAX_ATTEMPTS = 5;
const SENDS_PER_HOUR = 3;
const GENERIC_CODE_ERROR = 'El código venció o no existe. Solicita otro';

/**
 * Reclamo de una cuenta creada por un promotor. El dueño demuestra que el
 * teléfono es suyo con un código por SMS y recién entonces elige su correo y su
 * contraseña. Nunca se revela si un teléfono tiene una cuenta por reclamar:
 * pedir el código siempre responde igual.
 */
@Injectable()
export class PromoterClaimService {
  private readonly logger = new Logger(PromoterClaimService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
    private readonly sms: MessangiSmsProvider,
    @Inject(AUDIT_FACADE) private readonly audit: AuditFacade
  ) {}

  async requestCode(rawPhone: string) {
    const phone = normalizeVenezuelanPhone(rawPhone);
    const secret = this.config.get<string>('PHONE_OTP_SECRET');
    const reply = {
      message:
        'Si hay una cuenta por reclamar con ese teléfono, enviamos un código.',
    };

    // El tope cuenta aunque no exista la cuenta: no distingue casos.
    const sends = await this.redis.incrWithExpire(
      `promoter-claim:send:${this.phoneKey(phone, secret)}`,
      60 * 60
    );
    if (sends > SENDS_PER_HOUR) {
      throw new BadRequestException(
        'Demasiados códigos para este teléfono. Inténtalo más tarde'
      );
    }

    const user = await this.prisma.user.findFirst({
      where: { phone, pendingClaim: true, isActive: true },
      select: { id: true },
    });
    if (!user || !secret) return reply;

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis.setex(
      this.challengeKey(user.id),
      CODE_TTL_SECONDS,
      this.digest(user.id, phone, code, secret)
    );
    await this.redis.del(this.attemptsKey(user.id));
    try {
      await this.sms.send({
        to: phone,
        text: `WorkPlace: tu codigo para reclamar tu cuenta es ${code}. Vence en 10 minutos. No lo compartas.`,
        externalId: `wp-claim-${randomUUID()}`,
        clientId: user.id,
      });
    } catch {
      await this.redis.del(this.challengeKey(user.id));
      this.logger.warn('No se pudo entregar el SMS de reclamo de cuenta');
    }
    return reply;
  }

  async complete(dto: ClaimCompleteDto) {
    const phone = normalizeVenezuelanPhone(dto.phone);
    const secret = this.config.get<string>('PHONE_OTP_SECRET');
    const user = await this.prisma.user.findFirst({
      where: { phone, pendingClaim: true, isActive: true },
      select: { id: true },
    });
    if (!user || !secret) throw new BadRequestException(GENERIC_CODE_ERROR);

    const stored = await this.redis.get(this.challengeKey(user.id));
    if (!stored) throw new BadRequestException(GENERIC_CODE_ERROR);

    const attempts = await this.redis.incrWithExpire(
      this.attemptsKey(user.id),
      CODE_TTL_SECONDS
    );
    if (attempts > MAX_ATTEMPTS) {
      await this.redis.del(this.challengeKey(user.id));
      throw new BadRequestException(GENERIC_CODE_ERROR);
    }
    const expected = Buffer.from(this.digest(user.id, phone, dto.code, secret));
    const given = Buffer.from(stored);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw new BadRequestException('Código incorrecto');
    }

    const email = dto.email.trim().toLowerCase();
    const taken = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (taken) throw new ConflictException('Ese correo ya tiene una cuenta');

    const password = await bcrypt.hash(dto.password, 12);
    const now = new Date();
    // updateMany con pendingClaim: si dos reclamos corren a la vez, solo uno gana.
    // Al ganar, la cuenta recibe lo mismo que un negocio que se registra solo
    // (rol, billetera y perfiles); sin eso el dueño reclamaba una cuenta sin
    // permisos de negocio.
    const done = await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: user.id, pendingClaim: true },
        data: {
          email,
          password,
          pendingClaim: false,
          emailVerified: false,
          phoneVerifiedAt: now,
          termsAcceptedAt: now,
          termsVersion: CURRENT_TERMS_VERSION,
          authVersion: { increment: 1 },
          role: Role.PROFESIONAL,
          country: 'Venezuela',
        },
      });
      if (result.count > 0) await this.provisionBusinessAccount(tx, user.id);
      return result;
    });
    if (done.count === 0) throw new BadRequestException(GENERIC_CODE_ERROR);

    await this.redis.del(this.challengeKey(user.id));
    await this.redis.del(this.attemptsKey(user.id));
    this.audit.log({
      userId: user.id,
      userEmail: email,
      action: AuditAction.UPDATE,
      module: PROMOTER_AUDIT_MODULE,
      entityId: user.id,
      summary: '[PROMOTER_ACCOUNT_CLAIMED] El dueño reclamó su cuenta',
    });
    return { claimed: true };
  }

  /** Billetera y perfiles Cliente + Negocio, sin duplicar si ya existen. */
  private async provisionBusinessAccount(
    tx: Prisma.TransactionClient,
    userId: string
  ) {
    await tx.wallet.upsert({
      where: { userId },
      update: {},
      create: { userId, currency: 'USD' },
    });
    for (const type of [ProfileType.CUSTOMER, ProfileType.BUSINESS]) {
      const existing = await tx.userProfile.findFirst({
        where: { userId, type, status: ProfileStatus.ACTIVE },
        select: { id: true },
      });
      if (!existing) {
        await tx.userProfile.create({
          data: { userId, type, status: ProfileStatus.ACTIVE },
        });
      }
    }
  }

  private challengeKey(userId: string) {
    return `promoter-claim:challenge:${userId}`;
  }

  private attemptsKey(userId: string) {
    return `promoter-claim:attempts:${userId}`;
  }

  private phoneKey(phone: string, secret?: string) {
    return createHmac('sha256', secret ?? 'no-secret')
      .update(phone)
      .digest('hex');
  }

  private digest(userId: string, phone: string, code: string, secret: string) {
    return createHmac('sha256', secret)
      .update(`${userId}:${phone}:${code}`)
      .digest('hex');
  }
}
