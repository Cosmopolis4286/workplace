/**
 * Contrato de prisma/permission-defaults.js (fuente de seed.js y de la
 * migración invert_profesional_role_permissions). Protege el modelo:
 *   - role=PROFESIONAL es la BASE común (intersección), nunca la unión — si
 *     vuelve a ser la unión, ProfilePermission deja de poder restringir y
 *     cada capa del frontend vuelve a necesitar listas de accountType.
 *   - La distinción comercio vs. profesional vive solo en los perfiles.
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const defaults = require('../../../prisma/permission-defaults.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const path = require('path');

const {
  PERMISSIONS,
  ROLE_DEFAULTS,
  PROFILE_PERMISSION_DEFAULTS,
  BUSINESS_PROFILE_KEYS,
  PROFESSIONAL_PROFILE_KEYS,
  PRODUCT_SELLER_KEYS,
} = defaults as {
  PERMISSIONS: Array<{ key: string }>;
  ROLE_DEFAULTS: Record<
    'SUPERADMIN' | 'ADMIN' | 'PROFESIONAL' | 'NORMAL',
    string[]
  >;
  PROFILE_PERMISSION_DEFAULTS: Array<{
    profileType: string;
    subtype: string | null;
    keys: string[];
  }>;
  BUSINESS_PROFILE_KEYS: string[];
  PROFESSIONAL_PROFILE_KEYS: string[];
  PRODUCT_SELLER_KEYS: string[];
};

const allKeys = new Set(PERMISSIONS.map((p) => p.key));

describe('permission-defaults', () => {
  it('every default key exists in the PERMISSIONS catalog', () => {
    const referenced = [
      ...Object.values(ROLE_DEFAULTS).flat(),
      ...PROFILE_PERMISSION_DEFAULTS.flatMap((p) => p.keys),
    ];
    expect(referenced.filter((k) => !allKeys.has(k))).toEqual([]);
  });

  it('grants permissions:manage only to platform administration roles', () => {
    expect(ROLE_DEFAULTS.SUPERADMIN).toContain('permissions:manage');
    expect(ROLE_DEFAULTS.ADMIN).toContain('permissions:manage');
    expect(ROLE_DEFAULTS.PROFESIONAL).not.toContain('permissions:manage');
    expect(ROLE_DEFAULTS.NORMAL).not.toContain('permissions:manage');
  });

  it('el cliente (NORMAL) no trae permisos de quien vende o contrata personal', () => {
    for (const key of [
      'jobs:create',
      'jobs:edit',
      'jobs:delete',
      'opportunities:view',
      'orders:view',
    ]) {
      expect(ROLE_DEFAULTS.NORMAL).not.toContain(key);
    }
    // Lo que sí usa un comprador.
    for (const key of [
      'jobs:view',
      'service_requests:view',
      'corridas:create',
    ]) {
      expect(ROLE_DEFAULTS.NORMAL).toContain(key);
    }
  });

  it('el perfil de negocio conserva los permisos que el cliente ya no trae', () => {
    const business = PROFILE_PERMISSION_DEFAULTS.filter(
      (p) => p.profileType === 'BUSINESS'
    );
    expect(business.length).toBeGreaterThan(0);
    for (const p of business) {
      expect(p.keys).toEqual(
        expect.arrayContaining([
          'opportunities:view',
          'jobs:create',
          'orders:view',
        ])
      );
    }
  });

  it('role PROFESIONAL grants only what EVERY business profile grants (intersection, not union)', () => {
    for (const profile of PROFILE_PERMISSION_DEFAULTS) {
      const missing = ROLE_DEFAULTS.PROFESIONAL.filter(
        (k) => !profile.keys.includes(k)
      );
      expect({
        profile: `${profile.profileType}/${profile.subtype}`,
        missing,
      }).toEqual({
        profile: `${profile.profileType}/${profile.subtype}`,
        missing: [],
      });
    }
  });

  it('role PROFESIONAL does NOT grant business-only permissions (they come from the BUSINESS profile)', () => {
    const businessOnly = BUSINESS_PROFILE_KEYS.filter(
      (k) => !PROFESSIONAL_PROFILE_KEYS.includes(k)
    );
    expect(businessOnly.length).toBeGreaterThan(0);
    expect(
      ROLE_DEFAULTS.PROFESIONAL.filter((k) => businessOnly.includes(k))
    ).toEqual([]);
  });

  // El fiado (accounts) también es del autónomo que vende producto: no es solo de negocio.
  it('business-only modules are exactly the commerce-operations modules', () => {
    const businessOnlyModules = new Set(
      BUSINESS_PROFILE_KEYS.filter(
        (k) => !PROFESSIONAL_PROFILE_KEYS.includes(k)
      ).map((k) => k.split(':')[0])
    );
    expect([...businessOnlyModules].sort()).toEqual(
      [
        'appointments',
        'branches',
        'cash',
        'employees',
        'purchases',
        'suppliers',
      ].sort()
    );
  });

  it('both PROFESSIONAL subtypes get the product-seller kit (option 2: the category decides real usage)', () => {
    const professional = PROFILE_PERMISSION_DEFAULTS.filter(
      (p) => p.profileType === 'PROFESSIONAL'
    );
    expect(professional.map((p) => p.subtype).sort()).toEqual([
      'FREELANCER',
      'SERVICE_PROVIDER',
    ]);
    for (const p of professional) {
      expect(PRODUCT_SELLER_KEYS.filter((k) => !p.keys.includes(k))).toEqual(
        []
      );
    }
  });

  it('BUSINESS profile is a superset of the PROFESSIONAL profile', () => {
    expect(
      PROFESSIONAL_PROFILE_KEYS.filter(
        (k) => !BUSINESS_PROFILE_KEYS.includes(k)
      )
    ).toEqual([]);
  });
});

// Una casilla de la matriz que nada comprueba engaña a quien la desmarca: parece
// que bloquea y no bloquea. Cada permiso no-sistema debe aparecer en el código
// (un @RequirePermission, el menú o un servicio). Los que hoy no se comprueban en
// ninguna parte se listan aquí; si agregas uno nuevo sin usarlo, este test falla.
describe('cada permiso de la matriz se comprueba en algún lado', () => {
  const NO_SE_COMPRUEBAN = [
    'catalog:view',
    'notifications:view',
    'search:view',
  ];

  const sourceFiles = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e: any) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === 'test' ? [] : sourceFiles(full);
      return e.name.endsWith('.ts') ? [full] : [];
    });

  const code = sourceFiles(path.join(__dirname, '../..'))
    .map((f: string) => fs.readFileSync(f, 'utf8'))
    .join('\n');

  it('ningún permiso queda sin comprobar fuera de la lista conocida', () => {
    const sinUso = (PERMISSIONS as Array<{ key: string; isSystem?: boolean }>)
      .filter((p) => !p.isSystem && !code.includes(`'${p.key}'`))
      .map((p) => p.key)
      .sort();
    expect(sinUso).toEqual([...NO_SE_COMPRUEBAN].sort());
  });

  it('opportunities:view y services:view se exigen en sus rutas', () => {
    expect(code).toContain("@RequirePermission('opportunities:view')");
    expect(code).toContain("@RequirePermission('services:view')");
  });
});
