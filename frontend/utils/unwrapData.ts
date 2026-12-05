/**
 * Varios endpoints (empleos, etc.) responden `{ data: ... }` y otros devuelven
 * el objeto directo. Esto da siempre el contenido, para no guardar el sobre
 * en una lista (la tarjeta se renderiza sin título ni etiquetas y rompe).
 */
export function unwrapData<T>(response: { data: T } | T): T {
  if (
    response !== null &&
    typeof response === 'object' &&
    !Array.isArray(response) &&
    'data' in response &&
    Object.keys(response).length === 1
  ) {
    return (response as { data: T }).data
  }
  return response as T
}
