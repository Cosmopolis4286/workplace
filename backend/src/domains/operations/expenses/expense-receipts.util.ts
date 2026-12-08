import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { promises as fs } from 'fs';

// Fotos de recibos: pueden traer datos fiscales/bancarios del comercio, así que
// van fuera de uploads/ (público) y solo se sirven autenticadas al comercio
// dueño (GET /expenses/:id/receipt-image). Las viejas en uploads/expenses se
// siguen sirviendo por ese endpoint; la ruta pública está bloqueada en main.ts.
export const RECEIPTS_DIR = join(process.cwd(), 'private-uploads', 'expenses');
export const LEGACY_RECEIPTS_DIR = join(process.cwd(), 'uploads', 'expenses');
export const PRIVATE_PREFIX = 'private-expense-receipts/';
export const LEGACY_PREFIX = '/uploads/expenses/';

// La extensión sale del tipo MIME validado, nunca del nombre que manda el
// cliente (un "x.html" con mimetype image/png se serviría como HTML).
export const RECEIPT_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

export function ensureReceiptsDir() {
  if (!existsSync(RECEIPTS_DIR)) mkdirSync(RECEIPTS_DIR, { recursive: true });
}

/** Borra la foto de un recibo (best-effort: nunca rompe la operación). */
export async function deleteReceiptFile(receipt?: string | null) {
  if (!receipt) return;
  const [root, prefix] = receipt.startsWith(PRIVATE_PREFIX)
    ? [RECEIPTS_DIR, PRIVATE_PREFIX]
    : receipt.startsWith(LEGACY_PREFIX)
      ? [LEGACY_RECEIPTS_DIR, LEGACY_PREFIX]
      : [null, null];
  const filename = prefix ? receipt.slice(prefix.length) : '';
  if (!root || !/^[\w.-]+$/.test(filename)) return;
  await fs.unlink(join(root, filename)).catch(() => undefined);
}
