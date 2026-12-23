import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const native = { value: false }
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }))
const writeFile = vi.fn()
vi.mock('@capacitor/filesystem', () => ({
  Filesystem: { writeFile: (...a: unknown[]) => writeFile(...a) },
  Directory: { Cache: 'CACHE' },
}))
const share = vi.fn()
vi.mock('@capacitor/share', () => ({ Share: { share: (...a: unknown[]) => share(...a) } }))

import { canShare, dataUrlToBase64, dataUrlToBlob, safeFileName, saveBlob, saveDataUrl, shareLink } from '../../utils/nativeFile'

describe('nativeFile · utilidades', () => {
  it('limpia nombres de archivo', () => {
    expect(safeFileName('a/b\\c:d*e?.png')).toBe('a-b-c-d-e-.png')
    expect(safeFileName('  ..oculto  ')).toBe('oculto')
    expect(safeFileName('')).toBe('archivo')
    expect(safeFileName('x'.repeat(300)).length).toBe(120)
  })

  it('separa el base64 del data URL', () => {
    expect(dataUrlToBase64('data:image/png;base64,QUJD')).toBe('QUJD')
    expect(dataUrlToBase64('QUJD')).toBe('QUJD')
  })

  it('reconstruye el blob con su tipo', async () => {
    const blob = dataUrlToBlob('data:text/plain;base64,QUJD')
    expect(blob.type).toBe('text/plain')
    expect(blob.size).toBe(3)
  })
})

describe('nativeFile · compartir y guardar', () => {
  beforeEach(() => {
    native.value = false
    writeFile.mockReset().mockResolvedValue({ uri: 'file:///cache/qr.png' })
    share.mockReset().mockResolvedValue(undefined)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('en la app escribe en la caché y abre la hoja de compartir con el archivo', async () => {
    native.value = true
    const out = await saveBlob(new Blob(['ABC'], { type: 'text/plain' }), 'mi/qr.png', { title: 'QR' })
    expect(out).toBe('shared')
    expect(writeFile).toHaveBeenCalledWith({ path: 'mi-qr.png', data: 'QUJD', directory: 'CACHE' })
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: ['file:///cache/qr.png'], title: 'QR' }))
  })

  it('en la app, cerrar la hoja no es un error', async () => {
    native.value = true
    share.mockRejectedValue(new Error('Share canceled'))
    expect(await saveDataUrl('data:text/plain;base64,QUJD', 'a.txt')).toBe('cancelled')
  })

  it('en la app, un fallo real al escribir sí se propaga', async () => {
    native.value = true
    writeFile.mockRejectedValue(new Error('Sin espacio'))
    await expect(saveBlob(new Blob(['x']), 'a.txt')).rejects.toThrow('Sin espacio')
  })

  it('en el navegador descarga con un enlace temporal', async () => {
    const click = vi.fn()
    const anchor: any = { click, remove: vi.fn(), set href(v: string) { this._h = v }, set download(v: string) { this._d = v } }
    vi.stubGlobal('document', { createElement: () => anchor, body: { appendChild: vi.fn() } })
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() })
    expect(await saveBlob(new Blob(['x']), 'datos.csv')).toBe('downloaded')
    expect(click).toHaveBeenCalled()
    expect(anchor._d).toBe('datos.csv')
    expect(writeFile).not.toHaveBeenCalled()
  })

  it('shareLink: hoja nativa en la app', async () => {
    native.value = true
    expect(await shareLink({ title: 'Tienda', url: 'https://x/loja/a' })).toBe('shared')
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://x/loja/a' }))
    expect(canShare()).toBe(true)
  })

  it('shareLink: navigator.share en el navegador, y copia si no existe', async () => {
    const nav: any = { share: vi.fn().mockResolvedValue(undefined), clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } }
    vi.stubGlobal('navigator', nav)
    expect(await shareLink({ url: 'https://x' })).toBe('shared')
    expect(canShare()).toBe(true)
    delete nav.share
    expect(await shareLink({ url: 'https://x' })).toBe('copied')
    expect(nav.clipboard.writeText).toHaveBeenCalledWith('https://x')
    expect(canShare()).toBe(false)
  })

  it('shareLink: cancelar y no poder compartir se distinguen', async () => {
    const nav: any = { share: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })) }
    vi.stubGlobal('navigator', nav)
    expect(await shareLink({ url: 'https://x' })).toBe('cancelled')
    vi.stubGlobal('navigator', {})
    expect(await shareLink({ url: 'https://x' })).toBe('unsupported')
  })
})
