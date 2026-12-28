export const PROOF_MAX_BYTES = 5 * 1024 * 1024
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']

/** Validación previa a subir: devuelve el mensaje de error o null si sirve. */
export function proofFileError(file: { type: string; size: number }): string | null {
  if (!ALLOWED.includes(file.type)) return 'La foto debe ser JPG, PNG o WebP'
  if (file.size > PROOF_MAX_BYTES) return 'La foto pesa más de 5 MB. Toma una de menor resolución.'
  return null
}
