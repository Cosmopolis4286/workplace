import { describe, expect, it } from 'vitest'
import { buildPrivacyRows } from '../../utils/privacySummary'

const base = { firstName: 'Ana', lastName: 'Pérez', avatar: '/uploads/a.jpg', username: 'ana' }
const byId = (rows: ReturnType<typeof buildPrivacyRows>, id: string) => rows.find((r) => r.id === id)!

describe('buildPrivacyRows', () => {
  it('una cuenta sin tienda muestra nombre, foto y perfil público', () => {
    const rows = buildPrivacyRows(base)
    expect(rows.map((r) => r.id)).toEqual(['name', 'photo', 'profile'])
    expect(byId(rows, 'name').value).toBe('Ana Pérez')
    expect(byId(rows, 'name').note).toContain('No se puede cambiar')
    expect(byId(rows, 'profile')).toMatchObject({ value: '@ana', visible: true })
    expect(byId(rows, 'profile').action?.to).toBe('/p/ana')
  })

  it('sin @usuario no hay enlace público y se invita a elegirlo', () => {
    const row = byId(buildPrivacyRows({ ...base, username: null }), 'profile')
    expect(row.visible).toBe(false)
    expect(row.action?.to).toBe('/profile')
  })

  it('sin foto lo dice y ofrece agregarla', () => {
    const row = byId(buildPrivacyRows({ ...base, avatar: null }), 'photo')
    expect(row).toMatchObject({ value: 'Sin foto', visible: false })
    expect(row.action?.label).toBe('Agregar')
  })

  it('con tienda: por defecto es pública y el contacto es visible', () => {
    const rows = buildPrivacyRows({ ...base, store: {} })
    expect(byId(rows, 'store')).toMatchObject({ value: 'Visible para todos', visible: true })
    expect(byId(rows, 'storeContact')).toMatchObject({ value: 'Visibles', visible: true })
  })

  it('el contacto se oculta si el dueño lo apaga', () => {
    const row = byId(buildPrivacyRows({ ...base, store: { showPublicContact: false } }), 'storeContact')
    expect(row).toMatchObject({ value: 'Ocultos', visible: false })
    expect(row.action).toBeDefined()
  })

  it('si el administrador apagó el contacto público, se explica y no se ofrece cambiarlo', () => {
    const row = byId(buildPrivacyRows({ ...base, store: {}, globalPublicContact: false }), 'storeContact')
    expect(row.visible).toBe(false)
    expect(row.note).toContain('plataforma')
    expect(row.action).toBeUndefined()
  })

  it('una tienda oculta oculta también su contacto', () => {
    const rows = buildPrivacyRows({ ...base, store: { isPublic: false } })
    expect(byId(rows, 'store')).toMatchObject({ value: 'Oculta', visible: false })
    expect(byId(rows, 'storeContact')).toMatchObject({ visible: false })
    expect(byId(rows, 'storeContact').note).toContain('oculta')
  })

  it('sin nombre no inventa nada', () => {
    expect(byId(buildPrivacyRows({}), 'name').value).toBe('—')
  })
})
