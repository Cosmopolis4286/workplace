import {
  bucketVisits,
  localityKey,
  sanitizeTargets,
  visitTotals,
  buildWeeklyBuckets,
  firstResponseHours,
  totalsOf,
  weekStart,
} from '../../domains/commerce-core/pilot/pilot-metrics.util';

const H = 3_600_000;
const NOW = new Date('2026-12-16T12:00:00Z'); // miércoles
const at = (iso: string) => new Date(iso);

const req = (
  createdAt: string,
  history: { by: string | null; status: string; after: number }[] = []
) => {
  const c = at(createdAt);
  return {
    createdAt: c,
    providerId: 'p1',
    history: history.map((h) => ({
      changedBy: h.by,
      newStatus: h.status,
      createdAt: new Date(c.getTime() + h.after * H),
    })),
  };
};

describe('weekStart', () => {
  it('devuelve el lunes 00:00 UTC', () => {
    expect(weekStart(at('2026-12-16T12:00:00Z')).toISOString()).toBe(
      '2026-12-14T00:00:00.000Z'
    );
    expect(weekStart(at('2026-12-20T23:59:00Z')).toISOString()).toBe(
      '2026-12-14T00:00:00.000Z'
    );
    expect(weekStart(at('2026-12-14T00:00:00Z')).toISOString()).toBe(
      '2026-12-14T00:00:00.000Z'
    );
  });
});

describe('firstResponseHours', () => {
  it('cuenta solo la primera acción del prestador', () => {
    const r = req('2026-12-15T10:00:00Z', [
      { by: null, status: 'CANCELLED', after: 1 },
      { by: 'otro', status: 'SEEN', after: 2 },
      { by: 'p1', status: 'CONTACTED', after: 5 },
      { by: 'p1', status: 'CLOSED', after: 9 },
    ]);
    expect(firstResponseHours(r)).toBe(5);
  });
  it('sin respuesta del prestador devuelve null', () => {
    expect(firstResponseHours(req('2026-12-15T10:00:00Z'))).toBeNull();
    expect(
      firstResponseHours(
        req('2026-12-15T10:00:00Z', [
          { by: null, status: 'REJECTED', after: 2 },
        ])
      )
    ).toBeNull();
  });
});

describe('buildWeeklyBuckets', () => {
  it('genera una semana por posición aunque no haya datos', () => {
    const b = buildWeeklyBuckets([], 3, NOW);
    expect(b.map((x) => x.weekStart)).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
    ]);
    expect(b.every((x) => x.respondedPct === null)).toBe(true);
  });

  it('calcula % respondido en 24 h sobre solicitudes evaluables', () => {
    const rows = [
      req('2026-12-08T10:00:00Z', [{ by: 'p1', status: 'SEEN', after: 3 }]), // ok
      req('2026-12-08T11:00:00Z', [{ by: 'p1', status: 'SEEN', after: 30 }]), // tarde
      req('2026-12-09T10:00:00Z'), // sin respuesta y vieja: evaluable, no cuenta
      req('2026-12-16T11:00:00Z'), // reciente sin respuesta: no evaluable aún
    ];
    const b = buildWeeklyBuckets(rows, 2, NOW);
    expect(b[0]).toMatchObject({
      requests: 3,
      measurable: 3,
      respondedIn24h: 1,
      respondedPct: 33,
    });
    expect(b[1]).toMatchObject({
      requests: 1,
      measurable: 0,
      respondedPct: null,
    });
  });

  it('ignora solicitudes fuera de la ventana', () => {
    const b = buildWeeklyBuckets([req('2026-10-01T10:00:00Z')], 2, NOW);
    expect(totalsOf(b).requests).toBe(0);
  });

  it('una solicitud reciente ya respondida sí es evaluable', () => {
    const b = buildWeeklyBuckets(
      [
        req('2026-12-16T09:00:00Z', [
          { by: 'p1', status: 'CONTACTED', after: 1 },
        ]),
      ],
      1,
      NOW
    );
    expect(b[0]).toMatchObject({ measurable: 1, respondedPct: 100 });
  });
});

describe('totalsOf', () => {
  it('suma las semanas y recalcula el porcentaje', () => {
    const t = totalsOf([
      {
        weekStart: 'a',
        requests: 4,
        measurable: 4,
        respondedIn24h: 3,
        respondedPct: 75,
      },
      {
        weekStart: 'b',
        requests: 2,
        measurable: 2,
        respondedIn24h: 0,
        respondedPct: 0,
      },
    ]);
    expect(t).toEqual({
      requests: 6,
      measurable: 6,
      respondedIn24h: 3,
      respondedPct: 50,
    });
  });
});

describe('bucketVisits / visitTotals', () => {
  it('agrupa visitas y contactos por semana y calcula el porcentaje', () => {
    const b = bucketVisits(
      [
        { day: at('2026-12-15T00:00:00Z'), storeViews: 30, contactClicks: 3 },
        { day: at('2026-12-16T00:00:00Z'), storeViews: 20, contactClicks: 7 },
        { day: at('2020-01-01T00:00:00Z'), storeViews: 99, contactClicks: 9 },
      ],
      2,
      NOW
    );
    expect(b.size).toBe(2);
    const last = [...b.values()].at(-1)!;
    expect(last).toEqual({ views: 50, contacts: 10, contactPct: 20 });
    expect(visitTotals(b.values()).views).toBe(50);
  });

  it('sin visitas el porcentaje es nulo', () => {
    expect(
      visitTotals(bucketVisits([], 3, NOW).values()).contactPct
    ).toBeNull();
  });
});

describe('sanitizeTargets / localityKey', () => {
  it('conserva solo números válidos', () => {
    expect(
      sanitizeTargets({ requestsPerWeek: 5, respondedPct: -2, updatedPct: 'a' })
    ).toEqual({ requestsPerWeek: 5 });
    expect(sanitizeTargets(null)).toEqual({});
  });
  it('normaliza la localidad', () => {
    expect(localityKey(' El Triunfo ')).toBe('el triunfo');
    expect(localityKey(null)).toBe('');
  });
});
