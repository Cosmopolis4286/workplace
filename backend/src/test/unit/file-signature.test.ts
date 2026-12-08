import { BadRequestException, ExecutionContext } from '@nestjs/common';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  contentMatchesMimetype,
  detectFileKind,
} from '../../common/utils/file-signature.util';
import { VerifyUploadContentInterceptor } from '../../common/interceptors/verify-upload-content.interceptor';

const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1,
]);
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
]);
const GIF = Buffer.from('GIF89a......', 'latin1');
const WEBP = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1');
const MP4 = Buffer.from('\x00\x00\x00\x18ftypisom\x00\x00\x02\x00', 'latin1');
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
const HTML = Buffer.from('<html><script>alert(1)</script>', 'latin1');
const EXE = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00', 'latin1');

describe('detectFileKind', () => {
  it('reconoce las firmas permitidas', () => {
    expect(detectFileKind(JPEG)).toBe('image/jpeg');
    expect(detectFileKind(PNG)).toBe('image/png');
    expect(detectFileKind(GIF)).toBe('image/gif');
    expect(detectFileKind(WEBP)).toBe('image/webp');
    expect(detectFileKind(WEBM)).toBe('video/webm');
    expect(detectFileKind(MP4)).toBe('video/mp4');
  });
  it('rechaza HTML, ejecutables y vacíos', () => {
    expect(detectFileKind(HTML)).toBeNull();
    expect(detectFileKind(EXE)).toBeNull();
    expect(detectFileKind(Buffer.alloc(0))).toBeNull();
  });
});

describe('contentMatchesMimetype', () => {
  it('exige que contenido y tipo declarado coincidan', () => {
    expect(contentMatchesMimetype(PNG, 'image/png')).toBe(true);
    expect(contentMatchesMimetype(PNG, 'image/jpeg')).toBe(false);
    expect(contentMatchesMimetype(HTML, 'image/png')).toBe(false);
    expect(contentMatchesMimetype(MP4, 'video/quicktime')).toBe(true);
    expect(contentMatchesMimetype(MP4, 'image/gif')).toBe(false);
  });
});

describe('VerifyUploadContentInterceptor', () => {
  const run = async (req: object) => {
    const ctx = {
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
    const next = { handle: jest.fn().mockReturnValue('ok') };
    const result = await new VerifyUploadContentInterceptor().intercept(
      ctx,
      next
    );
    return { result, next };
  };

  it('deja pasar un archivo en memoria válido', async () => {
    const { next } = await run({
      file: { buffer: PNG, mimetype: 'image/png' },
    });
    expect(next.handle).toHaveBeenCalled();
  });

  it('rechaza un archivo en memoria con contenido falso', async () => {
    await expect(
      run({ file: { buffer: HTML, mimetype: 'image/png' } })
    ).rejects.toThrow(BadRequestException);
  });

  it('en disco: borra todos los archivos si alguno es falso', async () => {
    const good = join(tmpdir(), `good-${Date.now()}.png`);
    const bad = join(tmpdir(), `bad-${Date.now()}.png`);
    await fs.writeFile(good, PNG);
    await fs.writeFile(bad, HTML);
    await expect(
      run({
        files: [
          { path: good, mimetype: 'image/png' },
          { path: bad, mimetype: 'image/png' },
        ],
      })
    ).rejects.toThrow(BadRequestException);
    await expect(fs.access(good)).rejects.toBeTruthy();
    await expect(fs.access(bad)).rejects.toBeTruthy();
  });

  it('en disco: acepta campos múltiples válidos', async () => {
    const p = join(tmpdir(), `ok-${Date.now()}.jpg`);
    await fs.writeFile(p, JPEG);
    const { next } = await run({
      files: { frontImage: [{ path: p, mimetype: 'image/jpeg' }] },
    });
    expect(next.handle).toHaveBeenCalled();
    await fs.unlink(p);
  });
});
