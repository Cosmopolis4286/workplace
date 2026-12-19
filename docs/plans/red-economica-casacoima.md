# Plan: WorkPlace como red económica de Casacoima

Regla del producto: **primero conectar, después facilitar operaciones, al final automatizar y monetizar.**
Piloto: El Triunfo y Sierra Imataca (municipio Casacoima, Delta Amacuro), un solo mercado local medido por separado.

## Auditoría (estado al 2026-12-14)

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

## Fases

### Fase 1 — Descubrir sin cuenta (este PR)
1. `GET /catalog/directory` (público, con límite): negocios publicados con búsqueda, filtro por localidad y tipo, y las localidades disponibles con conteo.
2. Página pública `/explorar` (negocios + servicios) con filtro por localidad y enlace a registrarse solo al actuar.
3. Página pública del servicio: modalidad, duración, trabajos completados, «Compartir» (WhatsApp / copiar enlace).
4. SEO para crawlers de `/servicio/:id` y servicios + `/explorar` en el sitemap/robots.
5. PWA: caché «stale-while-revalidate» de lecturas públicas del catálogo para conexiones inestables.

### Fase 2 — Confianza y operación local
- Etiquetas de confianza separadas en perfiles/tiendas (teléfono confirmado, datos revisados, con historial).
- «Actualizado hace…» en disponibilidad y precios; recordatorio al comercio cuando lleva > 7 días sin actualizar.
- Modo promotor: alta asistida de comercios con registro de auditoría (quién, qué, cuándo) y permisos acotados.
- ~~Panel del piloto por localidad con los indicadores de éxito.~~ Hecho: `/pilot-admin`.
- ~~Modo «offline primero» para registrar ventas (cola local que sincroniza).~~ Hecho: `/quick-sales`.

### Fase 3 — Abastecimiento
- Solicitud de abastecimiento: un comercio publica lo que necesita, varios proveedores cotizan; cierre directo entre partes.
- Validar antes con 3–5 productores reales.

### Fase 4 — Monetización (solo con datos del piloto)
Suscripción de comercio, promoción patrocinada etiquetada, herramientas avanzadas de profesional, coordinación de abastecimiento. Programa fundador con condiciones y duración definidas.

## Indicadores de éxito del piloto (definir umbrales con el equipo local)

> Los umbrales se cargan como metas en `/pilot-admin` (clave `pilot.targets`). El historial de catálogos se guarda cada domingo; los contactos son un contador diario anónimo por tienda.
- Solicitudes semanales por localidad.
- % de solicitudes respondidas en menos de 24 h.
- Comercios que actualizan su disponibilidad al menos una vez por semana.
- Visitas sin cuenta que terminan en contacto.

## Riesgos
Dependencia de dos promotores; conectividad y cortes eléctricos; desconfianza ante el cobro; masa crítica en un mercado de ~30–40 mil habitantes; crecidas estacionales. Decidir de antemano qué se hace si a los 90 días no hay tracción.
