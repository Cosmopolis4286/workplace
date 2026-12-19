// Cuenta de visitas a la tienda: una por pestaña y por página, no una por cada
// recarga o vuelta atrás. Lógica pura (storage y envío inyectados) para poder
// probarla sin navegador. El backend solo suma un contador diario.
interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function viewKey(slug: string, productId?: string | null): string {
  return `wp_view_${slug}${productId ? `_${productId}` : ''}`
}

/** true la primera vez que se pide en esta sesión del navegador. */
export function claimView(storage: KeyValueStorage | null, key: string): boolean {
  try {
    if (storage?.getItem(key)) return false
    storage?.setItem(key, '1')
  } catch {
    // Sin sessionStorage (modo privado): se cuenta, no se puede deduplicar.
  }
  return true
}

export async function trackStoreView(
  opts: { slug: string; productId?: string | null; storage: KeyValueStorage | null; send: (path: string, body: object) => Promise<unknown> },
): Promise<boolean> {
  if (!opts.slug || !claimView(opts.storage, viewKey(opts.slug, opts.productId))) return false
  try {
    await opts.send(
      `/catalog/store/${encodeURIComponent(opts.slug)}/view`,
      opts.productId ? { productId: opts.productId } : {},
    )
  } catch {
    // Medir nunca debe molestar al visitante.
  }
  return true
}

/** Un contacto (WhatsApp, red social o teléfono) por tienda y sesión; sin datos del visitante. */
export async function trackStoreContact(
  opts: { slug: string; storage: KeyValueStorage | null; send: (path: string, body: object) => Promise<unknown> },
): Promise<boolean> {
  if (!opts.slug || !claimView(opts.storage, `wp_contact_${opts.slug}`)) return false
  try {
    await opts.send(`/catalog/store/${encodeURIComponent(opts.slug)}/contact`, {})
  } catch {
    // Medir nunca debe molestar al visitante.
  }
  return true
}

/** sessionStorage, o null si el navegador no lo deja tocar (modo privado). */
export function safeSessionStorage(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}
