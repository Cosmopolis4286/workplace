/**
 * Contrato de los datos de prueba públicos (prisma/seed-demo-profiles.js):
 * lo que se siembra tiene que cumplir las mismas reglas que la app exige a un
 * usuario real, para que probar con las cuentas demo se parezca a producción.
 */
import { RESERVED_SLUGS } from '../../domains/platform/settings/strategies/commerce-settings.strategy';
import { SLUG_REGEX } from '../../domains/platform/settings/dto/update-commerce-slug.dto';

/* eslint-disable @typescript-eslint/no-var-requires */
const { PROFILES } = require('../../../prisma/seed-demo-profiles.js');
const { DEMO_PASSWORDS } = require('../../../prisma/data/demo-passwords.js');
const media = require('../../../prisma/data/demo-media.js');
/* eslint-enable @typescript-eslint/no-var-requires */

type Profile = {
  username?: string;
  color: string;
  commerce?: { slug?: string; socialLinks?: Record<string, string> };
  pro?: { slug: string; socialLinks?: Record<string, string> };
  posts?: Array<{ caption: string; days: number }>;
  follows?: string[];
};

const entries = Object.entries(PROFILES) as Array<[string, Profile]>;

describe('seed-demo-profiles', () => {
  it('cada perfil es de un usuario demo que existe (tiene contraseña sembrada)', () => {
    for (const [email] of entries) {
      expect(DEMO_PASSWORDS).toHaveProperty([email]);
    }
  });

  it('todos los usuarios demo tienen perfil con username', () => {
    for (const email of Object.keys(DEMO_PASSWORDS)) {
      // El superadmin y el admin también: todos los usuarios tienen username.
      expect(PROFILES[email]?.username).toBeTruthy();
    }
  });

  it('los usernames cumplen la regla de la app (3–30, minúsculas, números, . - _) y no se repiten', () => {
    const seen = new Set<string>();
    for (const [, p] of entries) {
      expect(p.username).toMatch(/^[a-z0-9_.-]{3,30}$/);
      expect(seen.has(p.username as string)).toBe(false);
      seen.add(p.username as string);
    }
  });

  it('los slugs de tienda y de perfil profesional son válidos, no reservados y únicos en su espacio', () => {
    const shops = new Set<string>();
    const pros = new Set<string>();
    for (const [, p] of entries) {
      if (p.commerce?.slug) {
        expect(p.commerce.slug).toMatch(SLUG_REGEX);
        expect(p.commerce.slug.length).toBeGreaterThanOrEqual(3);
        expect(RESERVED_SLUGS.has(p.commerce.slug)).toBe(false);
        expect(shops.has(p.commerce.slug)).toBe(false);
        shops.add(p.commerce.slug);
      }
      if (p.pro) {
        expect(p.pro.slug).toMatch(SLUG_REGEX);
        expect(p.pro.slug.length).toBeLessThanOrEqual(30);
        expect(RESERVED_SLUGS.has(p.pro.slug)).toBe(false);
        expect(pros.has(p.pro.slug)).toBe(false);
        pros.add(p.pro.slug);
      }
    }
  });

  it('las redes son enlaces completos (la tienda los usa como href)', () => {
    for (const [, p] of entries) {
      const links = { ...p.commerce?.socialLinks, ...p.pro?.socialLinks };
      for (const url of Object.values(links)) {
        expect(url).toMatch(/^https:\/\//);
      }
    }
  });

  it('a quien se sigue existe y nadie se sigue a sí mismo', () => {
    for (const [email, p] of entries) {
      for (const target of p.follows ?? []) {
        expect(PROFILES[target]).toBeDefined();
        expect(target).not.toBe(email);
      }
    }
  });

  it('las publicaciones tienen texto y una antigüedad razonable', () => {
    for (const [, p] of entries) {
      for (const post of p.posts ?? []) {
        expect(post.caption.trim().length).toBeGreaterThan(10);
        expect(post.days).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('demo-media', () => {
  it('fileKey deja nombres de archivo seguros', () => {
    expect(media.fileKey('Ferretería El Triunfo – Pinturas')).toBe(
      'ferreteria-el-triunfo-pinturas'
    );
    expect(media.fileKey('../../etc/passwd')).toBe('etc-passwd');
  });

  it('tint aclara el color y tolera valores inválidos', () => {
    expect(media.tint('#000000', 1)).toBe('#ffffff');
    expect(media.tint('#000000', 0)).toBe('#000000');
    expect(media.tint('rojo')).toBe('#f3f4f6');
  });
});
