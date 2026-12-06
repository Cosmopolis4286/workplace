/**
 * Perfiles públicos de los usuarios demo: nombre de usuario, avatar y portada,
 * página de tienda (/loja/:slug) o de profesional (/pro/:slug), redes,
 * horarios, ubicación en el mapa, publicaciones y seguidores.
 *
 * Solo corre con el seed demo. Es idempotente y no pisa pruebas manuales:
 * únicamente completa lo que está vacío (un username que alguien ya cambió, una
 * descripción editada, publicaciones nuevas se respetan).
 */
const media = require('./data/demo-media.js')

// Coordenadas aproximadas de cada ciudad (solo para probar "cerca de mí").
const GEO = {
  chacao: { latitude: 10.4969, longitude: -66.853 },
  baruta: { latitude: 10.4339, longitude: -66.875 },
  valencia: { latitude: 10.162, longitude: -68.0077 },
  maracaibo: { latitude: 10.6427, longitude: -71.6125 },
  barquisimeto: { latitude: 10.0678, longitude: -69.3467 },
  sanCristobal: { latitude: 7.7669, longitude: -72.225 },
  maracay: { latitude: 10.2469, longitude: -67.5958 },
  caracas: { latitude: 10.4806, longitude: -66.9036 },
  sierraImataca: { latitude: 8.33, longitude: -62.66 },
  elTriunfo: { latitude: 8.36, longitude: -62.62 },
}

const wa = (digits) => `https://wa.me/${digits}`
const ig = (handle) => `https://instagram.com/${handle}`
const fb = (handle) => `https://facebook.com/${handle}`
const tt = (handle) => `https://tiktok.com/@${handle}`

/**
 * Qué se siembra por usuario.
 * - username: único, minúsculas, números, punto, guion y guion bajo.
 * - color/cover: avatar y portada generados.
 * - commerce: datos de la tienda (si el usuario tiene comercio).
 * - pro: página profesional /pro/:slug (si es profesional).
 * - posts: publicaciones del perfil; image = emoji sobre un color.
 * - follows: a quién sigue.
 */
