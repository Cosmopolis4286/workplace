import { describe, it, expect } from 'vitest'
import { searchShareUrl, searchShareMessage, searchWhatsappLink, hasSearchToShare } from '../../utils/searchShare'

const O = 'https://app.workplace.test'

describe('searchShareUrl', () => {
  it('lleva texto y ramo de productos', () => {
    expect(searchShareUrl(O, { tab: 'productos', q: 'queso blanco', sector: 'GROCERY' })).toBe(`${O}/s?q=queso+blanco&sector=GROCERY`)
  })
  it('lleva la pestaña cuando no es productos y no lleva ramo', () => {
    expect(searchShareUrl(O, { tab: 'servicios', q: 'plomero', sector: 'GROCERY' })).toBe(`${O}/s?tab=servicios&q=plomero`)
  })
  it('sin nada concreto es solo /s y limpia espacios', () => {
    expect(searchShareUrl(O, {})).toBe(`${O}/s`)
    expect(searchShareUrl(O, { q: '  gas   10 kg ' })).toBe(`${O}/s?q=gas+10+kg`)
  })
  it('ignora una pestaña o un ramo inventados', () => {
    expect(searchShareUrl(O, { tab: 'hack', sector: 'NOPE' })).toBe(`${O}/s`)
  })
  it('recorta textos larguísimos', () => {
    const url = searchShareUrl(O, { q: 'a'.repeat(500) })
    expect(new URL(url).searchParams.get('q')?.length).toBe(100)
  })
})

describe('hasSearchToShare', () => {
  it('con texto o con ramo de productos', () => {
    expect(hasSearchToShare({ q: 'queso' })).toBe(true)
    expect(hasSearchToShare({ sector: 'FOOD' })).toBe(true)
  })
  it('sin texto, o con ramo en otra pestaña, no', () => {
    expect(hasSearchToShare({})).toBe(false)
    expect(hasSearchToShare({ tab: 'empleos', sector: 'FOOD' })).toBe(false)
  })
})

describe('searchShareMessage / searchWhatsappLink', () => {
  it('con texto', () => {
    expect(searchShareMessage({ q: 'queso' }, 'U')).toBe('Mira lo que encontré en WorkPlace: «queso» 👉 U')
  })
  it('con ramo y sin texto', () => {
    expect(searchShareMessage({ sector: 'GROCERY' }, 'U')).toMatch(/^Mira los productos de «.+» en WorkPlace 👉 U$/)
  })
  it('genérico', () => {
    expect(searchShareMessage({ tab: 'empleos' }, 'U')).toBe('Mira los empleos que hay en WorkPlace 👉 U')
  })
  it('el enlace de WhatsApp lleva el mensaje codificado', () => {
    const link = searchWhatsappLink({ q: 'queso' }, 'https://x.test/s?q=queso')
    expect(link.startsWith('https://wa.me/?text=')).toBe(true)
    expect(decodeURIComponent(link.slice('https://wa.me/?text='.length))).toContain('https://x.test/s?q=queso')
  })
})
