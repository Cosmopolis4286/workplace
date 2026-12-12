import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import sharp from 'sharp';
import {
  getThumbnailPath,
  parseThumbWidth,
  resolveUploadImage,
} from '../../common/utils/image-thumbnail.util';

describe('parseThumbWidth', () => {
  it('solo acepta anchos de la lista cerrada', () => {
    expect(parseThumbWidth('320')).toBe(320);
    expect(parseThumbWidth('96')).toBe(96);
    expect(parseThumbWidth('321')).toBeNull();
    expect(parseThumbWidth('99999')).toBeNull();
    expect(parseThumbWidth('abc')).toBeNull();
    expect(parseThumbWidth(undefined)).toBeNull();
    expect(parseThumbWidth(['320'])).toBeNull();
  });
});

describe('resolveUploadImage', () => {
  const root = join(tmpdir(), 'uploads-root');
  it('resuelve imágenes dentro de la raíz', () => {
    expect(resolveUploadImage(root, '/posts/a.jpg')).toBe(
      join(root, 'posts', 'a.jpg')
    );
    expect(resolveUploadImage(root, '/avatars/B.PNG')).toBe(
      join(root, 'avatars', 'B.PNG')
    );
  });
  it('rechaza traversal, extensiones no permitidas y nulos', () => {
    expect(resolveUploadImage(root, '/../secret.jpg')).toBeNull();
    expect(resolveUploadImage(root, '/posts/../../etc/passwd.png')).toBeNull();
    expect(resolveUploadImage(root, '/%2e%2e/secret.jpg')).toBeNull();
    expect(resolveUploadImage(root, '/posts/a.gif')).toBeNull();
    expect(resolveUploadImage(root, '/posts/a.svg')).toBeNull();
    expect(resolveUploadImage(root, '/posts/a.jpg%00.txt')).toBeNull();
    expect(resolveUploadImage(root, '/%E0%A4%A')).toBeNull();
  });
});

describe('getThumbnailPath', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(join(tmpdir(), 'thumb-'));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const makeImage = async (name: string, w: number, h: number) => {
    const p = join(dir, name);
    await sharp({
      create: { width: w, height: h, channels: 3, background: '#336699' },
    })
      .jpeg()
      .toFile(p);
    return p;
  };

  it('genera un WebP del ancho pedido y lo reutiliza de la caché', async () => {
    const src = await makeImage('a.jpg', 1000, 500);
    const cache = join(dir, 'cache');
    const out = await getThumbnailPath(src, cache, 320);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(320);
    expect(meta.height).toBe(160);
    const again = await getThumbnailPath(src, cache, 320);
    expect(again).toBe(out);
  });

  it('no agranda imágenes más pequeñas que el ancho pedido', async () => {
    const src = await makeImage('small.jpg', 100, 100);
    const out = await getThumbnailPath(src, join(dir, 'cache'), 640);
    expect((await sharp(out).metadata()).width).toBe(100);
  });

  it('peticiones simultáneas comparten el mismo resultado', async () => {
    const src = await makeImage('b.jpg', 800, 800);
    const cache = join(dir, 'cache');
    const [a, b] = await Promise.all([
      getThumbnailPath(src, cache, 160),
      getThumbnailPath(src, cache, 160),
    ]);
    expect(a).toBe(b);
  });

  it('falla con un original inexistente o corrupto y no deja temporales', async () => {
    const cache = join(dir, 'cache');
    await expect(
      getThumbnailPath(join(dir, 'nope.jpg'), cache, 160)
    ).rejects.toBeTruthy();
    const bad = join(dir, 'bad.jpg');
    await fs.writeFile(bad, 'esto no es una imagen');
    await expect(getThumbnailPath(bad, cache, 160)).rejects.toBeTruthy();
    const left = await fs.readdir(join(cache, '160'));
    expect(left.filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
});