const PROFILES = {
  'superadmin@demo.com': {
    username: 'superadmin', color: '#7c3aed', geo: GEO.caracas,
    cover: { title: 'Equipo WorkPlace', from: '#4c1d95', to: '#7c3aed' },
    posts: [{ caption: 'Bienvenidos a WorkPlace: compra, vende y contrata servicios cerca de ti. Verifica tu identidad para vender y recibir pagos.', days: 12 }],
    follows: [],
  },
  'admin@demo.com': {
    username: 'admin_demo', color: '#2563eb', geo: GEO.caracas,
    cover: { title: 'Soporte WorkPlace', from: '#1e3a8a', to: '#3b82f6' },
    posts: [],
    follows: [],
  },
  'commerce@demo.com': {
    username: 'restaurante_demo', color: '#ea580c', geo: GEO.chacao, initials: 'RD',
    cover: { title: 'Restaurante Demo', from: '#c2410c', to: '#f59e0b' },
    commerce: {
      type: 'Restaurante',
      address: 'Av. Francisco de Miranda, Chacao, Caracas',
      schedule: 'Lun–Dom · 11:00 a 22:00',
      email: 'hola@restaurantedemo.example.com',
      socialLinks: { instagram: ig('restaurantedemo'), whatsapp: wa('584145551234'), tiktok: tt('restaurantedemo'), facebook: fb('restaurantedemo') },
    },
    posts: [
      { caption: '¡Hoy hay pabellón criollo con tajadas! Pídelo por la tienda y te lo llevamos a Chacao y Altamira.', days: 2, image: { emoji: '🍛', color: '#ef4444' } },
      { caption: 'Arepa reina pepiada recién hecha. La de siempre, con aguacate fresco.', days: 6, image: { emoji: '🫓', color: '#f59e0b' } },
      { caption: 'Jugo de parchita natural, el mejor amigo del almuerzo.', days: 11, image: { emoji: '🥤', color: '#10b981' } },
    ],
    follows: [],
  },
  'tecnologia@demo.com': {
    username: 'tech_demo', color: '#2563eb', geo: GEO.baruta, initials: 'TS',
    cover: { title: 'Tech Solutions Demo', from: '#1e40af', to: '#06b6d4' },
    showCatalog: false,
    commerce: {
      type: 'Servicios de tecnología',
      address: 'Centro Empresarial El Cafetal, Baruta, Miranda',
      schedule: 'Lun–Vie · 8:00 a 17:00',
      email: 'contacto@techsolutionsdemo.example.com',
      slug: 'tech-solutions-demo',
      description: 'Páginas web, tiendas en línea y soporte técnico para negocios venezolanos. Presupuesto sin costo.',
      socialLinks: { instagram: ig('techsolutionsdemo'), whatsapp: wa('584124443322') },
    },
    posts: [{ caption: 'Tu negocio también merece una página web. Cotiza con nosotros: sitio listo en una semana.', days: 5, image: { emoji: '💻', color: '#3b82f6' } }],
    follows: [],
  },
  'freelancer@demo.com': {
    username: 'freelancer_demo', color: '#8b5cf6', geo: GEO.valencia, initials: 'FD',
    cover: { title: 'Diseño Gráfico Demo', from: '#5b21b6', to: '#ec4899' },
    pro: {
      slug: 'diseno-grafico-demo',
      professionalName: 'Diseño Gráfico Demo',
      description: 'Diseñadora gráfica en Valencia: logos, artes para redes y menús digitales para emprendedores. Entrego en PNG, SVG y PDF.',
      socialLinks: { instagram: ig('disenografico.demo'), whatsapp: wa('584241112299'), tiktok: tt('disenografico.demo') },
    },
    posts: [
      { caption: 'Nuevo logo para una panadería de Naguanagua. ¡Tres propuestas y listo en cuatro días!', days: 3, image: { emoji: '🎨', color: '#8b5cf6' } },
      { caption: 'Pack de 10 artes para redes: publicaciones e historias con la identidad de tu marca.', days: 9, image: { emoji: '📱', color: '#ec4899' } },
    ],
    follows: ['commerce@demo.com'],
  },
  'delivery@demo.com': {
    username: 'carlos_delivery', color: '#0891b2', geo: GEO.maracaibo, initials: 'CD',
    cover: { title: 'Carlos Delivery Express', from: '#0e7490', to: '#22d3ee' },
    pro: {
      slug: 'carlos-delivery',
      professionalName: 'Carlos Delivery Express',
      description: 'Entregas en moto en Maracaibo: comida, paquetes y encargos. Rápido, con seguimiento y código de entrega.',
      socialLinks: { whatsapp: wa('584129998877') },
    },
    posts: [{ caption: 'Entregas en toda la zona norte de Maracaibo, todos los días hasta las 9 de la noche.', days: 4, image: { emoji: '🛵', color: '#06b6d4' } }],
    follows: ['commerce@demo.com'],
  },
  'comidarapida@demo.com': {
    username: 'maria_comida', color: '#dc2626', geo: GEO.barquisimeto, initials: 'MG',
    cover: { title: 'Comida Rápida María', from: '#991b1b', to: '#f97316' },
    commerce: {
      type: 'Comida rápida',
      address: 'Av. Lara con Carrera 17, Barquisimeto',
      schedule: 'Mar–Dom · 5:00 p. m. a 11:00 p. m.',
      email: 'maria@comidarapida.example.com',
      socialLinks: { instagram: ig('comidarapidamaria'), whatsapp: wa('584246667788') },
    },
    pro: {
      slug: 'maria-gonzalez',
      professionalName: 'María González · Comida rápida',
      description: 'Hamburguesas, perros calientes y empanadas para llevar en Barquisimeto. También hago pedidos para fiestas.',
      socialLinks: { whatsapp: wa('584246667788') },
    },
    posts: [{ caption: 'Hamburguesa clásica con papas, lista en 12 minutos. ¡Pásate o pídela!', days: 1, image: { emoji: '🍔', color: '#ef4444' } }],
    follows: ['commerce@demo.com'],
  },
  'costura@demo.com': {
    username: 'ana_costura', color: '#db2777', geo: GEO.sanCristobal, initials: 'AR',
    cover: { title: 'Ana Rivas · Costura', from: '#9d174d', to: '#f472b6' },
    pro: {
      slug: 'ana-costura',
      professionalName: 'Ana Rivas · Reparación de máquinas de coser',
      description: 'Técnica en máquinas de coser, a domicilio y en taller en San Cristóbal. Mantenimiento, reparación de motor y pedal, y clases básicas de costura.',
      socialLinks: { instagram: ig('ana.costura'), whatsapp: wa('582765553344'), facebook: fb('anacostura') },
    },
    posts: [
      { caption: 'Máquina industrial recuperada: motor nuevo, tensión ajustada y lista para trabajar.', days: 7, image: { emoji: '🧵', color: '#ec4899' } },
      { caption: 'Clases básicas de costura los sábados: aprende a usar tu máquina desde cero.', days: 14 },
    ],
    follows: [],
  },
  'bodega@demo.com': {
    username: 'bodega_eltriunfo', color: '#16a34a', geo: GEO.sierraImataca, initials: 'BT',
    cover: { title: 'Bodega El Triunfo', from: '#166534', to: '#84cc16' },
    commerce: {
      type: 'Bodega',
      address: 'Calle Bolívar, Sierra Imataca, Casacoima',
      schedule: 'Lun–Sáb · 7:00 a 19:00 · Dom · 8:00 a 13:00',
      email: 'bodega@eltriunfo.example.com',
      socialLinks: { whatsapp: wa('584167778899'), instagram: ig('bodegaeltriunfo') },
    },
    posts: [
      { caption: 'Llegó harina, arroz y aceite. Fiamos a los vecinos de siempre y mandamos a domicilio en Sierra Imataca.', days: 2, image: { emoji: '🛒', color: '#22c55e' } },
      { caption: 'Precios en dólares y en bolívares a la tasa del día. Paga con Pago Móvil o efectivo.', days: 8 },
    ],
    follows: [],
  },
  'ferreteria@demo.com': {
    username: 'ferreteria_eltriunfo', color: '#dc2626', geo: GEO.elTriunfo, initials: 'FT',
    cover: { title: 'Ferretería El Triunfo', from: '#7f1d1d', to: '#f59e0b' },
    commerce: {
      type: 'Ferretería',
      address: 'Av. Principal, El Triunfo, Casacoima',
      schedule: 'Lun–Sáb · 7:30 a 17:30',
      email: 'ventas@ferreteriaeltriunfo.example.com',
      socialLinks: { whatsapp: wa('582875551122'), instagram: ig('ferreteriaeltriunfo') },
    },
    posts: [
      { caption: 'Llegaron cemento y cabillas. Entregamos en obra en El Triunfo y Sierra Imataca.', days: 3, image: { emoji: '🧱', color: '#f59e0b' } },
      { caption: 'Pinturas de caucho y aceite en galón y cuarto. ¡Renueva tu casa!', days: 10, image: { emoji: '🎨', color: '#8b5cf6' } },
    ],
    follows: ['bodega@demo.com'],
  },
  'tecnico@demo.com': {
    username: 'jose_tecnico', color: '#0891b2', geo: GEO.elTriunfo, initials: 'JM',
    cover: { title: 'José Marcano · Técnico', from: '#155e75', to: '#22d3ee' },
    pro: {
      slug: 'jose-marcano-tecnico',
      professionalName: 'José Marcano · Neveras y electrodomésticos',
      description: 'Técnico en refrigeración y electrodomésticos a domicilio en El Triunfo y Sierra Imataca. Diagnóstico honesto, repuestos aparte y garantía por escrito.',
      socialLinks: { whatsapp: wa('584148887766') },
    },
    posts: [{ caption: 'Nevera reparada el mismo día: cambio de termostato y recarga de gas. Llámame por la app.', days: 6, image: { emoji: '❄️', color: '#06b6d4' } }],
    follows: ['ferreteria@demo.com', 'bodega@demo.com'],
  },
  'cliente@demo.com': {
    username: 'luis_rodriguez', color: '#0d9488', geo: GEO.sierraImataca, initials: 'LR',
    follows: ['bodega@demo.com', 'ferreteria@demo.com', 'tecnico@demo.com', 'commerce@demo.com'],
  },
  'normal@demo.com': {
    username: 'usuario_normal', color: '#6b7280', geo: GEO.maracay, initials: 'UN',
    // Sin verificar a propósito: sirve para probar la verificación de correo y de teléfono.
    unverified: true,
    follows: ['commerce@demo.com', 'freelancer@demo.com', 'comidarapida@demo.com', 'costura@demo.com'],
  },
  'empleo@demo.com': {
    username: 'carlos_perez', color: '#4f46e5', geo: GEO.sierraImataca, initials: 'CP',
    follows: ['ferreteria@demo.com', 'commerce@demo.com'],
  },
}

