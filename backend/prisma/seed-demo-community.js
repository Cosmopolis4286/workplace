/**
 * Datos de prueba de Nexo Comunidad (Casacoima): publicaciones de cada tipo,
 * comentarios con un «me ayudó», vecinos que se siguen, un aviso de existencias,
 * un capitán de zona y una publicación en revisión para probar la moderación.
 *
 * Solo corre con el seed demo. Es idempotente: si ya está la publicación demo
 * de referencia no toca nada, y el interruptor `community.enabled` solo se
 * enciende si nadie lo había definido (no pisa lo que decida la administración).
 */
const MUNICIPALITY = 'Casacoima'
const DAY = 24 * 60 * 60 * 1000
const TTL_DAYS = { NEED: 14, OFFER: 14, SELL: 30, NOTICE: 7, LOST_FOUND: 30, RECOMMEND: 90 }

const ago = (hours) => new Date(Date.now() - hours * 60 * 60 * 1000)

// author: email del vecino demo. hours: hace cuántas horas se publicó.
const POSTS = [
  { key: 'agua', author: 'ferreteria@demo.com', type: 'NOTICE', hours: 5, parish: 'Sierra Imataca',
    title: 'Corte de agua mañana en El Triunfo',
    body: 'Hidrobolívar avisó que mañana desde las 8 de la mañana no habrá agua en el sector central. Guarden para el día.' },
  { key: 'yuca', author: 'cliente@demo.com', type: 'OFFER', hours: 20, parish: 'Sierra Imataca',
    title: 'Regalo yuca de mi conuco',
    body: 'Tengo más yuca de la que puedo comer. Pasen por mi casa antes del mediodía y se llevan lo que necesiten.' },
  { key: 'bombona', author: 'empleo@demo.com', type: 'NEED', hours: 9, parish: 'Sierra Imataca',
    title: 'Busco a quien me preste una bombona de gas',
    body: 'Se me acabó el gas y el camión llega el viernes. Se la devuelvo llena en cuanto llegue.' },
  { key: 'moto', author: 'tecnico@demo.com', type: 'SELL', hours: 30, parish: 'Sierra Imataca', priceUsd: 380,
    title: 'Vendo moto 150cc en buen estado',
    body: 'Papeles al día, la uso poco. Se puede ver y probar en El Triunfo.' },
  { key: 'perro', author: 'bodega@demo.com', type: 'LOST_FOUND', hours: 14, parish: 'Sierra Imataca',
    title: 'Perdido: perro marrón con collar rojo',
    body: 'Se escapó ayer cerca de la plaza. Responde al nombre de Canelo. Si lo ven, avisen por favor.' },
  { key: 'mecanico', author: 'cliente@demo.com', type: 'RECOMMEND', hours: 40, parish: 'Sierra Imataca',
    title: 'Recomiendo al técnico José para neveras y lavadoras',
    body: 'Me arregló la nevera el mismo día y fue honesto con el precio. Se los recomiendo.' },
  { key: 'cosecha', author: 'bodega@demo.com', type: 'SELL', hours: 52, parish: 'Sierra Imataca', priceUsd: 2,
    title: 'Plátano y topocho por racimo',
    body: 'Llegó cosecha fresca. Los puedo apartar para el fin de semana.' },
  // Quedó resuelta: ya se consiguió lo que necesitaba.
  { key: 'resuelta', author: 'empleo@demo.com', type: 'NEED', hours: 60, parish: 'Sierra Imataca', status: 'RESOLVED',
    title: 'Necesito quien me lleve a Tucupita el sábado',
    body: 'Tengo una cita médica. Puedo pagar la gasolina.' },
  // En revisión: así la cola de moderación del capitán no sale vacía.
  { key: 'revision', author: 'normal@demo.com', type: 'NOTICE', hours: 3, parish: 'Sierra Imataca', status: 'REVIEW',
    reviewReason: 'Menciona política: revisar antes de publicar',
    title: 'Reunión del sábado en la plaza',
    body: 'Vengan todos a la reunión del partido, hablaremos de las elecciones.' },
]

// post -> comentarios; helpful marca el que «me ayudó» (lo decide el autor).
const COMMENTS = [
  { post: 'bombona', author: 'bodega@demo.com', hours: 8, body: 'Yo tengo una de 10 kilos, pasa por la bodega y te la presto.', helpful: true },
  { post: 'bombona', author: 'ferreteria@demo.com', hours: 7, body: 'Si no, en la ferretería también tenemos un cilindro de reserva.' },
  { post: 'yuca', author: 'empleo@demo.com', hours: 18, body: 'Gracias, paso a buscarla esta tarde.' },
  { post: 'perro', author: 'cliente@demo.com', hours: 12, body: 'Creo que lo vi cerca de la escuela, voy a mirar.' },
  { post: 'perro', author: 'tecnico@demo.com', hours: 11, body: 'Avisen si aparece, estaré pendiente.', helpful: false },
  { post: 'mecanico', author: 'empleo@demo.com', hours: 30, body: 'Confirmo, a mí también me arregló la lavadora.' },
]

