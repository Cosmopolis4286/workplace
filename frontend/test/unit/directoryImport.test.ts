import { describe, it, expect } from 'vitest'
import { categoryFromText, parseDelimited, parseDirectoryImport } from '../../utils/directoryImport'

describe('categoryFromText', () => {
  it('reconoce palabras en español, sin tildes ni mayúsculas, y el nombre interno', () => {
    expect(categoryFromText('Farmacias')).toBe('PHARMACY')
    expect(categoryFromText(' policía ')).toBe('EMERGENCY')
    expect(categoryFromText('Centro de Salud')).toBe('HEALTH')
    expect(categoryFromText('BANK')).toBe('BANK')
    expect(categoryFromText('panadería')).toBeNull()
    expect(categoryFromText('')).toBeNull()
  })
})

describe('parseDelimited', () => {
  it('detecta tabulador, punto y coma y coma, y respeta las comillas', () => {
    expect(parseDelimited('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']])
    expect(parseDelimited('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']])
    expect(parseDelimited('a,b\n"x, y",2')).toEqual([['a', 'b'], ['x, y', '2']])
    expect(parseDelimited('a,b\n"dice ""hola""",2')).toEqual([['a', 'b'], ['dice "hola"', '2']])
  })

  it('ignora líneas vacías y el BOM, y entiende saltos de Windows', () => {
    expect(parseDelimited('\uFEFFa;b\r\n\r\n1;2\r\n')).toEqual([['a', 'b'], ['1', '2']])
  })
})

describe('parseDirectoryImport', () => {
  const sheet = [
    'Nombre;Categoría;Teléfono;Zona;Horario',
    'Farmacia Sur;farmacias;0287-222 3333;Casacoima centro;Lun-Sab 8-18',
    ';salud;0287-1;;',
    'Bomberos;bomberiles;171;;',
    'Hospital;salud;;Sierra Imataca;24 horas',
  ].join('\n')

  it('arma las filas buenas y avisa de las malas con su número', () => {
    const r = parseDirectoryImport(sheet)
    expect(r.fatal).toBeNull()
    expect(r.rows.map((x) => x.row.name)).toEqual(['Farmacia Sur', 'Hospital'])
    expect(r.rows[0].row).toEqual({
      name: 'Farmacia Sur',
      category: 'PHARMACY',
      phone: '0287-222 3333',
      area: 'Casacoima centro',
      hours: 'Lun-Sab 8-18',
    })
    expect(r.rows[1].source).toBe(4)
    expect(r.problems).toEqual([
      { source: 2, message: 'Falta el nombre' },
      { source: 3, message: 'Categoría no reconocida: «bomberiles»' },
    ])
  })

  it('sin las columnas obligatorias o sin datos no se importa nada', () => {
    expect(parseDirectoryImport('nombre;telefono\nX;1').fatal).toContain('categoría')
    expect(parseDirectoryImport('nombre;categoria').fatal).toContain('al menos')
  })
})
