/**
 * Firma real de un archivo subido (magic numbers). Multer solo conoce el
 * `mimetype` que declara el cliente: un ejecutable, un HTML o un SVG con
 * script renombrado como "foto.png" pasaría el filtro y se serviría desde
 * /uploads. Aquí se mira el contenido.
 */

export type DetectedKind =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif'
  | 'video/webm'
  | 'video/mp4'; // familia ISO-BMFF (mp4 y quicktime/mov)

export const HEADER_BYTES = 16;

const ascii = (b: Buffer, start: number, end: number) =>
  b.toString('latin1', start, end);

export function detectFileKind(head: Buffer): DetectedKind | null {
  if (
    head.length >= 3 &&
    head[0] === 0xff &&
    head[1] === 0xd8 &&
    head[2] === 0xff
  )
    return 'image/jpeg';
  if (
    head.length >= 8 &&
    head[0] === 0x89 &&
    ascii(head, 1, 4) === 'PNG' &&
    head[4] === 0x0d &&
    head[5] === 0x0a &&
    head[6] === 0x1a &&
    head[7] === 0x0a
  )
    return 'image/png';
  if (head.length >= 6 && /^GIF8[79]a$/.test(ascii(head, 0, 6)))
    return 'image/gif';
  if (
    head.length >= 12 &&
    ascii(head, 0, 4) === 'RIFF' &&
    ascii(head, 8, 12) === 'WEBP'
  )
    return 'image/webp';
  if (
    head.length >= 4 &&
    head[0] === 0x1a &&
    head[1] === 0x45 &&
    head[2] === 0xdf &&
    head[3] === 0xa3
  )
    return 'video/webm';
  if (head.length >= 12 && ascii(head, 4, 8) === 'ftyp') return 'video/mp4';
  return null;
}

/** ¿El contenido real corresponde al tipo que declaró el cliente? */
export function contentMatchesMimetype(
  head: Buffer,
  declaredMimetype: string
): boolean {
  const kind = detectFileKind(head);
  if (!kind) return false;
  if (kind === 'video/mp4') {
    return (
      declaredMimetype === 'video/mp4' || declaredMimetype === 'video/quicktime'
    );
  }
  return kind === declaredMimetype;
}
