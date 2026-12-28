import { useApi } from '../core/useApi'

// La foto de prueba de entrega es privada: se sube y se pide autenticada.
export function useDeliveryProof() {
  const { get, post } = useApi()

  async function uploadProof(deliveryId: string, file: File) {
    const form = new FormData()
    form.append('photo', file)
    return post<{ hasProof: boolean }>(`/delivery/driver/${deliveryId}/proof`, form)
  }

  async function openProof(deliveryId: string) {
    const blob = await get<Blob>(`/delivery/${deliveryId}/proof-image`, { parseAs: 'blob' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  return { uploadProof, openProof }
}
