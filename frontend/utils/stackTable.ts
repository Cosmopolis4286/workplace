/**
 * Tablas que en el celular se vuelven tarjetas.
 *
 * El CSS (`.table-stack` en assets/css/main.css) apila cada fila como una
 * tarjeta; este código le pone a cada celda el nombre de su columna
 * (`data-label`) para que la tarjeta diga «Precio: $5» y no un número suelto.
 * Se copia del `<thead>`, así que la tabla no necesita cambiar su contenido.
 */

/** Texto de cada columna del encabezado, en orden (vacío si es solo un ícono). */
export function headerLabels(table: HTMLTableElement): string[] {
  // Solo el <thead>: sin él no hay nombres de columna y no se adivina (una fila de datos no es un encabezado).
  const headerRow = table.tHead?.rows[0]
  if (!headerRow) return []
  const labels: string[] = []
  for (const cell of Array.from(headerRow.cells)) {
    const text = (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
    // Un encabezado con colspan ocupa varias columnas: se repite para no desfasar el resto.
    for (let i = 0; i < Math.max(1, cell.colSpan); i++) labels.push(text)
  }
  return labels
}

/**
 * Pone `data-label` en las celdas del cuerpo según su columna. Las filas de
 * una sola celda que abarca varias columnas (estado vacío, «cargando…») se
 * dejan como están. Devuelve cuántas celdas etiquetó.
 */
export function labelCells(table: HTMLTableElement): number {
  const labels = headerLabels(table)
  if (!labels.length) return 0
  let count = 0
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      if (row.cells.length === 1 && row.cells[0].colSpan > 1) continue
      let col = 0
      for (const cell of Array.from(row.cells)) {
        const label = labels[col] ?? ''
        if (cell.getAttribute('data-label') !== label) {
          cell.setAttribute('data-label', label)
          count++
        }
        col += Math.max(1, cell.colSpan)
      }
    }
  }
  return count
}
