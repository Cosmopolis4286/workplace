/**
 * Datos de prueba para los usuarios demo: catálogo, pedidos, clientes, fiado,
 * gastos, caja, servicios, solicitudes, repartos, empleos y reseñas.
 *
 * Solo corre con el seed demo (nunca con --production). Es idempotente: cada
 * bloque se salta si el comercio o usuario ya tiene datos de ese tipo, así
 * correr el seed otra vez no duplica nada ni pisa pruebas manuales.
 * Los valores salen de un generador con semilla fija: siempre los mismos.
 */
const { Prisma } = require('@prisma/client')
const media = require('./data/demo-media.js')
const { seedDemoProfiles } = require('./seed-demo-profiles.js')
const { seedDemoCommunity } = require('./seed-demo-community.js')

const D = (n) => new Prisma.Decimal(Number(n).toFixed(2))
const r2 = (n) => Math.round(n * 100) / 100

// Generador determinista (mulberry32): mismos datos en cada corrida.
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)]
const between = (rand, min, max) => min + Math.floor(rand() * (max - min + 1))

function daysAgo(days, hour = 12, minute = 0) {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hour, minute, 0, 0)
  return d
}
function daysAhead(days, hour = 10) {
  return daysAgo(-days, hour)
}

// ─── Definiciones ────────────────────────────────────────────────────────────

const RESTAURANT = {
  email: 'commerce@demo.com',
  slug: 'restaurante-demo',
  description: 'Comida criolla venezolana: arepas, cachapas, pabellón y jugos naturales. Delivery en Chacao y Altamira.',
  phone: '0414-5551234',
  tax: 16,
  zones: [
    { name: 'Chacao', fee: 2 },
    { name: 'Altamira', fee: 3 },
    { name: 'Los Palos Grandes', fee: 3 },
    { name: 'El Rosal', fee: 4 },
  ],
  freeDeliveryMinimum: 40,
  categories: [
    {
      name: 'Arepas', icon: '🫓', color: '#f59e0b', products: [
        { name: 'Arepa Reina Pepiada', price: 4.5, cost: 1.8, stock: 40, prep: 10, description: 'Pollo, aguacate y mayonesa.' },
        { name: 'Arepa Pelúa', price: 5, cost: 2.1, stock: 35, prep: 10, description: 'Carne mechada y queso amarillo.' },
        { name: 'Arepa Dominó', price: 3.5, cost: 1.2, stock: 40, prep: 8, description: 'Caraotas negras y queso blanco rallado.' },
        { name: 'Arepa de Pernil', price: 5.5, cost: 2.3, stock: 4, prep: 10, description: 'Pernil horneado con salsa de la casa.' },
      ],
    },
    {
      name: 'Platos', icon: '🍛', color: '#ef4444', products: [
        { name: 'Pabellón Criollo', price: 9, cost: 3.8, stock: 25, prep: 15, description: 'Carne mechada, arroz, caraotas y tajadas.' },
        { name: 'Cachapa con Queso de Mano', price: 6.5, cost: 2.4, stock: 30, prep: 12, description: 'Cachapa de maíz tierno con queso de mano.' },
        { name: 'Parrilla para Dos', price: 22, cost: 10, stock: 10, prep: 25, description: 'Carne, pollo, chorizo, yuca y guasacaca.' },
      ],
    },
    {
      name: 'Bebidas', icon: '🥤', color: '#10b981', products: [
        { name: 'Jugo de Parchita', price: 2.5, cost: 0.7, stock: 50, prep: 3, description: 'Natural, 500 ml.', unit: 'vaso' },
        { name: 'Papelón con Limón', price: 2, cost: 0.5, stock: 50, prep: 3, unit: 'vaso' },
        { name: 'Malta', price: 1.5, cost: 0.8, stock: 0, unit: 'botella' },
        { name: 'Café Marrón', price: 1.2, cost: 0.3, stock: 80, prep: 2, unit: 'taza' },
      ],
    },
    {
      name: 'Postres', icon: '🍮', color: '#8b5cf6', products: [
        { name: 'Quesillo', price: 3, cost: 1, stock: 12, description: 'Porción.' },
        { name: 'Torta Tres Leches', price: 3.5, cost: 1.3, stock: 3, description: 'Porción.' },
      ],
    },
  ],
  customers: [
    { name: 'Andrea Salazar', phone: '0412-1112233', email: 'andrea.salazar@example.com', segment: 'VIP' },
    { name: 'José Pérez', phone: '0414-2223344', segment: 'REGULAR' },
    { name: 'Gabriela Torres', phone: '0424-3334455', email: 'gaby.torres@example.com', segment: 'PREMIUM' },
    { name: 'Ricardo Méndez', phone: '0416-4445566', segment: 'REGULAR' },
    { name: 'Oficina Altamira C.A.', phone: '0212-2654321', email: 'compras@altamira.example.com', segment: 'VIP', creditLimitUsd: 150 },
    { name: 'Luisa Fernández', phone: '0412-5556677', segment: 'NEW' },
  ],
  orders: { count: 48, days: 30, seed: 11 },
  fiado: [
    { customer: 'Oficina Altamira C.A.', description: 'Almuerzos de la semana (8 pabellones)', amount: 72, days: 12, payments: [{ amount: 30, days: 8, method: 'TRANSFER' }] },
    { customer: 'José Pérez', description: 'Arepas y jugos', amount: 11.5, days: 5, payments: [] },
    { customer: 'Ricardo Méndez', description: 'Parrilla para dos', amount: 22, days: 20, payments: [{ amount: 22, days: 15, method: 'CASH' }] },
  ],
  expenseCategories: [
    { name: 'Insumos', color: '#f59e0b', budget: 1200 },
    { name: 'Servicios', color: '#3b82f6', budget: 250 },
    { name: 'Nómina', color: '#10b981', budget: 900 },
    { name: 'Alquiler', color: '#ef4444', budget: 600 },
  ],
  expenses: [
    { description: 'Harina PAN (2 bultos)', amount: 64, days: 2, category: 'Insumos', supplier: 'Distribuidora La Candelaria', status: 'PAID' },
    { description: 'Carne y pollo de la semana', amount: 310, days: 4, category: 'Insumos', supplier: 'Carnicería El Llano', status: 'PAID' },
    { description: 'Gas doméstico', amount: 18, days: 9, category: 'Servicios', status: 'PAID' },
    { description: 'Electricidad (Corpoelec)', amount: 45, days: 14, category: 'Servicios', status: 'PAID' },
    { description: 'Quincena cocineros', amount: 420, days: 15, category: 'Nómina', type: 'FIXED', status: 'PAID', paymentMethod: 'TRANSFER' },
    { description: 'Alquiler del local', amount: 600, days: 1, category: 'Alquiler', type: 'FIXED', status: 'PENDING', paymentMethod: 'TRANSFER' },
    { description: 'Reparación de la plancha', amount: 55, days: 22, category: 'Servicios', type: 'EXTRAORDINARY', status: 'PAID' },
  ],
  pagoMovil: { bankCode: '0102', bankName: 'Banco de Venezuela', holderName: 'Restaurante Demo C.A.', holderDocument: 'J-40123456-7', phone: '04145551234' },
  suppliers: [
    { name: 'Distribuidora La Candelaria', contactName: 'Héctor Ramos', phone: '0212-5550101', category: 'Víveres', purchases: [
      { product: 'Arepa Reina Pepiada', quantity: 40, unitCost: 1.8, days: 9 },
      { product: 'Cachapa con Queso de Mano', quantity: 30, unitCost: 2.4, days: 9 },
    ] },
    { name: 'Carnicería El Llano', contactName: 'Pedro Llanos', phone: '0414-5550202', category: 'Carnes', purchases: [
      { product: 'Pabellón Criollo', quantity: 25, unitCost: 3.8, days: 4, credit: { dueDays: 10 } },
      { product: 'Parrilla para Dos', quantity: 10, unitCost: 10, days: 4 },
    ] },
  ],
  jobs: [
    { title: 'Cocinero(a) de línea', description: 'Preparación de arepas, cachapas y platos criollos. Turno de mañana. Experiencia mínima 1 año.', salaryMin: 250, salaryMax: 350, type: 'FULL_TIME', location: 'Chacao, Miranda' },
    { title: 'Repartidor(a) en moto (medio tiempo)', description: 'Entregas en Chacao y Altamira. Moto propia, licencia vigente.', salaryMin: 150, salaryMax: 220, type: 'PART_TIME', location: 'Chacao, Miranda' },
  ],
}

