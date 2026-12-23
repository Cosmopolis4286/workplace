import { describe, expect, it } from 'vitest'
import { findActiveTo, isUnder, normalizeText, searchNavItems, type SidebarSection } from '../../utils/sidebarNav'

const sections: SidebarSection[] = [
  {
    id: 'sales',
    label: 'Ventas & Analytics',
    items: [
      { id: 'sales', to: '/sales', label: 'Ventas', icon: 'sales' },
      { id: 'reports', to: '/reports', label: 'Reportes', icon: 'reports' },
    ],
  },
  {
    id: 'admin',
    label: 'Personas',
    items: [
      { id: 'users', to: '/users', label: 'Usuarios', icon: 'users_admin' },
      { id: 'reports-admin', to: '/reports-admin', label: 'Reportes de usuarios', icon: 'report_issue' },
      { id: 'billing', to: '/billing', label: 'Facturación', icon: 'billing' },
    ],
  },
]

describe('sidebarNav', () => {
  it('normaliza tildes y mayúsculas', () => {
    expect(normalizeText('  Facturación ')).toBe('facturacion')
  })

  it('una ruta cuelga de su ítem pero no de uno parecido', () => {
    expect(isUnder('/users', '/users')).toBe(true)
    expect(isUnder('/users/123', '/users')).toBe(true)
    expect(isUnder('/reports-admin', '/reports')).toBe(false)
    expect(isUnder('/usersx', '/users')).toBe(false)
  })

  it('el ítem activo es el de ruta más específica', () => {
    const items = sections.flatMap((s) => s.items)
    expect(findActiveTo('/users/123', items)).toBe('/users')
    expect(findActiveTo('/reports-admin', items)).toBe('/reports-admin')
    expect(findActiveTo('/reports', items)).toBe('/reports')
    expect(findActiveTo('/otra', items)).toBeNull()
    expect(findActiveTo('/a/b/c', [{ to: '/a' }, { to: '/a/b' }])).toBe('/a/b')
  })

  it('busca sin tildes y por varias palabras', () => {
    expect(searchNavItems(sections, 'facturacion').map((h) => h.item.id)).toEqual(['billing'])
    expect(searchNavItems(sections, 'reportes usu').map((h) => h.item.id)).toEqual(['reports-admin'])
    expect(searchNavItems(sections, 'zzz')).toEqual([])
    expect(searchNavItems(sections, '   ')).toEqual([])
  })

  it('también encuentra por el nombre de la sección y pone primero lo que empieza igual', () => {
    expect(searchNavItems(sections, 'personas').map((h) => h.item.id)).toEqual(['users', 'reports-admin', 'billing'])
    // "rep": Reportes empieza por rep; "Reportes de usuarios" también, por orden del menú
    expect(searchNavItems(sections, 'rep').map((h) => h.item.id)).toEqual(['reports', 'reports-admin'])
    expect(searchNavItems(sections, 'usu')[0].item.id).toBe('users')
    expect(searchNavItems(sections, 'usu')[0].sectionLabel).toBe('Personas')
  })
})
