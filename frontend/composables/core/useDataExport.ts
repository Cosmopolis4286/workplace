// Exportación de datos a archivo — consolida el patrón Blob→createObjectURL
// →click→revokeObjectURL que antes vivía triplicado (reports.vue, sales.vue,
// useAnalytics.ts) y la construcción manual de CSV con comillas que vivía
// duplicada (StockReportModal.vue, inventory.vue).
import { saveBlob } from '../../utils/nativeFile'

// En la web descarga; en la APK abre la hoja de compartir (el WebView no
// descarga). Un fallo al guardar no debe romper la pantalla que exporta.
function downloadBlob(blob: Blob, filename: string) {
  saveBlob(blob, filename).catch((err) => console.error('No se pudo guardar el archivo:', err))
}

function dateStamp(): string {
  return new Date().toISOString().split('T')[0]
}

export function useDataExport() {
  function exportJSON(name: string, data: unknown) {
    if (data === null || data === undefined) return
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    downloadBlob(blob, `${name}-${dateStamp()}.json`)
  }

  // CSV para Excel: BOM UTF-8 (acentos), comillas escapadas y números sin
  // comillas. Se separa con ";" porque Excel en español usa la coma como
  // decimal y no abriría bien un CSV con ",".
  function exportCSV(name: string, rows: Record<string, string | number>[]) {
    if (rows.length === 0) return
    const cell = (v: string | number) => {
      if (typeof v === 'number') return String(v).replace('.', ',')
      // Evita que una celda que empieza con = + - @ se ejecute como fórmula.
      const text = /^[=+\-@]/.test(v) ? `'${v}` : v
      return `"${text.replace(/"/g, '""')}"`
    }
    const csv = [
      Object.keys(rows[0]).map(k => cell(k)).join(';'),
      ...rows.map((row) => Object.values(row).map(cell).join(';')),
    ].join('\r\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
    downloadBlob(blob, `${name}-${dateStamp()}.csv`)
  }

  return { exportJSON, exportCSV }
}