// Bodega del piloto en Casacoima: precios en $ (se ven también en Bs con la
// tasa), fiado con abonos y envío por zonas de la zona.
const BODEGA = {
  email: 'bodega@demo.com',
  slug: 'bodega-el-triunfo',
  description: 'Víveres, charcutería y productos de primera necesidad en El Triunfo. Fiado a vecinos y envío a Sierra Imataca.',
  phone: '0416-7778899',
  tax: 0,
  zones: [
    { name: 'El Triunfo', fee: 0.5 },
    { name: 'Sierra Imataca', fee: 2 },
    { name: 'Piacoa', fee: 4 },
  ],
  freeDeliveryMinimum: 25,
  categories: [
    {
      name: 'Víveres', icon: '🛒', color: '#f59e0b', products: [
        { name: 'Harina de maíz 1 kg', price: 1.2, cost: 0.9, stock: 60, unit: 'paquete' },
        { name: 'Arroz 1 kg', price: 1.3, cost: 1, stock: 45, unit: 'paquete' },
        { name: 'Pasta corta 1 kg', price: 1.5, cost: 1.1, stock: 30, unit: 'paquete' },
        { name: 'Azúcar 1 kg', price: 1.4, cost: 1.05, stock: 3, unit: 'paquete' },
        { name: 'Aceite 1 L', price: 3.2, cost: 2.5, stock: 20, unit: 'botella' },
        { name: 'Caraotas negras 1 kg', price: 2.2, cost: 1.6, stock: 25, unit: 'paquete' },
      ],
    },
    {
      name: 'Charcutería', icon: '🧀', color: '#ef4444', products: [
        { name: 'Queso blanco duro', price: 5.5, cost: 4.2, stock: 15, unit: 'kg' },
        { name: 'Mortadela', price: 4, cost: 3, stock: 10, unit: 'kg' },
        { name: 'Huevos (cartón de 30)', price: 6, cost: 4.8, stock: 12, unit: 'cartón' },
      ],
    },
    {
      name: 'Limpieza e higiene', icon: '🧼', color: '#3b82f6', products: [
        { name: 'Jabón en polvo 1 kg', price: 2.8, cost: 2.1, stock: 18, unit: 'paquete' },
        { name: 'Papel higiénico (4 rollos)', price: 2.5, cost: 1.9, stock: 0, unit: 'paquete' },
        { name: 'Cloro 1 L', price: 1.1, cost: 0.8, stock: 22, unit: 'botella' },
      ],
    },
    {
      name: 'Bebidas', icon: '🥤', color: '#10b981', products: [
        { name: 'Refresco 2 L', price: 2.3, cost: 1.7, stock: 24, unit: 'botella' },
        { name: 'Agua mineral 5 L', price: 2, cost: 1.4, stock: 16, unit: 'botellón' },
      ],
    },
  ],
  customers: [
    { name: 'Carmen Rojas', phone: '0416-1010101', segment: 'REGULAR', creditLimitUsd: 30 },
    { name: 'Pedro Marcano', phone: '0426-2020202', segment: 'REGULAR', creditLimitUsd: 20 },
    { name: 'Yelitza Guevara', phone: '0414-3030303', segment: 'VIP', creditLimitUsd: 50 },
    { name: 'Escuela Básica El Triunfo', phone: '0287-4040404', segment: 'PREMIUM', creditLimitUsd: 100 },
    { name: 'Wilmer Lezama', phone: '0412-5050505', segment: 'NEW' },
  ],
  orders: { count: 36, days: 21, seed: 23 },
  fiado: [
    { customer: 'Carmen Rojas', description: 'Harina, arroz y aceite', amount: 18.6, days: 10, payments: [{ amount: 5, days: 6, method: 'CASH' }, { amount: 4, days: 2, method: 'PAGO_MOVIL' }] },
    { customer: 'Pedro Marcano', description: 'Queso y huevos', amount: 23, days: 18, payments: [{ amount: 3, days: 9, method: 'CASH' }] },
    { customer: 'Yelitza Guevara', description: 'Compra de la quincena', amount: 41.3, days: 7, payments: [] },
    { customer: 'Escuela Básica El Triunfo', description: 'Merienda escolar (refrescos y galletas)', amount: 64, days: 25, payments: [{ amount: 64, days: 3, method: 'TRANSFER' }] },
    { customer: 'Wilmer Lezama', description: 'Cloro y jabón', amount: 3.9, days: 1, payments: [] },
  ],
  expenseCategories: [
    { name: 'Mercancía', color: '#f59e0b', budget: 800 },
    { name: 'Transporte', color: '#3b82f6', budget: 120 },
    { name: 'Servicios', color: '#10b981', budget: 60 },
  ],
  expenses: [
    { description: 'Mercancía Distribuidora San Félix', amount: 380, days: 6, category: 'Mercancía', supplier: 'Distribuidora San Félix', status: 'PAID', paymentMethod: 'TRANSFER' },
    { description: 'Flete San Félix – El Triunfo', amount: 35, days: 6, category: 'Transporte', status: 'PAID' },
    { description: 'Gasolina para el reparto', amount: 12, days: 3, category: 'Transporte', status: 'PAID' },
    { description: 'Planta eléctrica: gasoil', amount: 20, days: 2, category: 'Servicios', status: 'PAID' },
    { description: 'Datos móviles (recarga)', amount: 6, days: 1, category: 'Servicios', status: 'PAID' },
  ],
  pagoMovil: { bankCode: '0175', bankName: 'Banco Bicentenario', holderName: 'Rosa Medina', holderDocument: 'V-14567890', phone: '04167778899' },
  suppliers: [
    { name: 'Distribuidora San Félix', contactName: 'Mario Bastardo', phone: '0286-5550303', category: 'Víveres', purchases: [
      { product: 'Harina de maíz 1 kg', quantity: 60, unitCost: 0.9, days: 6 },
      { product: 'Arroz 1 kg', quantity: 45, unitCost: 1, days: 6 },
      { product: 'Aceite 1 L', quantity: 20, unitCost: 2.5, days: 6, credit: { dueDays: 15 } },
    ] },
  ],
  jobs: [],
}

