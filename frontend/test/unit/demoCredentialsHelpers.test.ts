import { describe, expect, it } from 'vitest'
import type { DemoCredential } from '../../composables/auth/useDemoCredentials'
import {
  demoKindOf,
  groupDemoCredentials,
  hasDemoPassword,
  kindsPresent,
} from '../../composables/auth/useDemoCredentialsHelpers'

function cred(over: Partial<DemoCredential>): DemoCredential {
  return {
    role: 'NORMAL',
    profileType: null,
    subtype: null,
    email: 'x@demo.com',
    password: 'Demo123',
    label: 'X',
    description: '',
    commerceName: null,
    ...over,
  }
}

describe('demoKindOf — etiqueta de cada cuenta', () => {
  it('el personal se identifica por su rol, aunque tenga el perfil Cliente (siempre activo)', () => {
    // Antes un Admin con perfil CUSTOMER se mostraba como «Comprador».
    expect(demoKindOf(cred({ role: 'ADMIN', profileType: 'CUSTOMER' })).label).toBe('Admin')
    expect(demoKindOf(cred({ role: 'SUPERADMIN', profileType: 'CUSTOMER' })).label).toBe('Superadmin')
    expect(demoKindOf(cred({ role: 'ADMIN', profileType: null })).label).toBe('Admin')
  })

  it('un usuario normal es «Cliente», tenga o no el perfil Cliente cargado', () => {
    expect(demoKindOf(cred({ profileType: 'CUSTOMER' })).label).toBe('Cliente')
    expect(demoKindOf(cred({ profileType: null })).label).toBe('Cliente')
  })

  it('distingue comercio, freelancer, trabajador autónomo y busca empleo', () => {
    expect(demoKindOf(cred({ role: 'PROFESIONAL', profileType: 'BUSINESS' })).label).toBe('Comercio')
    expect(demoKindOf(cred({ role: 'PROFESIONAL', profileType: 'PROFESSIONAL', subtype: 'FREELANCER' })).label).toBe('Freelancer')
    expect(demoKindOf(cred({ role: 'PROFESIONAL', profileType: 'PROFESSIONAL', subtype: 'SERVICE_PROVIDER' })).label).toBe('Trabajador autónomo')
    expect(demoKindOf(cred({ profileType: 'JOB_SEEKER' })).label).toBe('Busca empleo')
  })

  it('un profesional sin perfil activo se marca, no se disfraza de cliente', () => {
    expect(demoKindOf(cred({ role: 'PROFESIONAL', profileType: null })).label).toBe('Profesional sin perfil')
  })
})

describe('groupDemoCredentials — orden y grupos', () => {
  const list = [
    cred({ email: 'cliente@demo.com', label: 'Luis', profileType: 'CUSTOMER' }),
    cred({ email: 'admin@demo.com', label: 'Admin Demo', role: 'ADMIN', profileType: 'CUSTOMER' }),
    cred({ email: 'costura@demo.com', label: 'Ana', role: 'PROFESIONAL', profileType: 'PROFESSIONAL', subtype: 'SERVICE_PROVIDER' }),
    cred({ email: 'tienda@demo.com', label: 'Panadería', role: 'PROFESIONAL', profileType: 'BUSINESS' }),
    cred({ email: 'root@demo.com', label: 'Super', role: 'SUPERADMIN' }),
    cred({ email: 'free@demo.com', label: 'Bea', role: 'PROFESIONAL', profileType: 'PROFESSIONAL', subtype: 'FREELANCER' }),
  ]

  it('ordena Equipo → Negocios → Prestadores → Clientes', () => {
    expect(groupDemoCredentials(list).map(g => g.key)).toEqual(['staff', 'business', 'providers', 'clients'])
  })

  it('dentro de un grupo ordena por tipo y luego por nombre', () => {
    const [staff, , providers] = groupDemoCredentials(list)
    expect(staff.items.map(i => i.cred.label)).toEqual(['Super', 'Admin Demo'])
    expect(providers.items.map(i => i.kind.label)).toEqual(['Trabajador autónomo', 'Freelancer'])
  })

  it('la última cuenta usada va arriba, sola, y no se repite en su grupo', () => {
    const groups = groupDemoCredentials(list, 'costura@demo.com')
    expect(groups[0].key).toBe('recent')
    expect(groups[0].items.map(i => i.cred.email)).toEqual(['costura@demo.com'])
    const all = groups.flatMap(g => g.items.map(i => i.cred.email))
    expect(all.filter(e => e === 'costura@demo.com')).toHaveLength(1)
    expect(all).toHaveLength(list.length)
  })

  it('una última cuenta que ya no existe se ignora', () => {
    expect(groupDemoCredentials(list, 'borrada@demo.com')[0].key).toBe('staff')
  })

  it('no inventa grupos vacíos', () => {
    expect(groupDemoCredentials([list[0]]).map(g => g.key)).toEqual(['clients'])
    expect(groupDemoCredentials([])).toEqual([])
  })
})

describe('leyenda y contraseña', () => {
  it('la leyenda solo trae los tipos que hay en la lista', () => {
    const kinds = kindsPresent([cred({ role: 'ADMIN' }), cred({ profileType: 'CUSTOMER' })])
    expect(kinds.map(k => k.label)).toEqual(['Admin', 'Cliente'])
  })

  it('sin contraseña no se puede entrar', () => {
    expect(hasDemoPassword(cred({ password: 'Demo123' }))).toBe(true)
    expect(hasDemoPassword(cred({ password: null }))).toBe(false)
    expect(hasDemoPassword(cred({ password: '' }))).toBe(false)
  })
})
