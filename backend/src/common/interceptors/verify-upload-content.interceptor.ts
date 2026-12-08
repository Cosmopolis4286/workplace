import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { promises as fs } from 'fs';
import {
  HEADER_BYTES,
  contentMatchesMimetype,
} from '../utils/file-signature.util';

type UploadedFile = Express.Multer.File;

/**
 * Se coloca DESPUÉS del interceptor de Multer
 * (`@UseInterceptors(FileInterceptor(...), VerifyUploadContentInterceptor)`).
 * Comprueba que el contenido de cada archivo sea del tipo declarado; si
 * alguno no lo es, borra todos los archivos de la petición y responde 400.
 * Soporta almacenamiento en disco y en memoria.
 */
@Injectable()
export class VerifyUploadContentInterceptor implements NestInterceptor {
  async intercept(
    context: ExecutionContext,
    next: CallHandler
  ): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest();
    const files = collectFiles(req);

    let invalid = false;
    for (const file of files) {
      const head = await readHead(file);
      if (!head || !contentMatchesMimetype(head, file.mimetype)) {
        invalid = true;
        break;
      }
    }

    if (invalid) {
      await Promise.all(
        files.map((f) =>
          f.path ? fs.unlink(f.path).catch(() => undefined) : undefined
        )
      );
      throw new BadRequestException(
        'El contenido del archivo no coincide con su tipo (¿está corrupto o renombrado?)'
      );
    }
    return next.handle();
  }
}

export function collectFiles(req: {
  file?: UploadedFile;
  files?: UploadedFile[] | Record<string, UploadedFile[]>;
}): UploadedFile[] {
  const out: UploadedFile[] = [];
  if (req.file) out.push(req.file);
  if (Array.isArray(req.files)) out.push(...req.files);
  else if (req.files)
    for (const list of Object.values(req.files)) out.push(...list);
  return out;
}

async function readHead(file: UploadedFile): Promise<Buffer | null> {
  if (file.buffer) return file.buffer.subarray(0, HEADER_BYTES);
  if (!file.path) return null;
  let handle: fs.FileHandle | undefined;
  try {
    handle = await fs.open(file.path, 'r');
    const buf = Buffer.alloc(HEADER_BYTES);
    const { bytesRead } = await handle.read(buf, 0, HEADER_BYTES, 0);
    return buf.subarray(0, bytesRead);
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}