// Ferretería del piloto en Casacoima (El Triunfo): herramientas, plomería,
// electricidad, pinturas y materiales; precios en $ con su equivalente en Bs.
const FERRETERIA = {
  email: 'ferreteria@demo.com',
  slug: 'ferreteria-el-triunfo',
  description: 'Todo para tu obra y tu hogar en El Triunfo: herramientas, plomería, electricidad, pinturas y materiales. Entregas en El Triunfo y Sierra Imataca.',
  phone: '0287-5551122',
  tax: 0,
  zones: [
    { name: 'El Triunfo', fee: 1 },
    { name: 'Sierra Imataca', fee: 2 },
  ],
  freeDeliveryMinimum: 60,
  categories: [
    {
      name: 'Herramientas', icon: '🔨', color: '#ef4444', products: [
        { name: 'Martillo de uña 16 oz', price: 6.5, cost: 4.2, stock: 14, description: 'Mango de fibra, cabeza forjada.' },
        { name: 'Juego de destornilladores (6 pzas)', price: 8, cost: 5.1, stock: 10, description: 'Planos y estrella, punta imantada.' },
        { name: 'Alicate universal 8"', price: 5.5, cost: 3.4, stock: 12 },
        { name: 'Cinta métrica 5 m', price: 3.2, cost: 2, stock: 20 },
        { name: 'Taladro percutor 600 W', price: 48, cost: 36, stock: 4, description: 'Con maletín y 3 mechas.' },
      ],
    },
    {
      name: 'Plomería y electricidad', icon: '🔧', color: '#3b82f6', products: [
        { name: 'Tubo PVC 1/2" (3 m)', price: 3.8, cost: 2.6, stock: 30, unit: 'tubo' },
        { name: 'Llave de paso 1/2"', price: 4.5, cost: 3, stock: 16 },
        { name: 'Cable eléctrico #12 (metro)', price: 0.9, cost: 0.6, stock: 200, unit: 'metro' },
        { name: 'Toma corriente doble', price: 2.2, cost: 1.3, stock: 25 },
        { name: 'Bombillo LED 12 W', price: 1.8, cost: 1.1, stock: 0, description: 'Luz blanca, ahorrador.' },
      ],
    },
    {
      name: 'Pinturas', icon: '🎨', color: '#8b5cf6', products: [
        { name: 'Pintura de caucho blanca (galón)', price: 14, cost: 10.5, stock: 18, unit: 'galón' },
        { name: 'Pintura de aceite negra (1/4)', price: 5.5, cost: 3.9, stock: 12, unit: 'cuarto' },
        { name: 'Brocha de 3"', price: 2.4, cost: 1.4, stock: 22 },
        { name: 'Rodillo con bandeja', price: 4.8, cost: 3.2, stock: 4 },
      ],
    },
    {
      name: 'Construcción', icon: '🧱', color: '#f59e0b', products: [
        { name: 'Cemento gris (saco 42,5 kg)', price: 9.5, cost: 7.8, stock: 40, unit: 'saco' },
        { name: 'Cabilla 3/8" (barra)', price: 7.2, cost: 5.6, stock: 35, unit: 'barra' },
        { name: 'Clavos 2" (kilo)', price: 2.1, cost: 1.4, stock: 30, unit: 'kilo' },
      ],
    },
  ],
  customers: [
    { name: 'Constructora Delta C.A.', phone: '0287-4441010', email: 'compras@constructoradelta.example.com', segment: 'VIP', creditLimitUsd: 200 },
    { name: 'Wilmer Lezama', phone: '0412-5050505', segment: 'REGULAR' },
    { name: 'Yusmary Salazar', phone: '0414-7070707', segment: 'NEW' },
    { name: 'Escuela Técnica El Triunfo', phone: '0287-4040404', segment: 'PREMIUM', creditLimitUsd: 80 },
  ],
  orders: { count: 22, days: 20, seed: 41 },
  fiado: [
    { customer: 'Constructora Delta C.A.', description: 'Cemento y cabillas (obra del liceo)', amount: 126, days: 14, payments: [{ amount: 60, days: 7, method: 'TRANSFER' }] },
    { customer: 'Wilmer Lezama', description: 'Pintura y brochas', amount: 22.4, days: 4, payments: [] },
  ],
  expenseCategories: [
    { name: 'Mercancía', color: '#f59e0b', budget: 900 },
    { name: 'Transporte', color: '#3b82f6', budget: 150 },
  ],
  expenses: [
    { description: 'Pedido de cemento y cabillas', amount: 540, days: 5, category: 'Mercancía', supplier: 'Aceros del Orinoco', status: 'PAID', paymentMethod: 'TRANSFER' },
    { description: 'Flete Ciudad Guayana – El Triunfo', amount: 60, days: 5, category: 'Transporte', status: 'PAID' },
    { description: 'Gasoil planta eléctrica', amount: 18, days: 2, category: 'Transporte', status: 'PAID' },
  ],
  pagoMovil: { bankCode: '0134', bankName: 'Banesco', holderName: 'Héctor Lezama', holderDocument: 'V-12345678', phone: '04125551122' },
  suppliers: [
    { name: 'Aceros del Orinoco', contactName: 'Luis Brito', phone: '0286-5550404', category: 'Construcción', purchases: [
      { product: 'Cemento gris (saco 42,5 kg)', quantity: 60, unitCost: 7.8, days: 5 },
      { product: 'Cabilla 3/8" (barra)', quantity: 40, unitCost: 5.6, days: 5, credit: { dueDays: 15 } },
    ] },
  ],
  jobs: [
    { title: 'Ayudante de ferretería', description: 'Atención al cliente, despacho y ordenamiento de mercancía. Se valora conocer herramientas y materiales de construcción.', salaryMin: 120, salaryMax: 180, type: 'FULL_TIME', location: 'El Triunfo, Delta Amacuro' },
  ],
}

// Puesto de comida rápida de la profesional (sin local fijo).
const COMIDA_RAPIDA = {
  email: 'comidarapida@demo.com',
  createCommerce: 'Comida Rápida María',
  commerceSector: 'FOOD',
  slug: 'comida-rapida-maria',
  description: 'Hamburguesas, perros calientes y empanadas para llevar en Barquisimeto.',
  phone: '0424-6667788',
  tax: 0,
  zones: [{ name: 'Centro', fee: 1.5 }, { name: 'Este', fee: 2.5 }],
  freeDeliveryMinimum: 0,
  categories: [
    {
      name: 'Rápida', icon: '🍔', color: '#ef4444', products: [
        { name: 'Hamburguesa Clásica', price: 5, cost: 2.2, stock: 30, prep: 12 },
        { name: 'Perro Caliente Especial', price: 2.5, cost: 1, stock: 40, prep: 6 },
        { name: 'Empanada de Carne', price: 1.5, cost: 0.5, stock: 50, prep: 5 },
        { name: 'Papas Fritas', price: 2, cost: 0.6, stock: 40, prep: 6 },
      ],
    },
  ],
  customers: [
    { name: 'Daniel Colmenárez', phone: '0414-1231231', segment: 'REGULAR' },
    { name: 'Mariela Yépez', phone: '0424-3213213', segment: 'NEW' },
  ],
  orders: { count: 18, days: 14, seed: 37 },
  fiado: [],
  expenseCategories: [{ name: 'Insumos', color: '#f59e0b', budget: 300 }],
  expenses: [
    { description: 'Pan y carne molida', amount: 48, days: 3, category: 'Insumos', status: 'PAID' },
    { description: 'Gas', amount: 12, days: 8, category: 'Insumos', status: 'PAID' },
  ],
  pagoMovil: null,
  jobs: [],
}

