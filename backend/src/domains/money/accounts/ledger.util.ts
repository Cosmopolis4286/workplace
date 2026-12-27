/**
 * Teléfono móvil venezolano en la forma canónica (+584XXXXXXXXX) a partir de
 * cómo lo escribió el comercio ("0412-123 4567", "58412…", "+58 412…"). Null
 * si no se puede leer como móvil venezolano: ahí no se enlaza a nadie.
 */
export function ledgerPhone(raw: string | null | undefined): string | null {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('58') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11)
    digits = digits.slice(1);
  return /^4\d{9}$/.test(digits) ? `+58${digits}` : null;
}

/** Los 10 dígitos nacionales de un +584…, para comparar contra el teléfono libre del comercio. */
export function ledgerPhoneTail(e164: string): string {
  return e164.replace(/\D/g, '').slice(-10);
}

export interface LedgerIdentity {
  phone: string | null;
  phoneVerifiedAt: Date | null;
  email: string;
  emailVerified: boolean;
}

/**
 * Con qué se reconoce a una persona en la libreta de un comercio: solo con
 * datos que verificó (teléfono por OTP, correo confirmado). Si no, cualquiera
 * escribiendo un número ajeno al registrarse vería deudas que no son suyas.
 */
export function verifiedContacts(u: LedgerIdentity): {
  phone: string | null;
  email: string | null;
} {
  return {
    phone: u.phoneVerifiedAt ? ledgerPhone(u.phone) : null,
    email: u.emailVerified ? u.email.trim().toLowerCase() : null,
  };
}
