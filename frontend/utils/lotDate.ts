/** «mar 23 dic, 4:30 p. m.» en la hora del teléfono. */
export function shortDate(value: string | Date): string {
  return new Date(value).toLocaleString('es-VE', {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  })
}