const SERVICES = [
  {
    email: 'freelancer@demo.com',
    emoji: '🎨', color: '#8b5cf6',
    services: [
      { name: 'Diseño de logo', price: 60, priceUnit: 'proyecto', duration: 4320, description: 'Tres propuestas y dos rondas de cambios. Entrega en PNG, SVG y PDF.', category: 'Diseño' },
      { name: 'Artes para redes sociales (pack de 10)', price: 35, priceUnit: 'paquete', duration: 2880, description: 'Publicaciones e historias con tu marca.', category: 'Diseño' },
      { name: 'Menú digital para restaurante', price: 25, priceUnit: 'proyecto', duration: 1440, description: 'Menú con QR listo para imprimir y compartir.', category: 'Diseño' },
    ],
  },
  {
    email: 'costura@demo.com',
    emoji: '🧵', color: '#ec4899',
    services: [
      { name: 'Mantenimiento de máquina de coser', price: 15, priceUnit: 'servicio', duration: 120, description: 'Limpieza, lubricación y ajuste de tensión. A domicilio en San Cristóbal.', category: 'Reparaciones' },
      { name: 'Reparación de motor y pedal', price: 25, priceUnit: 'servicio', duration: 180, description: 'Diagnóstico y reparación. Repuestos aparte.', category: 'Reparaciones' },
      { name: 'Clases básicas de costura', price: 8, priceUnit: 'hora', duration: 60, description: 'Aprende a usar tu máquina desde cero.', category: 'Clases' },
    ],
  },
  {
    email: 'tecnico@demo.com',
    emoji: '❄️', color: '#06b6d4',
    services: [
      { name: 'Reparación de nevera', price: 20, priceUnit: 'servicio', duration: 120, description: 'Diagnóstico y reparación a domicilio en El Triunfo y Sierra Imataca. Gas y repuestos aparte.', category: 'Reparaciones' },
      { name: 'Mantenimiento de lavadora', price: 15, priceUnit: 'servicio', duration: 90, description: 'Limpieza, revisión de bomba y correas.', category: 'Reparaciones' },
      { name: 'Revisión de aire acondicionado', price: 12, priceUnit: 'servicio', duration: 60, description: 'Limpieza de filtros y chequeo de carga.', category: 'Reparaciones' },
    ],
  },
  {
    email: 'tecnologia@demo.com',
    emoji: '💻', color: '#3b82f6',
    services: [
      { name: 'Página web para negocio', price: 250, priceUnit: 'proyecto', duration: 10080, description: 'Sitio de hasta 5 secciones, dominio y correo corporativo.', category: 'Tecnología' },
      { name: 'Soporte técnico remoto', price: 10, priceUnit: 'hora', duration: 60, description: 'Configuración de equipos, correo e impresoras.', category: 'Tecnología' },
    ],
  },
]

const REVIEWS = [
  { author: 'normal@demo.com', target: 'commerce@demo.com', rating: 5, comment: 'El pabellón está buenísimo y el delivery llegó rápido.', response: '¡Gracias! Te esperamos de nuevo.' },
  { author: 'cliente@demo.com', target: 'commerce@demo.com', rating: 4, comment: 'Muy buenas arepas. El jugo llegó un poco tibio.' },
  { author: 'freelancer@demo.com', target: 'commerce@demo.com', rating: 5, comment: 'Las cachapas son de las mejores de Chacao.' },
  { author: 'cliente@demo.com', target: 'bodega@demo.com', rating: 5, comment: 'Siempre tiene de todo y fía a los vecinos. Muy atenta.', response: 'Gracias, vecino.' },
  { author: 'normal@demo.com', target: 'bodega@demo.com', rating: 4, comment: 'Buenos precios, el envío a Sierra Imataca tardó un poco.' },
  { author: 'normal@demo.com', target: 'freelancer@demo.com', rating: 5, comment: 'El logo quedó excelente, muy profesional.' },
  { author: 'cliente@demo.com', target: 'costura@demo.com', rating: 5, comment: 'Dejó mi máquina como nueva.' },
  { author: 'normal@demo.com', target: 'comidarapida@demo.com', rating: 4, comment: 'Las hamburguesas muy buenas, buen precio.' },
  { author: 'cliente@demo.com', target: 'ferreteria@demo.com', rating: 5, comment: 'Tienen de todo y me asesoraron con la tubería. Buen precio.', response: 'Gracias por la confianza, vecino.' },
  { author: 'empleo@demo.com', target: 'ferreteria@demo.com', rating: 4, comment: 'Buena atención, el taladro estaba como lo mostraban.' },
  { author: 'cliente@demo.com', target: 'tecnico@demo.com', rating: 5, comment: 'Arregló la nevera el mismo día. Puntual y honesto con el precio.', response: 'Para servirle.' },
  { author: 'normal@demo.com', target: 'tecnico@demo.com', rating: 5, comment: 'La lavadora quedó funcionando perfecto.' },
]

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function ensureExchangeRate(prisma) {
  const ves = await prisma.exchangeRate.findUnique({ where: { code: 'VES' } })
  // BcvSyncService crea VES con tasa 1 si al arrancar no alcanza al BCV (sin
  // red): con eso el precio en Bs sale igual al de $. Solo se reemplaza ese
  // marcador; una tasa real (sincronizada o editada) no se toca.
  if (ves && Number(ves.rateToUsd) <= 1) {
    await prisma.exchangeRate.update({
      where: { code: 'VES' },
      data: { rateToUsd: new Prisma.Decimal(245.5), notes: 'Tasa de ejemplo del seed demo; la sincronización con el BCV la reemplaza.' },
    })
    console.log('   💱 Tasa VES provisional (1) reemplazada por una de ejemplo')
    return
  }
  if (ves) return
  await prisma.exchangeRate.create({
    data: {
      code: 'VES', name: 'Bolívar Venezolano', symbol: 'Bs.', rateToUsd: new Prisma.Decimal(245.5),
      isActive: true, isDefault: true, source: 'Manual', notes: 'Tasa de ejemplo del seed demo; actualízala o activa la sincronización con el BCV.',
    },
  })
  console.log('   💱 Tasa VES de ejemplo creada')
}

async function userByEmail(prisma, email) {
  return prisma.user.findUnique({ where: { email }, include: { commerce: true } })
}

