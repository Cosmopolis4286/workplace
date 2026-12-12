/**
 * Código de barras (GTIN-8/12/13/14, el EAN/UPC de los envases). Dos tiendas
 * que cargan el mismo GTIN venden exactamente el mismo producto, aunque lo
 * nombren distinto: es la forma exacta de compararlos.
 */

/** Dígito verificador GS1 (módulo 10) de un GTIN completo. */
function hasValidCheckDigit(digits: string): boolean {
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    // Desde la derecha del cuerpo, los pesos alternan 3, 1, 3, 1…
    const weight = (body.length - i) % 2 === 1 ? 3 : 1;
    sum += Number(body[i]) * weight;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/**
 * GTIN solo con dígitos, o `null` si no es un código válido (largo distinto de
 * 8/12/13/14 o dígito verificador incorrecto). Acepta espacios y guiones.
 */
export function normalizeGtin(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/[\s-]+/g, '');
  if (!/^\d+$/.test(digits)) return null;
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  return hasValidCheckDigit(digits) ? digits : null;
}

/**
 * Forma canónica para comparar: se rellena con ceros a 14 dígitos, así el
 * UPC-A (12) de un envase y su EAN-13 (con un 0 delante) son el mismo producto.
 */
export function canonicalGtin(raw: string | null | undefined): string | null {
  const gtin = normalizeGtin(raw);
  return gtin ? gtin.padStart(14, '0') : null;
}

/**
 * Todas las formas con las que puede estar guardado el mismo GTIN (8, 12, 13
 * o 14 dígitos, según cuántos ceros iniciales tenga), para buscarlo en la base.
 */
export function gtinVariants(raw: string | null | undefined): string[] {
  const canonical = canonicalGtin(raw);
  if (!canonical) return [];
  return [8, 12, 13, 14]
    .filter((len) => /^0*$/.test(canonical.slice(0, 14 - len)))
    .map((len) => canonical.slice(14 - len));
}