// Quién sigue a quién (vecinos de confianza).
const FOLLOWS = [
  ['cliente@demo.com', 'bodega@demo.com'],
  ['cliente@demo.com', 'tecnico@demo.com'],
  ['empleo@demo.com', 'bodega@demo.com'],
  ['bodega@demo.com', 'ferreteria@demo.com'],
]

async function seedDemoCommunity(prisma) {
  const emails = [...new Set([...POSTS.map((p) => p.author), ...COMMENTS.map((c) => c.author), ...FOLLOWS.flat()])]
  const users = {}
  for (const email of emails) {
    const u = await prisma.user.findUnique({ where: { email }, select: { id: true } })
    if (u) users[email] = u
  }
  if (Object.keys(users).length < 3) return

  // Marca de que ya se sembró: una publicación demo conocida. Así las pruebas
  // manuales de alguien no impiden cargar los datos ni se duplican al repetir.
  const existing = await prisma.communityPost.count({
    where: { title: POSTS[0].title, authorId: users[POSTS[0].author]?.id },
  })
  if (existing > 0) {
    console.log('   🏘️  Nexo Comunidad: los datos demo ya estaban cargados (se dejan igual)')
    return
  }

  const posts = {}
  for (const p of POSTS) {
    const author = users[p.author]
    if (!author) continue
    const createdAt = ago(p.hours)
    posts[p.key] = await prisma.communityPost.create({
      data: {
        authorId: author.id,
        type: p.type,
        title: p.title,
        body: p.body,
        priceUsd: p.priceUsd ?? null,
        municipality: MUNICIPALITY,
        parish: p.parish ?? null,
        status: p.status ?? 'OPEN',
        reviewReason: p.reviewReason ?? null,
        allowWhatsapp: true,
        expiresAt: new Date(createdAt.getTime() + TTL_DAYS[p.type] * DAY),
        createdAt,
      },
    })
  }

  let comments = 0
  for (const c of COMMENTS) {
    const post = posts[c.post]
    const author = users[c.author]
    if (!post || !author) continue
    await prisma.communityComment.create({
      data: { postId: post.id, authorId: author.id, body: c.body, helpful: !!c.helpful, createdAt: ago(c.hours) },
    })
    comments++
  }

  let follows = 0
  for (const [from, to] of FOLLOWS) {
    if (!users[from] || !users[to]) continue
    await prisma.communityFollow.upsert({
      where: { followerId_followedId: { followerId: users[from].id, followedId: users[to].id } },
      create: { followerId: users[from].id, followedId: users[to].id },
      update: {},
    })
    follows++
  }

  // Capitán de zona: el técnico, vecino de confianza, revisa la cola de Casacoima.
  if (users['tecnico@demo.com']) {
    await prisma.communityCaptain.upsert({
      where: { userId_municipality_parish: { userId: users['tecnico@demo.com'].id, municipality: MUNICIPALITY, parish: '' } },
      create: { userId: users['tecnico@demo.com'].id, municipality: MUNICIPALITY, parish: '' },
      update: {},
    })
  }

  // Aviso de existencias de la bodega: aparece en «Hoy» junto a las publicaciones.
  const bodega = users['bodega@demo.com']
  const commerce = bodega && (await prisma.commerce.findUnique({ where: { userId: bodega.id }, select: { id: true } }))
  if (commerce) {
    await prisma.stockNotice.create({
      data: { commerceId: commerce.id, text: 'Llegaron harina, aceite y arroz. Hay cilindros de gas hasta las 5.', notified: 2, createdAt: ago(2) },
    })
  }

  // Enciende Nexo solo si nadie lo había definido (no pisa a la administración).
  const setting = await prisma.platformSetting.findUnique({ where: { key: 'community.enabled' } })
  if (!setting) await prisma.platformSetting.create({ data: { key: 'community.enabled', value: true } })

  console.log(`   🏘️  Nexo Comunidad (${MUNICIPALITY}): ${Object.keys(posts).length} publicaciones, ${comments} comentarios, ${follows} seguidos, 1 capitán, 1 aviso de la bodega`)
}

module.exports = { seedDemoCommunity }