async function ensureCommerce(prisma, user, def) {
  let commerce = user.commerce
  if (!commerce && def.createCommerce) {
    commerce = await prisma.commerce.create({
      data: { name: def.createCommerce, ...(def.commerceSector && { sector: def.commerceSector }), userId: user.id, country: user.country, state: user.state, city: user.city, municipality: user.municipality, parish: user.parish },
    })
  }
  if (!commerce) return null

  const slugOwner = await prisma.commerce.findUnique({ where: { slug: def.slug } })
  await prisma.commerce.update({
    where: { id: commerce.id },
    data: {
      ...(!commerce.slug && (!slugOwner || slugOwner.id === commerce.id) ? { slug: def.slug } : {}),
      ...(!commerce.description ? { description: def.description } : {}),
      ...(!commerce.phone ? { phone: def.phone } : {}),
      isPublic: true,
    },
  })
  await prisma.commerceSettings.upsert({
    where: { commerceId: commerce.id },
    create: {
      commerceId: commerce.id, currency: 'USD', tax: new Prisma.Decimal(def.tax),
      deliveryFee: D(def.zones[0]?.fee ?? 0), freeDeliveryMinimum: D(def.freeDeliveryMinimum),
      deliveryZones: def.zones, pickupEnabled: true,
    },
    update: {},
  })
  return prisma.commerce.findUnique({ where: { id: commerce.id } })
}

async function seedCatalog(prisma, commerce, def) {
  const products = []
  for (const [ci, cat] of def.categories.entries()) {
    let category = await prisma.category.findFirst({ where: { name: cat.name, commerceId: commerce.id } })
    if (!category) {
      category = await prisma.category.create({
        data: { name: cat.name, icon: cat.icon, color: cat.color, sortOrder: ci, commerceId: commerce.id },
      })
    }
    for (const [pi, p] of cat.products.entries()) {
      let product = await prisma.product.findFirst({ where: { name: p.name, commerceId: commerce.id } })
      // Foto de prueba: el emoji de la categoría sobre su color, con el nombre.
      const image = media.picture(
        'products', `${media.fileKey(def.slug ?? def.email)}-${media.fileKey(p.name)}`,
        cat.icon, media.tint(cat.color, 0.82), p.name.length > 26 ? p.name.slice(0, 25) + '…' : p.name,
      )
      if (product && image && !product.image) {
        product = await prisma.product.update({ where: { id: product.id }, data: { image } })
      }
      if (!product) {
        const status = p.stock === 0 ? 'OUT_OF_STOCK' : p.stock <= 5 ? 'LOW_STOCK' : 'AVAILABLE'
        product = await prisma.product.create({
          data: {
            name: p.name, description: p.description, price: D(p.price), cost: new Prisma.Decimal(p.cost),
            stock: p.stock, minStock: 5, maxStock: 100, unit: p.unit ?? 'unidad', status,
            sortOrder: pi, preparationTime: p.prep, categoryId: category.id, commerceId: commerce.id,
            ...(image ? { image } : {}),
          },
        })
      }
      products.push(product)
    }
  }
  return products
}

async function seedCustomers(prisma, commerce, def) {
  const byName = {}
  for (const c of def.customers) {
    let customer = await prisma.customer.findFirst({ where: { name: c.name, commerceId: commerce.id } })
    if (!customer) {
      customer = await prisma.customer.create({
        data: {
          name: c.name, phone: c.phone, email: c.email, segment: c.segment,
          creditLimitUsd: c.creditLimitUsd != null ? D(c.creditLimitUsd) : undefined, commerceId: commerce.id,
        },
      })
    }
    byName[c.name] = customer
  }
  return byName
}

