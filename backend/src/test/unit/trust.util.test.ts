import {
  buildTrust,
  catalogFreshness,
  STALE_CATALOG_DAYS,
  TRUST_HISTORY_MIN,
} from '../../common/utils/trust.util';

describe('buildTrust', () => {
  it('mantiene las señales separadas', () => {
    expect(
      buildTrust({
        phoneVerifiedAt: new Date(),
        kycStatus: 'NONE',
        completedOperations: 0,
      })
    ).toEqual({
      phoneVerified: true,
      identityVerified: false,
      completedOperations: 0,
      hasHistory: false,
    });
    expect(
      buildTrust({
        phoneVerifiedAt: null,
        kycStatus: 'APPROVED',
        completedOperations: TRUST_HISTORY_MIN,
      })
    ).toMatchObject({
      phoneVerified: false,
      identityVerified: true,
      hasHistory: true,
    });
  });

  it('no acepta conteos negativos', () => {
    expect(buildTrust({ completedOperations: -4 }).completedOperations).toBe(0);
  });
});

describe('catalogFreshness', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  it('sin productos no hay fecha ni alerta', () => {
    expect(catalogFreshness(null, now)).toEqual({
      updatedAt: null,
      stale: false,
    });
  });
  it('marca como desactualizado pasado el umbral', () => {
    const fresh = new Date(now.getTime() - 2 * 86_400_000);
    const old = new Date(now.getTime() - (STALE_CATALOG_DAYS + 1) * 86_400_000);
    expect(catalogFreshness(fresh, now).stale).toBe(false);
    expect(catalogFreshness(old, now).stale).toBe(true);
  });
});
