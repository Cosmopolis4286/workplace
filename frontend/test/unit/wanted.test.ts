import { describe, it, expect } from 'vitest'
import { isValidWantedText, isWantedOpen, wantedLinkLabel, wantedResponderName, wantedStateLabel, wantedStoreLink, wantedTextFromSearch } from '../../utils/wanted'

const NOW = new Date('2026-12-19T12:00:00Z').getTime()
const inDays = (d: number) => new Date(NOW + d * 86400000).toISOString()
const resp = (id: string) => ({ id, message: null, createdAt: inDays(0), commerce: { id, name: 'X', slug: null } })

describe('se busca', () => {
  it('valida el texto', () => {
    expect(isValidWantedText('gas')).toBe(false)
    expect(isValidWantedText('  Cilindro   de gas ')).toBe(true)
    expect(isValidWantedText('x'.repeat(201))).toBe(false)
  })

  it('describe el estado de la búsqueda', () => {
    expect(wantedStateLabel({ status: 'OPEN', expiresAt: inDays(5), responses: [] }, NOW)).toBe('sin respuestas todavía · quedan 5 días')
    expect(wantedStateLabel({ status: 'OPEN', expiresAt: inDays(1), responses: [resp('a')] }, NOW)).toBe('1 respuesta · vence mañana')
    expect(wantedStateLabel({ status: 'OPEN', expiresAt: inDays(3), responses: [resp('a'), resp('b')] }, NOW)).toContain('2 respuestas')
    expect(wantedStateLabel({ status: 'CLOSED', expiresAt: inDays(3), responses: [] }, NOW)).toBe('Cerrada')
    expect(wantedStateLabel({ status: 'OPEN', expiresAt: inDays(-1), responses: [] }, NOW)).toBe('Vencida')
  })

  it('abierta solo si no está cerrada ni vencida', () => {
    expect(isWantedOpen({ status: 'OPEN', expiresAt: inDays(1) }, NOW)).toBe(true)
    expect(isWantedOpen({ status: 'OPEN', expiresAt: inDays(-1) }, NOW)).toBe(false)
    expect(isWantedOpen({ status: 'CLOSED', expiresAt: inDays(1) }, NOW)).toBe(false)
  })

  it('enlace de la tienda solo con slug', () => {
    expect(wantedStoreLink({ commerce: { id: '1', name: 'A', slug: 'bodega' } })).toBe('/loja/bodega')
    expect(wantedStoreLink({ commerce: { id: '1', name: 'A', slug: null } })).toBeNull()
  })

  it('un prestador sin tienda enlaza a su servicio y se nombra con él', () => {
    const r = { commerce: null, service: { id: 'sv-1', name: 'Reparación de neveras' }, provider: { firstName: 'Luis' } }
    expect(wantedStoreLink(r)).toBe('/servicio/sv-1')
    expect(wantedResponderName(r)).toBe('Luis · Reparación de neveras')
    expect(wantedLinkLabel(r)).toBe('Ver servicio')
    expect(wantedStoreLink({ commerce: null, service: null })).toBeNull()
    expect(wantedResponderName({ commerce: null, service: null, provider: null })).toBe('Un prestador')
  })

  it('un comercio se nombra con su nombre', () => {
    const r = { commerce: { id: '1', name: 'Bodega Luz', slug: 'luz' }, service: null, provider: null }
    expect(wantedResponderName(r)).toBe('Bodega Luz')
    expect(wantedLinkLabel(r)).toBe('Ver tienda')
  })
})


describe('wantedTextFromSearch', () => {
  it('limpia espacios y acepta búsquedas de 4 o más letras', () => {
    expect(wantedTextFromSearch('  cilindro   de gas  ')).toBe('cilindro de gas')
  })
  it('rechaza búsquedas demasiado cortas o vacías', () => {
    expect(wantedTextFromSearch('ab')).toBeNull()
    expect(wantedTextFromSearch('   ')).toBeNull()
  })
  it('recorta a 200 caracteres', () => {
    expect(wantedTextFromSearch('a'.repeat(300))?.length).toBe(200)
  })
})