async function seedOrders(prisma, commerce, def, products, customers) {
  if ((await prisma.order.count({ where: { commerceId: commerce.id } })) > 0) return 0
  const rand = rng(def.orders.seed)
  const sellable = products.filter((p) => p.stock > 0)
  const customerList = Object.values(customers)
  const year = new Date().getFullYear()
  const sales = {}
  const totals = {}
  let n = 0

  for (let i = 0; i < def.orders.count; i++) {
    n++
    // Los más recientes primero en la lista; hoy quedan algunos en curso.
    const days = Math.floor((i / def.orders.count) * def.orders.days)
    const createdAt = daysAgo(days, between(rand, 8, 20), between(rand, 0, 59))
    let status = 'DELIVERED'
    if (days === 0) status = pick(rand, ['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'DELIVERED'])
    else if (rand() < 0.07) status = 'CANCELLED'
    const delivery = rand() < 0.45
    const zone = delivery ? pick(rand, def.zones) : null

    const lines = []
    const nLines = between(rand, 1, 3)
    for (let l = 0; l < nLines; l++) {
      const product = pick(rand, sellable)
      if (lines.some((x) => x.product.id === product.id)) continue
      lines.push({ product, qty: between(rand, 1, 3) })
    }
    const subtotal = r2(lines.reduce((s, x) => s + Number(x.product.price) * x.qty, 0))
    const tax = r2(subtotal * def.tax / 100)
    const deliveryFee = zone ? zone.fee : 0
    const total = r2(subtotal + tax + deliveryFee)
    const customer = rand() < 0.6 ? pick(rand, customerList) : null
    const paid = status === 'DELIVERED'

    await prisma.order.create({
      data: {
        orderNumber: `ORD-${year}-${String(n).padStart(4, '0')}`,
        customerName: customer?.name ?? pick(rand, ['Cliente de mostrador', 'Cliente', 'Mesa 3', 'Mesa 5']),
        customerPhone: customer?.phone,
        deliveryAddress: zone ? `${zone.name}, cerca de la plaza` : null,
        status,
        orderType: zone ? 'IMMEDIATE' : pick(rand, ['TAKEAWAY', 'DINE_IN']),
        paymentMethod: pick(rand, ['CASH', 'CASH', 'TRANSFER', 'TRANSFER', 'CARD']),
        paymentStatus: paid ? 'PAID' : 'PENDING',
        subtotal: D(subtotal), tax: D(tax), deliveryFee: D(deliveryFee), total: D(total),
        completedAt: paid ? new Date(createdAt.getTime() + 35 * 60000) : null,
        cancelledAt: status === 'CANCELLED' ? new Date(createdAt.getTime() + 10 * 60000) : null,
        cancelReason: status === 'CANCELLED' ? 'El cliente canceló' : null,
        customerId: customer?.id,
        commerceId: commerce.id,
        createdAt,
        items: {
          create: lines.map((x) => ({
            productId: x.product.id, productName: x.product.name, quantity: x.qty,
            unitPrice: x.product.price, subtotal: D(Number(x.product.price) * x.qty),
          })),
        },
      },
    })
    if (paid) {
      for (const x of lines) sales[x.product.id] = (sales[x.product.id] ?? 0) + x.qty
      if (customer) {
        totals[customer.id] = totals[customer.id] ?? { orders: 0, spent: 0 }
        totals[customer.id].orders++
        totals[customer.id].spent += total
      }
    }
  }
  for (const [id, qty] of Object.entries(sales)) {
    await prisma.product.update({ where: { id }, data: { salesCount: qty } })
  }
  for (const [id, t] of Object.entries(totals)) {
    await prisma.customer.update({ where: { id }, data: { totalOrders: t.orders, totalSpent: D(t.spent) } })
  }
  return def.orders.count
}

async function seedCatalogOrders(prisma, commerce, def, products, buyers) {
  if ((await prisma.catalogOrder.count({ where: { commerceId: commerce.id } })) > 0) return 0
  const rand = rng(def.orders.seed + 100)
  const sellable = products.filter((p) => p.stock > 0)
  const plan = [
    { status: 'PENDING', days: 0 },
    { status: 'SEEN', days: 0 },
    { status: 'CONTACTED', days: 1 },
    { status: 'CLOSED', days: 3 },
    { status: 'CLOSED', days: 6 },
    { status: 'CANCELLED', days: 9 },
  ]
  for (const [i, p] of plan.entries()) {
    const buyer = buyers[i % buyers.length]
    const product = sellable[(i * 3) % sellable.length]
    const qty = between(rand, 1, 3)
    const zone = i % 3 === 2 ? null : def.zones[i % def.zones.length]
    const totalEstimate = r2(Number(product.price) * qty)
    const createdAt = daysAgo(p.days, between(rand, 9, 19))
    await prisma.catalogOrder.create({
      data: {
        commerceId: commerce.id, commerceName: commerce.name,
        deliveryType: zone ? 'HOME_DELIVERY' : 'PICKUP',
        address: zone ? `${zone.name}, casa ${between(rand, 2, 60)}` : null,
        city: commerce.city,
        buyerName: `${buyer.firstName} ${buyer.lastName}`, buyerPhone: buyer.phone ?? '0412-0000000', buyerEmail: buyer.email,
        notes: i === 0 ? 'Por favor sin cebolla' : null,
        totalEstimate: D(totalEstimate), status: p.status, requesterId: buyer.id,
        deliveryZone: zone?.name ?? null,
        deliveryFee: zone ? D(totalEstimate >= def.freeDeliveryMinimum && def.freeDeliveryMinimum > 0 ? 0 : zone.fee) : null,
        statusUpdatedAt: p.status === 'PENDING' ? null : createdAt,
        commerceCompletedAt: p.status === 'CLOSED' ? new Date(createdAt.getTime() + 3600000) : null,
        createdAt,
        items: { create: [{ productId: product.id, productName: product.name, unitPrice: product.price, quantity: qty }] },
      },
    })
  }
  return plan.length
}

async function seedFiado(prisma, commerce, ownerId, def, customers) {
  if (!def.fiado.length) return 0
  if ((await prisma.accountReceivable.count({ where: { commerceId: commerce.id } })) > 0) return 0
  for (const f of def.fiado) {
    const paid = f.payments.reduce((s, p) => s + p.amount, 0)
    const fullyPaid = paid >= f.amount
    const createdAt = daysAgo(f.days, 11)
    await prisma.accountReceivable.create({
      data: {
        commerceId: commerce.id, customerId: customers[f.customer]?.id, description: f.description,
        amount: D(f.amount), currencyCode: 'USD', exchangeRateValue: new Prisma.Decimal(1), amountUsd: D(f.amount),
        paidAmount: D(Math.min(paid, f.amount)), status: fullyPaid ? 'PAID' : 'PENDING',
        paidAt: fullyPaid ? daysAgo(f.payments[f.payments.length - 1].days, 16) : null,
        createdBy: ownerId, createdAt,
        payments: {
          create: f.payments.map((p) => ({
            amount: D(p.amount), currencyCode: 'USD', exchangeRateValue: new Prisma.Decimal(1),
            amountUsd: D(p.amount), appliedAmount: D(p.amount), method: p.method,
            createdBy: ownerId, createdAt: daysAgo(p.days, 16),
          })),
        },
      },
    })
  }
  return def.fiado.length
}

async function seedExpenses(prisma, commerce, def) {
  if ((await prisma.expense.count({ where: { commerceId: commerce.id } })) > 0) return 0
  const cats = {}
  for (const c of def.expenseCategories) {
    cats[c.name] = await prisma.expenseCategory.upsert({
      where: { name_commerceId: { name: c.name, commerceId: commerce.id } },
      create: { name: c.name, color: c.color, budget: D(c.budget), commerceId: commerce.id },
      update: {},
    })
  }
  for (const e of def.expenses) {
    await prisma.expense.create({
      data: {
        description: e.description, amount: D(e.amount), date: daysAgo(e.days, 10), type: e.type ?? 'OPERATIONAL',
        status: e.status ?? 'PAID', paymentMethod: e.paymentMethod ?? 'CASH', supplier: e.supplier,
        categoryId: cats[e.category]?.id, commerceId: commerce.id,
      },
    })
  }
  return def.expenses.length
}

async function seedCash(prisma, commerce, ownerId) {
  if ((await prisma.cashSession.count({ where: { commerceId: commerce.id } })) > 0) return
  // Caja de ayer cerrada con una pequeña diferencia, y la de hoy abierta.
  const yesterday = await prisma.cashSession.create({
    data: {
      status: 'CLOSED', openingAmount: D(50), openedAt: daysAgo(1, 7, 30), openedBy: ownerId,
      expectedAmount: D(182.5), countedAmount: D(180), difference: D(-2.5),
      closedAt: daysAgo(1, 21, 0), closedBy: ownerId, closingNotes: 'Faltaron 2,50 $ en sencillo',
      commerceId: commerce.id,
    },
  })
  await prisma.cashMovement.createMany({
    data: [
      { type: 'WITHDRAWAL', amount: D(20), reason: 'Compra de hielo', sessionId: yesterday.id, commerceId: commerce.id, createdAt: daysAgo(1, 13) },
      { type: 'INCOME', amount: D(10), reason: 'Sencillo para vuelto', sessionId: yesterday.id, commerceId: commerce.id, createdAt: daysAgo(1, 8) },
    ],
  })
  await prisma.cashSession.create({
    data: { status: 'OPEN', openingAmount: D(40), openedAt: daysAgo(0, 7, 45), openedBy: ownerId, notes: 'Apertura del día', commerceId: commerce.id },
  })
}

async function seedSuppliers(prisma, commerce, ownerId, def, products) {
  if (!def.suppliers?.length) return 0
  if ((await prisma.supplier.count({ where: { commerceId: commerce.id } })) > 0) return 0
  const byName = Object.fromEntries(products.map((p) => [p.name, p]))
  let purchases = 0
  for (const sdef of def.suppliers) {
    const supplier = await prisma.supplier.create({
      data: {
        name: sdef.name, contactName: sdef.contactName, phone: sdef.phone, category: sdef.category,
        commerceId: commerce.id,
      },
    })
    for (const pdef of sdef.purchases) {
      const product = byName[pdef.product]
      if (!product) continue
      const purchasedAt = daysAgo(pdef.days, 9)
      const purchase = await prisma.purchase.create({
        data: {
          commerceId: commerce.id, productId: product.id, supplierId: supplier.id, quantity: pdef.quantity,
          unitCost: new Prisma.Decimal(pdef.unitCost), currencyCode: 'USD', exchangeRateValue: new Prisma.Decimal(1),
          unitCostUsd: new Prisma.Decimal(pdef.unitCost), purchasedAt, createdBy: ownerId, createdAt: purchasedAt,
        },
      })
      purchases++
      // Compra a crédito: queda la deuda con el proveedor (Cuentas por Pagar).
      if (pdef.credit) {
        const amount = r2(pdef.unitCost * pdef.quantity)
        await prisma.accountPayable.create({
          data: {
            commerceId: commerce.id, supplierId: supplier.id, purchaseId: purchase.id,
            description: `${pdef.quantity} × ${product.name} a crédito`, amount: D(amount), currencyCode: 'USD',
            exchangeRateValue: new Prisma.Decimal(1), amountUsd: D(amount),
            dueDate: daysAhead(pdef.credit.dueDays - pdef.days), createdBy: ownerId, createdAt: purchasedAt,
          },
        })
      }
    }
  }
  return purchases
}

// Teléfono para todos (los recordatorios y pedidos lo usan). El cliente de
// Casacoima queda verificado (identidad y correo) para probar compras y
// contrataciones completas; normal@demo.com queda sin verificar a propósito
// para probar el flujo de verificación.
const DEMO_CONTACT = {
  'commerce@demo.com': { phone: '0414-5551234' },
  'bodega@demo.com': { phone: '0416-7778899' },
  'comidarapida@demo.com': { phone: '0424-6667788' },
  'tecnologia@demo.com': { phone: '0412-4443322' },
  'freelancer@demo.com': { phone: '0424-1112299' },
  'costura@demo.com': { phone: '0276-5553344' },
  'delivery@demo.com': { phone: '0412-9998877' },
  'normal@demo.com': { phone: '0412-3334455' },
  'ferreteria@demo.com': { phone: '0287-5551122' },
  'tecnico@demo.com': { phone: '0414-8887766' },
  'empleo@demo.com': { phone: '0416-2223344', kycStatus: 'APPROVED', emailVerified: true },
  'cliente@demo.com': { phone: '0426-8889900', kycStatus: 'APPROVED', emailVerified: true },
}

async function seedDemoContacts(prisma) {
  for (const [email, data] of Object.entries(DEMO_CONTACT)) {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, phone: true } })
    if (!user) continue
    await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(!user.phone ? { phone: data.phone } : {}),
        ...(data.kycStatus ? { kycStatus: data.kycStatus } : {}),
        ...(data.emailVerified ? { emailVerified: true } : {}),
      },
    })
  }
}

