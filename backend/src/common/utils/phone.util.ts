import { BadRequestException } from '@nestjs/common';

/** Teléfono móvil venezolano a E.164 (+584XXXXXXXXX); 400 si no es válido. */
export function normalizeVenezuelanPhone(value: string): string {
  const digits = String(value ?? '').replace(/[\s()-]/g, '');
  const normalized = digits.startsWith('00')
    ? `+${digits.slice(2)}`
    : digits.startsWith('+')
      ? digits
      : digits.startsWith('58')
        ? `+${digits}`
        : digits.startsWith('0')
          ? `+58${digits.slice(1)}`
          : `+58${digits}`;

  // Numero movil venezolano E.164: +58 y diez digitos nacionales.
  if (!/^\+584\d{9}$/.test(normalized)) {
    throw new BadRequestException(
      'Introduce un número móvil venezolano válido, por ejemplo +584121234567'
    );
  }
  return normalized;
}
