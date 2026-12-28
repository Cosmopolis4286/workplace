import { join } from 'path';
import { existsSync, mkdirSync, promises as fs } from 'fs';

// Foto de prueba de entrega: muestra la puerta/casa del cliente, así que va
// fuera de uploads/ (público) y solo se sirve autenticada a quien puede ver la
// entrega (cliente, repartidor y comercio).
export const PROOF_DIR = join(
  process.cwd(),
  'private-uploads',
  'delivery-proofs'
);
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;

// La extensión sale del tipo MIME validado, nunca del nombre del cliente.
export const PROOF_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export function ensureProofDir() {
  if (!existsSync(PROOF_DIR)) mkdirSync(PROOF_DIR, { recursive: true });
}

/** Solo nombres generados por nosotros (sin rutas). */
export function isSafeProofName(name?: string | null): name is string {
  return !!name && /^[\w-]+\.(jpg|png|webp)$/.test(name);
}

/** Borra una foto (best-effort: nunca rompe la operación). */
export async function deleteProofFile(name?: string | null) {
  if (!isSafeProofName(name)) return;
  await fs.unlink(join(PROOF_DIR, name)).catch(() => undefined);
}