async function seedPagoMovil(prisma, ownerId, pm) {
  if (!pm) return
  if ((await prisma.sellerPaymentAccount.count({ where: { userId: ownerId } })) > 0) return
  await prisma.sellerPaymentAccount.create({
    data: { userId: ownerId, method: 'PAGO_MOVIL', currency: 'VES', ...pm },
  })
}

async function seedJobs(prisma, commerce, ownerId, def, applicants) {
  if (!def.jobs.length) return
  if ((await prisma.job.count({ where: { employerId: ownerId } })) > 0) return
  for (const [i, j] of def.jobs.entries()) {
    const job = await prisma.job.create({
      data: {
        title: j.title, description: j.description, salaryMin: D(j.salaryMin), salaryMax: D(j.salaryMax),
        salaryCurrency: 'USD', location: j.location, type: j.type, modality: 'IN_PERSON',
        experienceLevel: i === 0 ? '1-2 años' : 'Sin experiencia', expiresAt: daysAhead(30),
        employerId: ownerId, commerceId: commerce.id, createdAt: daysAgo(8 - i * 3),
      },
    })
    for (const [k, a] of applicants.entries()) {
      if (i === 1 && k > 0) continue
      await prisma.jobApplication.create({
        data: {
          jobId: job.id, applicantId: a.id, email: a.email, phone: a.phone ?? undefined,
          coverLetter: 'Hola, me interesa el puesto. Tengo disponibilidad inmediata.',
          status: k === 0 ? 'SEEN' : 'PENDING', createdAt: daysAgo(5 - k),
        },
      })
    }
  }
}

async function seedDriverAndDeliveries(prisma, commerce, driverUser) {
  let driver = await prisma.driver.findUnique({ where: { userId: driverUser.id } })
  if (!driver) {
    driver = await prisma.driver.create({
      data: {
        name: `${driverUser.firstName} ${driverUser.lastName}`, phone: '0412-9998877', vehicleType: 'MOTORCYCLE',
        vehiclePlate: 'AB1C23D', vehicleModel: 'Bera SBR 150', commerceId: commerce.id, userId: driverUser.id,
      },
    })
  }
  if ((await prisma.delivery.count({ where: { commerceId: commerce.id } })) > 0) return
  const orders = await prisma.order.findMany({
    where: { commerceId: commerce.id, deliveryAddress: { not: null }, status: { not: 'CANCELLED' } },
    orderBy: { createdAt: 'desc' },
    take: 8,
  })
  let delivered = 0
  for (const [i, o] of orders.entries()) {
    const status = i === 0 ? 'ASSIGNED' : i === 1 ? 'IN_TRANSIT' : 'DELIVERED'
    if (status === 'DELIVERED') delivered++
    await prisma.delivery.create({
      data: {
        orderNumber: o.orderNumber, customerName: o.customerName, customerPhone: o.customerPhone,
        deliveryAddress: o.deliveryAddress, total: o.total, deliveryFee: o.deliveryFee, status,
        estimatedTime: 25, driverId: driver.id, commerceId: commerce.id,
        pickedUpAt: status !== 'ASSIGNED' ? new Date(o.createdAt.getTime() + 20 * 60000) : null,
        deliveredAt: status === 'DELIVERED' ? new Date(o.createdAt.getTime() + 40 * 60000) : null,
        amountCollected: status === 'DELIVERED' ? o.total : null,
        collectedMethod: status === 'DELIVERED' ? (o.paymentMethod === 'CASH' ? 'CASH' : 'TRANSFER') : null,
        createdAt: o.createdAt,
      },
    })
  }
  await prisma.driver.update({
    where: { id: driver.id },
    data: { totalDeliveries: delivered, status: orders.length > 1 ? 'ON_DELIVERY' : 'AVAILABLE', rating: 4.8 },
  })
}

async function seedServices(prisma, users) {
  const byProvider = {}
  for (const s of SERVICES) {
    const provider = users[s.email]
    if (!provider) continue
    byProvider[s.email] = []
    for (const def of s.services) {
      let category = await prisma.serviceCategory.findFirst({ where: { name: def.category } })
      if (!category) category = await prisma.serviceCategory.create({ data: { name: def.category } })
      let service = await prisma.service.findFirst({ where: { name: def.name, userId: provider.id } })
      const image = s.emoji
        ? media.picture('services', `${media.fileKey(def.name)}`, s.emoji, media.tint(s.color, 0.8), def.name.length > 26 ? def.name.slice(0, 25) + '…' : def.name)
        : null
      if (!service) {
        service = await prisma.service.create({
          data: {
            name: def.name, description: def.description, price: D(def.price), priceUnit: def.priceUnit,
            duration: def.duration, categoryId: category.id, userId: provider.id,
            ...(image ? { images: [image] } : {}),
          },
        })
      } else if (image && !(service.images?.length)) {
        service = await prisma.service.update({ where: { id: service.id }, data: { images: [image] } })
      }
      byProvider[s.email].push(service)
    }
  }
  return byProvider
}