const initialsOf = (user, def) => (def.initials ?? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`).toUpperCase()

async function seedUserIdentity(prisma, user, def) {
  const data = {}

  // Username: solo si no tiene, y si nadie más lo tiene (un usuario real de
  // desarrollo podría haberlo tomado).
  if (!user.username && def.username) {
    const owner = await prisma.user.findUnique({ where: { username: def.username }, select: { id: true } })
    if (!owner) data.username = def.username
    else console.log(`   ⚠️  @${def.username} ya lo usa otra cuenta: ${user.email} queda sin username`)
  }
  if (!user.avatar) {
    const avatar = media.avatar(media.fileKey(def.username ?? user.email.split('@')[0]), initialsOf(user, def), def.color)
    if (avatar) data.avatar = avatar
  }
  if (!user.coverImage && def.cover) {
    const cover = media.cover(media.fileKey(def.username ?? user.email.split('@')[0]), def.cover.title, def.cover.from, def.cover.to)
    if (cover) data.coverImage = cover
  }
  if (user.latitude == null && def.geo) Object.assign(data, def.geo)
  if (!def.unverified) {
    if (!user.emailVerified) data.emailVerified = true
    if (user.phone && !user.phoneVerifiedAt) data.phoneVerifiedAt = new Date()
  }
  if (Object.keys(data).length) await prisma.user.update({ where: { id: user.id }, data })
  return { ...user, ...data }
}

async function seedCommercePage(prisma, user, def) {
  const commerce = await prisma.commerce.findUnique({ where: { userId: user.id } })
  if (!commerce || !def.commerce) return null
  const c = def.commerce
  const slugOwner = c.slug ? await prisma.commerce.findUnique({ where: { slug: c.slug } }) : null
  await prisma.commerce.update({
    where: { id: commerce.id },
    data: {
      ...(!commerce.type && c.type ? { type: c.type } : {}),
      ...(!commerce.address && c.address ? { address: c.address } : {}),
      ...(!commerce.schedule && c.schedule ? { schedule: c.schedule } : {}),
      ...(!commerce.email && c.email ? { email: c.email } : {}),
      ...(!commerce.slug && c.slug && (!slugOwner || slugOwner.id === commerce.id) ? { slug: c.slug } : {}),
      ...(!commerce.description && c.description ? { description: c.description } : {}),
      ...(!commerce.socialLinks && c.socialLinks ? { socialLinks: c.socialLinks } : {}),
      ...(commerce.latitude == null && def.geo ? def.geo : {}),
      isPublic: true,
      showPublicContact: true,
    },
  })
  return commerce
}

async function seedProPage(prisma, user, def) {
  if (!def.pro) return
  const existing = await prisma.freelancerSettings.findUnique({ where: { userId: user.id } })
  const slugOwner = await prisma.freelancerSettings.findUnique({ where: { slug: def.pro.slug } })
  const slug = !slugOwner || slugOwner.userId === user.id ? def.pro.slug : null
  if (!existing) {
    await prisma.freelancerSettings.create({
      data: {
        userId: user.id, slug, professionalName: def.pro.professionalName, description: def.pro.description,
        socialLinks: def.pro.socialLinks, ...(def.geo ?? {}),
      },
    })
    return
  }
  await prisma.freelancerSettings.update({
    where: { id: existing.id },
    data: {
      ...(!existing.slug && slug ? { slug } : {}),
      ...(!existing.professionalName ? { professionalName: def.pro.professionalName } : {}),
      ...(!existing.description ? { description: def.pro.description } : {}),
      ...(!existing.socialLinks ? { socialLinks: def.pro.socialLinks } : {}),
      ...(existing.latitude == null && def.geo ? def.geo : {}),
    },
  })
}

async function seedPosts(prisma, user, def, followers) {
  if (!def.posts?.length) return 0
  if ((await prisma.post.count({ where: { userId: user.id } })) > 0) return 0
  const key = media.fileKey(def.username ?? user.email.split('@')[0])
  let created = 0
  for (const [i, p] of def.posts.entries()) {
    const imageUrl = p.image ? media.picture('posts', `${key}-${i + 1}`, p.image.emoji, media.tint(p.image.color, 0.78), null) : null
    const createdAt = new Date(Date.now() - p.days * 86_400_000)
    const post = await prisma.post.create({
      data: {
        caption: p.caption, userId: user.id, createdAt,
        ...(imageUrl ? { media: { create: [{ url: imageUrl, type: 'IMAGE', order: 0 }] } } : {}),
      },
    })
    // Algunos seguidores le dan «me gusta» (los primeros, según cuántos tiene).
    const likers = followers.slice(0, Math.max(1, followers.length - i))
    for (const liker of likers) {
      await prisma.postLike.upsert({
        where: { postId_userId: { postId: post.id, userId: liker.id } },
        create: { postId: post.id, userId: liker.id }, update: {},
      })
    }
    await prisma.post.update({ where: { id: post.id }, data: { likesCount: likers.length } })
    created++
  }
  return created
}

async function seedDemoProfiles(prisma) {
  console.log('\n👤 Perfiles públicos (usernames, tiendas, páginas profesionales, publicaciones)')

  const users = {}
  for (const email of Object.keys(PROFILES)) {
    const user = await prisma.user.findUnique({ where: { email } })
    if (user) users[email] = await seedUserIdentity(prisma, user, PROFILES[email])
  }

  // Seguidores: primero, para que las publicaciones puedan tener «me gusta».
  let follows = 0
  for (const [email, def] of Object.entries(PROFILES)) {
    const follower = users[email]
    if (!follower) continue
    for (const targetEmail of def.follows ?? []) {
      const target = users[targetEmail]
      if (!target || target.id === follower.id) continue
      await prisma.follow.upsert({
        where: { followerId_followingId: { followerId: follower.id, followingId: target.id } },
        create: { followerId: follower.id, followingId: target.id }, update: {},
      })
      follows++
    }
  }

  let posts = 0
  for (const [email, def] of Object.entries(PROFILES)) {
    const user = users[email]
    if (!user) continue
    await seedCommercePage(prisma, user, def)
    await seedProPage(prisma, user, def)
    if (def.showCatalog === false) {
      await prisma.profileSettings.upsert({
        where: { userId: user.id }, create: { userId: user.id, showCatalog: false }, update: { showCatalog: false },
      })
    }
    const followerRows = await prisma.follow.findMany({ where: { followingId: user.id }, select: { followerId: true } })
    const followers = followerRows.map((f) => ({ id: f.followerId }))
    posts += await seedPosts(prisma, user, def, followers)
  }

  console.log(`   @usernames: ${Object.values(users).filter((u) => u.username).length}/${Object.keys(PROFILES).length}; seguidores: ${follows}; publicaciones nuevas: ${posts}`)
}

module.exports = { seedDemoProfiles, PROFILES }
