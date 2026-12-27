# Plan: WorkPlace como red económica de Casacoima

Regla del producto: **primero conectar, después facilitar operaciones, al final automatizar y monetizar.**
Piloto: El Triunfo y Sierra Imataca (municipio Casacoima, Delta Amacuro), un solo mercado local medido por separado.

## Auditoría inicial (2026-12-14; las brechas de Fase 1 y 2 ya están cerradas)

| Necesidad del plan | Hoy | Brecha |
|---|---|---|
| Buscar sin registrarse | Existen `/loja/:slug`, `/p/:usuario`, `/servicio/:id` y la API del catálogo es pública | **`/search` exige sesión: no hay directorio público**; desde Google solo se llega a enlaces sueltos |
| Compartir por WhatsApp / Google | SEO para crawlers en tiendas y perfiles; sitemap | Servicios sin SEO ni sitemap; la página pública del servicio no muestra modalidad, duración ni trabajos completados y no tiene «Compartir» |
| Filtrar por localidad | Catálogo de servicios filtra por parroquia/municipio/ciudad | Tiendas no se pueden listar ni filtrar por localidad |
| Conectividad irregular | PWA con precache del shell | Sin caché de datos públicos: sin red, el directorio y las fichas no cargan |
| Disponibilidad con fecha | No auditado | Mostrar «actualizado hace…» en productos y disponibilidad |
| Onboarding por promotores | No existe | Rol/modo promotor con acciones auditadas |
| Confianza | Reseñas verificadas, teléfono verificado | Separar visualmente «teléfono confirmado / datos revisados / con historial» |
| Métricas del piloto | Visitas de tienda, métricas por servicio | Panel por localidad: solicitudes, % respondido < 24 h, comercios activos |

## Fases (estado al 2026-12-26)

### Fase 1 — Descubrir sin cuenta ✅
Directorio público `GET /catalog/directory` y `/explorar` con filtro por localidad, ficha pública del servicio con «Compartir», SEO y sitemap de servicios, y caché de lecturas públicas en la PWA.

### Fase 2 — Confianza y operación local ✅
- Etiquetas de confianza separadas (teléfono confirmado, datos revisados, con historial) y «Actualizado hace…» con recordatorio al comercio a los 7 días.
- Modo promotor con alta asistida y auditoría (ver [`modo-promotor.md`](./modo-promotor.md)).
- Panel del piloto por localidad con metas: `/pilot-admin`.
- Ventas sin señal con cola local: `/quick-sales`.

### Lo construido además, para el piloto
- **Lotes por preventa** (pescado/marisco) con cadena de frío, mínimo de kilos, adelanto directo al organizador y **reserva sin cuenta** por enlace de WhatsApp (`/lote/:id`, `/reserva/:token`).
- **Red de comida** (`/comida`) y **reparto de WorkPlace** para locales sin repartidor: el local pide el envío, lo toma un repartidor aprobado y su tarifa va en el pedido.
- Herramientas del emprendedor: calculadoras (viaje, cotización, reposición), presupuestos con enlace, ingresos y gastos, cierre del día, vencimientos y mermas, stock fraccionario, fiados con cola de cobro y caja en Bs.
- Avisos por Telegram (incluidos lotes y reparto) y enlaces `wa.me` para compartir y cobrar.

- **Nexo Comunidad (etapas 1 a 3)**: feed por zona con seis tipos de publicación, fotos, comentarios cortos, «me ayudó» e insignia de vecino útil, seguir vecinos, reportes, cola de moderación y resumen semanal en Telegram, capitanes de zona, métricas del piloto y enlace a VTP (`/nexo`, `/nexo/capitan`, `/community-moderation`). Apagado por defecto: se enciende en Ajustes de la plataforma cuando haya quien modere. Diseño y límites: ver el CHANGELOG.

### Fase 3 — Abastecimiento (sin construir a propósito)
Solicitud de abastecimiento: un comercio publica lo que necesita y varios proveedores cotizan; cierre directo entre partes. Validar antes con 3–5 productores reales.

### Fase 4 — Monetización (sin construir a propósito; solo con datos del piloto)
Suscripción de comercio, promoción patrocinada etiquetada, herramientas avanzadas de profesional, coordinación de abastecimiento. Programa fundador con condiciones y duración definidas.

### Antes de abrir el piloto
Correr 1–2 lotes reales, completar `/pilot-admin` con los umbrales, registrar el webhook de Telegram con su secreto (`TELEGRAM_WEBHOOK_SECRET`), acordar tarifas de referencia por zona para el reparto y revisar en un teléfono real las pantallas nuevas.

## Indicadores de éxito del piloto (definir umbrales con el equipo local)

> Los umbrales se cargan como metas en `/pilot-admin` (clave `pilot.targets`). El historial de catálogos se guarda cada domingo; los contactos son un contador diario anónimo por tienda.
- Solicitudes semanales por localidad.
- % de solicitudes respondidas en menos de 24 h.
- Comercios que actualizan su disponibilidad al menos una vez por semana.
- Visitas sin cuenta que terminan en contacto.

## Riesgos
Dependencia de dos promotores; conectividad y cortes eléctricos; desconfianza ante el cobro; masa crítica en un mercado de ~30–40 mil habitantes; crecidas estacionales. Decidir de antemano qué se hace si a los 90 días no hay tracción.