async function seedServiceRequests(prisma, users, servicesByProvider) {
  const clients = [users['normal@demo.com'], users['cliente@demo.com']].filter(Boolean)
  if (!clients.length) return 0
  let created = 0
  // Por prestador: una consulta abierta, una respondida y solicitudes en
  // distintos estados (pendiente, agendada, en progreso y cerrada).
  const plan = [
    { kind: 'inquiry', status: 'OPEN', days: 0 },
    { kind: 'inquiry', status: 'RESPONDED', days: 2 },
    { kind: 'request', status: 'PENDING', days: 1 },
    { kind: 'request', status: 'SCHEDULED', days: 3, ahead: 2 },
    { kind: 'request', status: 'IN_PROGRESS', days: 5 },
    { kind: 'request', status: 'CLOSED', days: 12 },
  ]
  for (const [email, services] of Object.entries(servicesByProvider)) {
    const provider = users[email]
    if (!services.length) continue
    if ((await prisma.serviceRequest.count({ where: { providerId: provider.id } })) > 0) continue
    if ((await prisma.serviceInquiry.count({ where: { providerId: provider.id } })) > 0) continue
    const providerName = `${provider.firstName} ${provider.lastName}`
    for (const [i, p] of plan.entries()) {
      const client = clients[i % clients.length]
      const service = services[i % services.length]
      const createdAt = daysAgo(p.days, 10 + i)
      if (p.kind === 'inquiry') {
        await prisma.serviceInquiry.create({
          data: {
            serviceId: service.id, providerId: provider.id, requesterId: client.id, modality: 'ANY',
            preferredDate: daysAhead(4), preferredTime: '10:00', city: client.city, clientPhone: client.phone,
            message: `Hola, ¿tienes disponibilidad para "${service.name}" esta semana? ¿Cuánto tardas?`,
            providerResponse: p.status === 'RESPONDED' ? 'Hola, sí. Puedo empezar el jueves; el precio es el publicado.' : null,
            status: p.status, createdAt,
          },
        })
      } else {
        const sr = await prisma.serviceRequest.create({
          data: {
            serviceId: service.id, serviceName: service.name, providerId: provider.id, providerName,
            modality: 'ANY', preferredDate: p.ahead ? daysAhead(p.ahead) : daysAgo(p.days - 1, 10),
            city: client.city, clientName: `${client.firstName} ${client.lastName}`,
            clientPhone: client.phone ?? '0412-0000000', clientEmail: client.email,
            description: `Necesito ${service.name.toLowerCase()}.`, price: service.price, priceUnit: service.priceUnit,
            status: p.status, statusUpdatedAt: p.status === 'PENDING' ? null : createdAt,
            providerNotes: p.status === 'IN_PROGRESS' ? 'Trabajando en la primera versión.' : null,
            providerCompletedAt: p.status === 'CLOSED' ? daysAgo(p.days - 3) : null,
            requesterCompletedAt: p.status === 'CLOSED' ? daysAgo(p.days - 4) : null,
            estimatedStartAt: p.ahead ? daysAhead(p.ahead) : null,
            requesterId: client.id, createdAt,
          },
        })
        if (p.status !== 'PENDING') {
          await prisma.serviceRequestStatusHistory.create({
            data: { serviceRequestId: sr.id, previousStatus: 'PENDING', newStatus: p.status, changedBy: provider.id, createdAt },
          })
        }
      }
      created++
    }
  }
  return created
}

async function seedReviews(prisma, users) {
  const targets = new Set()
  for (const r of REVIEWS) {
    const author = users[r.author]
    const target = users[r.target]
    if (!author || !target) continue
    const exists = await prisma.review.findUnique({ where: { authorId_targetId: { authorId: author.id, targetId: target.id } } })
    if (exists) continue
    await prisma.review.create({
      data: {
        rating: r.rating, comment: r.comment, authorId: author.id, targetId: target.id,
        response: r.response, respondedAt: r.response ? daysAgo(1) : null, createdAt: daysAgo(between(rng(r.rating * 7 + r.comment.length), 2, 20)),
      },
    })
    targets.add(target.id)
  }
  // Mismo cache que ProfilesService.recalculateCommerceRating.
  for (const targetId of targets) {
    const commerce = await prisma.commerce.findUnique({ where: { userId: targetId }, select: { id: true } })
    if (!commerce) continue
    const agg = await prisma.review.aggregate({ where: { targetId, isHidden: false }, _avg: { rating: true }, _count: { rating: true } })
    await prisma.commerce.update({
      where: { id: commerce.id },
      data: { avgRating: agg._avg.rating ? Number(agg._avg.rating.toFixed(2)) : null, reviewsCount: agg._count.rating },
    })
  }
}

// ─── Entrada ─────────────────────────────────────────────────────────────────

async function seedDemoData(prisma) {
  console.log('\n🧪 Datos de prueba (catálogo, pedidos, servicios...)')
  await ensureExchangeRate(prisma)
  await seedDemoContacts(prisma)

  const emails = [
    'commerce@demo.com', 'bodega@demo.com', 'comidarapida@demo.com', 'tecnologia@demo.com',
    'freelancer@demo.com', 'costura@demo.com', 'delivery@demo.com', 'normal@demo.com', 'cliente@demo.com',
    'ferreteria@demo.com', 'tecnico@demo.com', 'empleo@demo.com',
  ]
  const users = {}
  for (const e of emails) {
    const u = await userByEmail(prisma, e)
    if (u) users[e] = u
  }
  const buyers = [users['normal@demo.com'], users['cliente@demo.com']].filter(Boolean)
  // Quienes se postulan a las vacantes: el candidato primero, luego los compradores.
  const applicants = [users['empleo@demo.com'], ...buyers].filter(Boolean)

  for (const def of [RESTAURANT, BODEGA, FERRETERIA, COMIDA_RAPIDA]) {
    const owner = users[def.email]
    if (!owner) continue
    const commerce = await ensureCommerce(prisma, owner, def)
    if (!commerce) continue
    const products = await seedCatalog(prisma, commerce, def)
    const customers = await seedCustomers(prisma, commerce, def)
    const orders = await seedOrders(prisma, commerce, def, products, customers)
    const catalogOrders = await seedCatalogOrders(prisma, commerce, def, products, buyers)
    const fiado = await seedFiado(prisma, commerce, owner.id, def, customers)
    const expenses = await seedExpenses(prisma, commerce, def)
    await seedCash(prisma, commerce, owner.id)
    const purchases = await seedSuppliers(prisma, commerce, owner.id, def, products)
    await seedPagoMovil(prisma, owner.id, def.pagoMovil)
    await seedJobs(prisma, commerce, owner.id, def, applicants)
    console.log(`   🏪 ${commerce.name} (/loja/${commerce.slug ?? def.slug}): ${products.length} productos, ${orders} pedidos POS, ${catalogOrders} pedidos de tienda, ${fiado} fiados, ${expenses} gastos, ${purchases} compras`)
  }

  const restaurant = users['commerce@demo.com']?.commerce
    ?? (users['commerce@demo.com'] && (await prisma.commerce.findUnique({ where: { userId: users['commerce@demo.com'].id } })))
  if (restaurant && users['delivery@demo.com']) {
    await seedDriverAndDeliveries(prisma, restaurant, users['delivery@demo.com'])
    console.log('   🛵 Repartidor y entregas del restaurante')
  }

  const services = await seedServices(prisma, users)
  const requests = await seedServiceRequests(prisma, users, services)
  console.log(`   🧰 Servicios: ${Object.values(services).flat().length}; consultas y solicitudes nuevas: ${requests}`)

  await seedReviews(prisma, users)
  console.log('   ⭐ Reseñas')

  await seedDemoProfiles(prisma)
  await seedDemoCommunity(prisma)
}

module.exports = { seedDemoData }
