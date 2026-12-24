import { describe, expect, it } from 'vitest'
import { headerLabels, labelCells } from '../../utils/stackTable'

function table(html: string): HTMLTableElement {
  document.body.innerHTML = `<table>${html}</table>`
  return document.querySelector('table')!
}
const labels = (t: HTMLTableElement, row = 0) =>
  Array.from(t.tBodies[0].rows[row].cells).map((c) => c.getAttribute('data-label'))

describe('headerLabels', () => {
  it('lee el texto de cada encabezado sin espacios de más', () => {
    const t = table('<thead><tr><th> Producto </th><th>Costo\n  histórico</th><th></th></tr></thead>')
    expect(headerLabels(t)).toEqual(['Producto', 'Costo histórico', ''])
  })
  it('un encabezado con colspan ocupa varias columnas', () => {
    const t = table('<thead><tr><th colspan="2">Montos</th><th>Estado</th></tr></thead>')
    expect(headerLabels(t)).toEqual(['Montos', 'Montos', 'Estado'])
  })
  it('sin encabezado devuelve vacío', () => {
    expect(headerLabels(table('<tbody><tr></tr></tbody>'))).toEqual([])
  })
})

describe('labelCells', () => {
  const head = '<thead><tr><th>Producto</th><th>Precio</th><th>Stock</th></tr></thead>'

  it('etiqueta cada celda con el nombre de su columna', () => {
    const t = table(`${head}<tbody><tr><td>Arroz</td><td>$2</td><td>5</td></tr><tr><td>Harina</td><td>$3</td><td>9</td></tr></tbody>`)
    expect(labelCells(t)).toBe(6)
    expect(labels(t, 0)).toEqual(['Producto', 'Precio', 'Stock'])
    expect(labels(t, 1)).toEqual(['Producto', 'Precio', 'Stock'])
  })

  it('no toca el estado vacío (una celda que abarca todo)', () => {
    const t = table(`${head}<tbody><tr><td colspan="3">Sin resultados</td></tr></tbody>`)
    expect(labelCells(t)).toBe(0)
    expect(labels(t)).toEqual([null])
  })

  it('respeta el colspan de las celdas para no desfasar las siguientes', () => {
    const t = table(`${head}<tbody><tr><td colspan="2">Arroz $2</td><td>5</td></tr></tbody>`)
    labelCells(t)
    expect(labels(t)).toEqual(['Producto', 'Stock'])
  })

  it('es idempotente y re-etiqueta cuando llegan filas nuevas', () => {
    const t = table(`${head}<tbody><tr><td>A</td><td>1</td><td>2</td></tr></tbody>`)
    expect(labelCells(t)).toBe(3)
    expect(labelCells(t)).toBe(0)
    t.tBodies[0].insertAdjacentHTML('beforeend', '<tr><td>B</td><td>3</td><td>4</td></tr>')
    expect(labelCells(t)).toBe(3)
  })

  it('una columna sin texto (íconos) queda con etiqueta vacía', () => {
    const t = table('<thead><tr><th>Nombre</th><th></th></tr></thead><tbody><tr><td>Ana</td><td><button>x</button></td></tr></tbody>')
    labelCells(t)
    expect(labels(t)).toEqual(['Nombre', ''])
  })

  it('sin encabezado no etiqueta nada', () => {
    const t = table('<tbody><tr><td>a</td></tr></tbody>')
    expect(labelCells(t)).toBe(0)
  })
})
