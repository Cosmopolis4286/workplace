import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { appConfig } from '../../../config/app-config';

interface AuditLogger {
  log(params: Record<string, unknown>): Promise<void>;
}

export const KYC_LEVELS = [
  'PUBLIC',
  'AUTHENTICATED',
  'PHONE_VERIFIED',
  'KYC_APPROVED',
  'ENHANCED_REVIEW',
] as const;

export type KycLevel = (typeof KYC_LEVELS)[number];

export const KYC_POLICY_MINIMUMS = {
  'marketplace.explore': 'PUBLIC',
  // Contactar con sesión basta. El admin puede exigir teléfono verificado
  // (OTP por SMS) solo cuando el envío de SMS está activo en el servidor.
  'provider.contact': 'AUTHENTICATED',
  // Pedir o solicitar no mueve dinero: basta con la sesión. El KYC del
  // comprador se pide al pagar, por encima de `kyc.buyerThresholdUsd`.
  'service.request': 'AUTHENTICATED',
  'catalog.order': 'AUTHENTICATED',
  'service.publish': 'KYC_APPROVED',
  'work.accept': 'KYC_APPROVED',
  'ride.create': 'KYC_APPROVED',
  'ride.accept': 'KYC_APPROVED',
  'wallet.withdraw': 'KYC_APPROVED',
  'delivery.create': 'KYC_APPROVED',
  'job.publish': 'KYC_APPROVED',
  'job.apply': 'KYC_APPROVED',
  'usage-credits.purchase': 'KYC_APPROVED',
  'payment-account.manage': 'KYC_APPROVED',
} as const;

export type KycPolicyOperation = keyof typeof KYC_POLICY_MINIMUMS;

export interface KycProgressivePolicy {
  version: 1;
  operations: Record<KycPolicyOperation, KycLevel>;
}

export const DEFAULT_KYC_PROGRESSIVE_POLICY: KycProgressivePolicy = {
  version: 1,
  operations: { ...KYC_POLICY_MINIMUMS },
};

/**
 * Versión de la APK de Android que se está repartiendo. La app instalada la
 * compara con su `versionCode` y, si es menor, avisa que hay una nueva. El
 * SUPERADMIN la actualiza al publicar una APK, sin desplegar.
 * - latestVersionCode: la APK más nueva. 0 = no avisar nunca.
 * - minVersionCode: por debajo de esta el aviso no se puede descartar.
 */
export interface AndroidAppRelease {
  latestVersionCode: number;
  latestVersionName: string;
  minVersionCode: number;
  downloadUrl: string;
}

export const DEFAULT_ANDROID_APP_RELEASE: AndroidAppRelease = {
  latestVersionCode: 0,
  latestVersionName: '',
  minVersionCode: 0,
  downloadUrl: '/downloads/workplace-manager.apk',
};

const MAX_VERSION_CODE = 2_100_000_000;

function isVersionCode(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_VERSION_CODE
  );
}

