import type { PlaceCategory } from './directory'

/** Una fila lista para enviar al servidor (lo que acepta POST /directory/admin/import). */
export interface ImportRow {
  name: string
  category: PlaceCategory
  phone?: string
  whatsapp?: string
  address?: string
  area?: string
  hours?: string
  notes?: string
}

export interface ParsedImport {
  /** Filas válidas, con el número de línea de la hoja de donde salieron. */
  rows: { source: number; row: ImportRow }[]
  /** Problemas por línea de la hoja (la 1 es la primera fila de datos). */
  problems: { source: number; message: string }[]
  /** Problema que impide importar todo (por ejemplo, falta la columna nombre). */
  fatal: string | null
}

const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim()

const HEADERS: Record<string, keyof ImportRow> = {
  nombre: 'name', name: 'name', lugar: 'name',
  categoria: 'category', category: 'category', tipo: 'category',
  telefono: 'phone', tel: 'phone', phone: 'phone',
  whatsapp: 'whatsapp', wsp: 'whatsapp', celular: 'whatsapp',
  direccion: 'address', address: 'address',
  zona: 'area', area: 'area', localidad: 'area', sector: 'area',
  horario: 'hours', hours: 'hours',
  notas: 'notes', nota: 'notes', observaciones: 'notes', notes: 'notes',
}

const CATEGORY_WORDS: [PlaceCategory, string[]][] = [
  ['PHARMACY', ['farmacia', 'farmacias', 'pharmacy']],
  ['HEALTH', ['salud', 'hospital', 'ambulatorio', 'clinica', 'medico', 'centro de salud', 'health']],
  ['EMERGENCY', ['emergencia', 'emergencias', 'policia', 'bomberos', 'proteccion civil', 'emergency']],
  ['GOVERNMENT', ['oficina', 'oficinas', 'gobierno', 'alcaldia', 'institucion', 'government']],
  ['UTILITY', ['servicio', 'servicios', 'servicio publico', 'electricidad', 'agua', 'gas', 'utility']],
  ['TRANSPORT', ['transporte', 'transport']],
  ['BANK', ['banco', 'bancos', 'bank']],
  ['OTHER', ['otro', 'otros', 'other']],
]

/** Categoría a partir del texto de la hoja («Farmacias», «salud», «BANK»…); null si no se reconoce. */
export function categoryFromText(text: string): PlaceCategory | null {
  const n = norm(text)
  if (!n) return null
  for (const [value, words] of CATEGORY_WORDS) {
    if (n === norm(value) || words.includes(n)) return value
  }
  return null
}

/** Lee texto separado por tabulador (pegado desde Excel), «;» o «,», con comillas. */
export function parseDelimited(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const count = (c: string) => firstLine.split(c).length - 1
  const delimiter = count('\t') > 0 ? '\t' : count(';') > count(',') ? ';' : ','

  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(cell); cell = ''
      rows.push(row); row = []
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

export function parseDirectoryImport(text: string): ParsedImport {
  const table = parseDelimited(text)
  const out: ParsedImport = { rows: [], problems: [], fatal: null }
  if (table.length < 2) {
    out.fatal = 'Pega o sube al menos la fila de títulos y un lugar.'
    return out
  }
  const columns = table[0].map((h) => HEADERS[norm(h)] ?? null)
  if (!columns.includes('name') || !columns.includes('category')) {
    out.fatal = 'La primera fila debe tener las columnas «nombre» y «categoría».'
    return out
  }

  table.slice(1).forEach((cells, i) => {
    const source = i + 1
    const raw: Partial<Record<keyof ImportRow, string>> = {}
    columns.forEach((key, idx) => {
      const v = (cells[idx] ?? '').trim()
      if (key && v) raw[key] = v
    })
    if (!raw.name || raw.name.length < 2) {
      out.problems.push({ source, message: 'Falta el nombre' })
      return
    }
    const category = categoryFromText(raw.category ?? '')
    if (!category) {
      out.problems.push({ source, message: `Categoría no reconocida: «${raw.category ?? ''}»` })
      return
    }
    out.rows.push({ source, row: { ...raw, name: raw.name, category } })
  })
  return out
}

/** Plantilla para descargar: títulos y un ejemplo claramente falso para borrar. */
export const IMPORT_TEMPLATE =
  'nombre;categoria;telefono;whatsapp;zona;direccion;horario;notas\n' +
  'Ejemplo: borra esta fila;farmacias;0287-0000000;;Casacoima centro;Calle principal;Lun-Sab 8:00-18:00;\n'
