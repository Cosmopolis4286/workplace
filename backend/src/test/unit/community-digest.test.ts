import { buildWeeklyMessage } from '../../domains/engagement/community/community-digest.service';

describe('buildWeeklyMessage', () => {
  const base = { posts: 0, resolved: 0, replies: 0, top: [], helpers: [] };

  it('no publica nada si la semana estuvo vacía', () => {
    expect(buildWeeklyMessage(base, 'https://app.test')).toBeNull();
  });

  it('resume cifras, lo más movido y los vecinos que ayudaron', () => {
    const text = buildWeeklyMessage(
      {
        posts: 12,
        resolved: 4,
        replies: 30,
        top: [{ id: 'p1', title: 'Necesito <electricista>', replies: 5 }],
        helpers: [{ name: 'Luis', count: 2 }],
      },
      'https://app.test'
    )!;
    expect(text).toContain('12 publicaciones');
    expect(text).toContain('https://app.test/nexo/p1');
    expect(text).toContain('Necesito &lt;electricista&gt;');
    expect(text).toContain('Luis: 2 veces');
    expect(text).toContain('https://app.test/nexo');
  });

  it('no supera el límite de Telegram', () => {
    const top = Array.from({ length: 5 }, (_, i) => ({
      id: String(i),
      title: 'x'.repeat(900),
      replies: 1,
    }));
    const text = buildWeeklyMessage(
      { ...base, posts: 5, replies: 5, top },
      'https://app.test'
    )!;
    expect(text.length).toBeLessThanOrEqual(3800);
  });
});
