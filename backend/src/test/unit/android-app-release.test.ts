import { BadRequestException } from '@nestjs/common';
import {
  DEFAULT_ANDROID_APP_RELEASE,
  PlatformSettingsService,
  validateAndroidAppRelease,
} from '../../domains/platform/platform-settings/platform-settings.service';

const valid = {
  latestVersionCode: 120,
  latestVersionName: '1.0.20',
  minVersionCode: 100,
  downloadUrl: 'https://playrke.com/downloads/workplace-manager.apk',
};

describe('validateAndroidAppRelease', () => {
  it('acepta una versión completa y la ruta del propio sitio', () => {
    expect(validateAndroidAppRelease(valid)).toBe(true);
    expect(
      validateAndroidAppRelease({
        ...valid,
        downloadUrl: '/downloads/workplace-manager.apk',
      })
    ).toBe(true);
    expect(validateAndroidAppRelease(DEFAULT_ANDROID_APP_RELEASE)).toBe(true);
  });

  it('rechaza códigos que no son enteros o el mínimo por encima del último', () => {
    for (const bad of [-1, 1.5, '120', null, 3_000_000_000]) {
      expect(
        validateAndroidAppRelease({ ...valid, latestVersionCode: bad })
      ).toBe(false);
    }
    expect(validateAndroidAppRelease({ ...valid, minVersionCode: 121 })).toBe(
      false
    );
  });

  it('rechaza enlaces que no son https ni ruta del sitio', () => {
    for (const bad of [
      'javascript:alert(1)',
      'http://playrke.com/a.apk',
      '//evil.com/a.apk',
      'data:text/html,x',
      'playrke.com/a.apk',
      '',
    ]) {
      expect(validateAndroidAppRelease({ ...valid, downloadUrl: bad })).toBe(
        false
      );
    }
  });

  it('rechaza nombres de versión con caracteres raros y valores que no son objeto', () => {
    expect(
      validateAndroidAppRelease({ ...valid, latestVersionName: '1.0 <b>' })
    ).toBe(false);
    for (const bad of [null, undefined, 'x', 5, [], [valid]]) {
      expect(validateAndroidAppRelease(bad)).toBe(false);
    }
  });
});

describe('ajuste app.android', () => {
  let prisma: any;
  let audit: any;
  let service: PlatformSettingsService;

  beforeEach(() => {
    prisma = {
      platformSetting: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({}),
      },
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    service = new PlatformSettingsService(prisma, audit);
  });

  it('es público y por defecto no avisa (latestVersionCode 0)', async () => {
    const pub = await service.getAll(true);
    expect(pub['app.android']).toEqual(DEFAULT_ANDROID_APP_RELEASE);
    expect((pub['app.android'] as any).latestVersionCode).toBe(0);
  });

  it('guarda una versión válida y la audita', async () => {
    await service.set('app.android', valid, 'admin1');
    expect(prisma.platformSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'app.android' },
        update: { value: valid, updatedById: 'admin1' },
      })
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: 'Versión de la app Android actualizada',
      })
    );
  });

  it('no guarda una versión inválida', async () => {
    await expect(
      service.set('app.android', { ...valid, downloadUrl: 'javascript:1' }, 'a')
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
  });

  it('un valor dañado en la base no llega a la app pública', async () => {
    prisma.platformSetting.findMany.mockResolvedValue([
      {
        key: 'app.android',
        value: { ...valid, downloadUrl: 'javascript:alert(1)' },
      },
    ]);
    const pub = await service.getAll(true);
    expect(pub['app.android']).toEqual(DEFAULT_ANDROID_APP_RELEASE);
  });
});