/** Solo https absoluto o una ruta del propio sitio ("/downloads/…"). */
/** URL pública https sin usuario ni clave; la cadena vacía significa «sin enlace». */
export function isSafePublicUrl(value: string): boolean {
  if (value === '') return true;
  if (value.length > 200) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isSafeDownloadUrl(value: string): boolean {
  if (value.length === 0 || value.length > 500) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateAndroidAppRelease(
  value: unknown
): value is AndroidAppRelease {
  if (!isPlainObject(value)) return false;
  const { latestVersionCode, latestVersionName, minVersionCode, downloadUrl } =
    value;
  return (
    isVersionCode(latestVersionCode) &&
    isVersionCode(minVersionCode) &&
    minVersionCode <= latestVersionCode &&
    typeof latestVersionName === 'string' &&
    /^[0-9A-Za-z.+_-]{0,40}$/.test(latestVersionName) &&
    typeof downloadUrl === 'string' &&
    isSafeDownloadUrl(downloadUrl)
  );
}

/**
 * Actualización en vivo del frontend de la app Android (sin reinstalar la APK).
 * La app instalada descarga un paquete .zip con la web ya compilada, comprueba su
 * suma SHA-256 y lo activa en el siguiente arranque; si el paquete nuevo no llega a
 * arrancar, vuelve solo al anterior. Solo cambia HTML/CSS/JS, nunca código nativo.
 * - enabled: interruptor general. Apagado = la app no busca actualizaciones.
 * - version: identificador del paquete (distinto en cada publicación).
 * - url: https absoluto o ruta del propio sitio al .zip.
 * - checksum: SHA-256 del .zip en hexadecimal (64 caracteres).
 * - minVersionCode: versionCode mínimo de la APK que puede recibir este paquete
 *   (por debajo faltarían plugins nativos que la web nueva usa).
 * - rolloutPercent: 0–100, porcentaje de teléfonos que lo reciben (despliegue gradual).
 */
export interface AndroidOtaBundle {
  enabled: boolean;
  version: string;
  url: string;
  checksum: string;
  minVersionCode: number;
  rolloutPercent: number;
}

export const DEFAULT_ANDROID_OTA_BUNDLE: AndroidOtaBundle = {
  enabled: false,
  version: '',
  url: '',
  checksum: '',
  minVersionCode: 0,
  rolloutPercent: 100,
};

export function validateAndroidOtaBundle(
  value: unknown
): value is AndroidOtaBundle {
  if (!isPlainObject(value)) return false;
  const { enabled, version, url, checksum, minVersionCode, rolloutPercent } =
    value;
  if (typeof enabled !== 'boolean') return false;
  if (!isVersionCode(minVersionCode)) return false;
  if (
    typeof rolloutPercent !== 'number' ||
    !Number.isInteger(rolloutPercent) ||
    rolloutPercent < 0 ||
    rolloutPercent > 100
  ) {
    return false;
  }
  if (
    typeof version !== 'string' ||
    typeof url !== 'string' ||
    typeof checksum !== 'string'
  ) {
    return false;
  }
  // Apagado: se admiten campos vacíos (estado inicial) pero nunca valores peligrosos.
  if (!enabled && version === '' && url === '' && checksum === '') return true;
  return (
    /^[0-9A-Za-z.+_-]{1,40}$/.test(version) &&
    isSafeDownloadUrl(url) &&
    /^[0-9a-f]{64}$/.test(checksum)
  );
}

export const PLATFORM_SETTINGS = {
  'store.publicContact': { type: 'boolean', default: true, public: true },
  'identity.kycPolicy': {
    type: 'object',
    default: DEFAULT_KYC_PROGRESSIVE_POLICY,
    public: false,
  },
  // Monto (USD) por encima del cual un comprador debe tener su identidad
  // verificada (KYC) para pagar. 0 = siempre. Vender y retirar siempre la exigen.
  'kyc.buyerThresholdUsd': { type: 'number', default: 50, public: true },
  // Exigir verificación en dos pasos (2FA) a ADMIN y SUPERADMIN para usar el
  // panel. Solo lo activa quien ya tiene 2FA, así nadie se queda fuera.
  // Interruptor global de Compra Agrupada. Apagado por defecto: la
  // administración lo enciende y además decide qué comercios participan u
  // organizan (ver GroupBuyingAccess).
  'groupBuying.enabled': { type: 'boolean', default: false, public: true },
  // Nexo Comunidad (red de utilidad por zona). Apagado por defecto: la
  // administración lo enciende cuando hay moderación lista en la zona.
  'community.enabled': { type: 'boolean', default: false, public: true },
  // Enlace público de VTP (transporte). Vacío = Nexo no muestra el acceso. Solo
  // https y sin credenciales; ver isSafePublicUrl.
  'community.vtpUrl': { type: 'string', default: '', public: true },
  'app.android': {
    type: 'object',
    default: DEFAULT_ANDROID_APP_RELEASE,
    public: true,
  },
  'app.ota': {
    type: 'object',
    default: DEFAULT_ANDROID_OTA_BUNDLE,
    public: true,
  },
  'security.staffTwoFactorRequired': {
    type: 'boolean',
    default: false,
    public: false,
  },
} as const;

export type PlatformSettingKey = keyof typeof PLATFORM_SETTINGS;

const LEVEL_RANK: Record<KycLevel, number> = {
  PUBLIC: 0,
  AUTHENTICATED: 1,
  PHONE_VERIFIED: 2,
  KYC_APPROVED: 3,
  ENHANCED_REVIEW: 4,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateKycProgressivePolicy(
  value: unknown
): value is KycProgressivePolicy {
  if (!isPlainObject(value) || value.version !== 1) return false;
  const operations = value.operations;
  if (!isPlainObject(operations)) return false;

  const expected = Object.keys(KYC_POLICY_MINIMUMS);
  if (
    Object.keys(operations).length !== expected.length ||
    expected.some((operation) => !(operation in operations))
  ) {
    return false;
  }

  return expected.every((operation) => {
    const level = operations[operation] as KycLevel;
    const minimum = KYC_POLICY_MINIMUMS[operation as KycPolicyOperation];
    return (
      KYC_LEVELS.includes(level) && LEVEL_RANK[level] >= LEVEL_RANK[minimum]
    );
  });
}

@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject('AUDIT_SERVICE') private readonly audit: AuditLogger
  ) {}

  // RolesGuard lo consulta en cada request de administración: se guarda unos
  // segundos para no ir a la base cada vez. set() lo limpia al cambiarlo.
  private staffTwoFactorCache: { value: boolean; expiresAt: number } | null =
    null;

  async isStaffTwoFactorRequired(): Promise<boolean> {
    const now = Date.now();
    if (this.staffTwoFactorCache && this.staffTwoFactorCache.expiresAt > now) {
      return this.staffTwoFactorCache.value;
    }
    const row = await this.prisma.platformSetting.findUnique({
      where: { key: 'security.staffTwoFactorRequired' },
      select: { value: true },
    });
    const value = row?.value === true;
    this.staffTwoFactorCache = { value, expiresAt: now + 30_000 };
    return value;
  }

  private groupBuyingCache: { value: boolean; expiresAt: number } | null = null;

  async isGroupBuyingEnabled(): Promise<boolean> {
    const now = Date.now();
    if (this.groupBuyingCache && this.groupBuyingCache.expiresAt > now) {
      return this.groupBuyingCache.value;
    }
    const row = await this.prisma.platformSetting.findUnique({
      where: { key: 'groupBuying.enabled' },
      select: { value: true },
    });
    const value = row?.value === true;
    this.groupBuyingCache = { value, expiresAt: now + 15_000 };
    return value;
  }

  /** Enciende/apaga Compra Agrupada (ADMIN y SUPERADMIN), con motivo y auditoría. */
  async setGroupBuyingEnabled(
    enabled: boolean,
    adminId: string,
    reason: string
  ) {
    if (!reason || reason.trim().length < 10 || reason.trim().length > 500) {
      throw new BadRequestException(
        'Indica un motivo de entre 10 y 500 caracteres'
      );
    }
    const previous = await this.isGroupBuyingEnabled();
    await this.prisma.platformSetting.upsert({
      where: { key: 'groupBuying.enabled' },
      create: {
        key: 'groupBuying.enabled',
        value: enabled,
        updatedById: adminId,
      },
      update: { value: enabled, updatedById: adminId },
    });
    this.groupBuyingCache = null;
    await this.audit.log({
      userId: adminId,
      action: 'UPDATE',
      module: 'group-buying',
      entityId: 'groupBuying.enabled',
      summary: enabled
        ? 'Compra Agrupada activada'
        : 'Compra Agrupada desactivada',
      details: {
        previousValue: previous,
        newValue: enabled,
        reason: reason.trim(),
      },
    });
    return { enabled };
  }

  /** Qué niveles de la política se pueden exigir hoy en este servidor. */
  capabilities() {
    return {
      phoneVerificationAvailable: appConfig.features.phoneVerification(),
    };
  }

  async getAll(onlyPublic = false) {
    const rows = await this.prisma.platformSetting.findMany();
    const stored = new Map(rows.map((r) => [r.key, r.value]));
    const entries = Object.entries(PLATFORM_SETTINGS)
      .filter(([, def]) => !onlyPublic || def.public)
      .map(([key, def]) => {
        const value = stored.has(key) ? stored.get(key) : def.default;
        if (
          key === 'identity.kycPolicy' &&
          !validateKycProgressivePolicy(value)
        ) {
          return [key, DEFAULT_KYC_PROGRESSIVE_POLICY];
        }
        // Es público: un valor guardado dañado no debe llegar a la app.
        if (key === 'app.android' && !validateAndroidAppRelease(value)) {
          return [key, DEFAULT_ANDROID_APP_RELEASE];
        }
        if (key === 'app.ota' && !validateAndroidOtaBundle(value)) {
          return [key, DEFAULT_ANDROID_OTA_BUNDLE];
        }
        return [key, value];
      });
    return Object.fromEntries(entries) as Record<PlatformSettingKey, unknown>;
  }

  async set(key: string, value: unknown, adminId: string, reason?: string) {
    const def = PLATFORM_SETTINGS[key as PlatformSettingKey];
    if (!def) throw new BadRequestException(`Ajuste desconocido: ${key}`);

    if (key === 'identity.kycPolicy') {
      if (!validateKycProgressivePolicy(value)) {
        throw new BadRequestException(
          'La política KYC no es válida o reduce un requisito mínimo de seguridad'
        );
      }
      const needsPhone = Object.values(value.operations).includes(
        'PHONE_VERIFIED'
      );
      if (needsPhone && !appConfig.features.phoneVerification()) {
        throw new BadRequestException(
          'Para exigir teléfono verificado primero hay que activar el envío de SMS (Messangi) en el servidor'
        );
      }
      if (!reason || reason.trim().length < 10 || reason.trim().length > 500) {
        throw new BadRequestException(
          'Indica un motivo de entre 10 y 500 caracteres para cambiar la política KYC'
        );
      }
    } else if (key === 'app.android') {
      if (!validateAndroidAppRelease(value)) {
        throw new BadRequestException(
          'La versión de la app no es válida: los códigos son enteros, el mínimo no supera al último y el enlace es https o una ruta del sitio'
        );
      }
    } else if (key === 'app.ota') {
      if (!validateAndroidOtaBundle(value)) {
        throw new BadRequestException(
          'La actualización en vivo no es válida: la suma es un SHA-256 de 64 caracteres en hexadecimal, el enlace es https o una ruta del sitio y el porcentaje va de 0 a 100'
        );
      }
    } else if (key === 'community.vtpUrl') {
      if (typeof value !== 'string' || !isSafePublicUrl(value.trim())) {
        throw new BadRequestException(
          'El enlace de VTP debe ser una dirección https (o quedar vacío para ocultarlo)'
        );
      }
      value = value.trim().replace(/\/$/, '');
    } else if (typeof value !== def.type) {
      throw new BadRequestException(`"${key}" debe ser ${def.type}`);
    }

    if (key === 'security.staffTwoFactorRequired' && value === true) {
      const actor = await this.prisma.user.findUnique({
        where: { id: adminId },
        select: { twoFactorEnabled: true },
      });
      if (!actor?.twoFactorEnabled) {
        throw new BadRequestException(
          'Activa primero tu propia verificación en dos pasos: si no, al guardar perderías el acceso al panel'
        );
      }
    }

    const previous = await this.prisma.platformSetting.findUnique({
      where: { key },
      select: { value: true },
    });
    await this.prisma.platformSetting.upsert({
      where: { key },
      create: {
        key,
        value: value as Prisma.InputJsonValue,
        updatedById: adminId,
      },
      update: { value: value as Prisma.InputJsonValue, updatedById: adminId },
    });
    if (key === 'security.staffTwoFactorRequired') {
      this.staffTwoFactorCache = null;
    }

    await this.audit.log({
      userId: adminId,
      action: 'UPDATE',
      module: 'platform-settings',
      entityId: key,
      summary:
        key === 'identity.kycPolicy'
          ? 'Política progresiva KYC actualizada'
          : key === 'app.android'
            ? 'Versión de la app Android actualizada'
            : key === 'app.ota'
              ? 'Actualización en vivo de la app Android actualizada'
              : `Ajuste de plataforma actualizado: ${key}`,
      details: {
        key,
        previousValue: previous?.value ?? def.default,
        newValue: value,
        ...(reason ? { reason: reason.trim() } : {}),
      },
    });

    return this.getAll();
  }
}
