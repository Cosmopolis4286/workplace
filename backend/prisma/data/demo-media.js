/**
 * Imágenes de prueba para los perfiles, tiendas y servicios demo.
 *
 * El seed no puede subir fotos reales, así que genera SVG sencillos (iniciales
 * sobre un color, una portada en degradado, un emoji por producto) en
 * `uploads/` — la misma carpeta que sirve el backend para lo que suben los
 * usuarios. Los nombres son fijos (`demo-*.svg`): correr el seed de nuevo los
 * sobrescribe, no los duplica. Si no se puede escribir (disco de solo
 * lectura) devuelven null y el perfil queda sin imagen, sin romper el seed.
 */
const fs = require('fs')
const path = require('path')

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c])
}

function save(folder, file, svg) {
  try {
    const dir = path.join(process.cwd(), 'uploads', folder)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, file), svg)
    return `/uploads/${folder}/${file}`
  } catch (error) {
    console.log(`   ⚠️  No se pudo escribir uploads/${folder}/${file}: ${error.message}`)
    return null
  }
}

const FONT = "font-family='Inter, Segoe UI, Arial, sans-serif'"

/** Iniciales sobre un círculo de color. */
function avatar(key, initials, color) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256' width='256' height='256'>`
    + `<rect width='256' height='256' fill='${color}'/>`
    + `<text x='128' y='128' ${FONT} font-size='104' font-weight='700' fill='white' text-anchor='middle' dominant-baseline='central'>${esc(initials)}</text>`
    + `</svg>`
  return save('avatars', `demo-${key}.svg`, svg)
}

/** Portada en degradado con el nombre del perfil. */
function cover(key, title, from, to) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1200 400' width='1200' height='400'>`
    + `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${from}'/><stop offset='1' stop-color='${to}'/></linearGradient></defs>`
    + `<rect width='1200' height='400' fill='url(#g)'/>`
    + `<circle cx='1020' cy='70' r='190' fill='white' fill-opacity='0.08'/>`
    + `<circle cx='140' cy='380' r='150' fill='white' fill-opacity='0.08'/>`
    + `<text x='60' y='340' ${FONT} font-size='54' font-weight='800' fill='white' fill-opacity='0.92'>${esc(title)}</text>`
    + `</svg>`
  return save('covers', `demo-${key}.svg`, svg)
}

/** Un emoji grande sobre un fondo suave, para productos, servicios y publicaciones. */
function picture(folder, key, emoji, background, label) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 480' width='480' height='480'>`
    + `<rect width='480' height='480' fill='${background}'/>`
    + `<text x='240' y='215' font-size='190' text-anchor='middle' dominant-baseline='central'>${esc(emoji)}</text>`
    + (label ? `<text x='240' y='410' ${FONT} font-size='30' font-weight='700' fill='#1f2937' fill-opacity='0.75' text-anchor='middle'>${esc(label)}</text>` : '')
    + `</svg>`
  return save(folder, `demo-${key}.svg`, svg)
}

/** Minúsculas, sin tildes, solo letras, números y guiones: apto para un nombre de archivo. */
function fileKey(text) {
  return String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** Aclara un color #rrggbb mezclándolo con blanco (0 = igual, 1 = blanco). */
function tint(hex, amount = 0.82) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return '#f3f4f6'
  const n = parseInt(m[1], 16)
  const mix = (c) => Math.round(c + (255 - c) * amount)
  const toHex = (v) => v.toString(16).padStart(2, '0')
  return `#${toHex(mix((n >> 16) & 255))}${toHex(mix((n >> 8) & 255))}${toHex(mix(n & 255))}`
}

module.exports = { avatar, cover, picture, fileKey, tint }
