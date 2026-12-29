# Changelog

Registro cronológico de cambios relevantes del proyecto. Formato inspirado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/). Ver `WORKPLACE_STATUS_FEEDBACK.md` para el snapshot de estado actual y `WORKPLACE_VISION.md` para la visión de producto de largo plazo.

## [Unreleased]

### Nexo Comunidad: vista previa al compartir una publicación por WhatsApp (2026-12-29)
- Al pegar el enlace de una publicación de Nexo (`/nexo/:id`) en WhatsApp, Telegram, Facebook, etc., el chat ahora muestra una **tarjeta**: «🙋 Necesito: Necesito un plomero en El Triunfo», la zona, quién publicó y, si tiene, **la primera foto**. Antes salía un enlace pelado porque la app es SPA y esos servicios no ejecutan JavaScript.
- Igual que perfiles, tiendas y servicios, el HTML con las metaetiquetas se sirve **solo a rastreadores**; las personas reciben la app de siempre. Solo para lo que se puede ver sin sesión (abierto o ya resuelto); lo retirado o en revisión sigue sin mostrarse. Lleva `noindex`: las publicaciones vencen y no deben aparecer en Google.
- Sin cambios en el backend ni migración.

### Nexo Comunidad: alertas por parroquia (2026-12-29)
- Al crear una alerta en **Mis alertas** se puede indicar una **parroquia** (opcional): «avísame de *plomero* solo en El Triunfo». Sin parroquia, la alerta sigue siendo de todo el municipio, como antes. La lista muestra «El Triunfo, Casacoima».
- Al publicarse algo, avisa a las alertas del municipio **sin parroquia** y a las de **esa parroquia** (sin importar mayúsculas); una publicación sin parroquia solo avisa a las de todo el municipio. Cada vecino sigue recibiendo un solo aviso por publicación. La misma búsqueda en otra parroquia ya no cuenta como repetida.
- API: `POST /community/alerts` acepta `parish` (opcional, hasta 80); la lista y las alertas traen `parish`. Migración `20261229180000_community_alert_parish` (columna `parish` con `''` por defecto, así las alertas existentes siguen valiendo para todo el municipio).

### Nexo Comunidad: página «Mis alertas» (2026-12-29)
- Nueva página **`/nexo/alertas`** («Mis alertas de Nexo 🔔») con todas las alertas de zona de la persona en un solo lugar: crear una (texto + zona, con la zona de Nexo ya puesta), ver cuándo se creó, **Ver en Nexo** (abre la lista con esa búsqueda y esa zona) y **Quitar** con la confirmación propia de la app. Avisa si ya existe la misma alerta y si se llegó al máximo de 5.
- En la cabecera de Nexo, quien tiene sesión ve el enlace **🔔 Mis alertas**. Nexo ahora entiende `?q=` y `?zona=` en la dirección.
- `/nexo/alertas` pide sesión aunque el resto de `/nexo/` se lea sin cuenta (`PRIVATE_ROUTES`). Sin cambios en el backend ni migración.

### Nexo Comunidad: «Se busca» para pedidos sin respuesta (2026-12-29)
- Un **pedido** abierto que lleva **más de 48 horas sin ninguna respuesta** muestra la marca **👀 Se busca** en la lista y en su detalle, y aparece en un filtro nuevo **«Se busca»** («Pedidos de tu zona que llevan más de 2 días sin respuesta») para que los vecinos que puedan ayudar lo encuentren rápido. Es un estado derivado: en cuanto alguien responde, la marca desaparece sola.
- **Empujón único** (cada día a las 9:00 de Caracas): al autor se le avisa «Tu pedido sigue sin respuesta» (con Telegram) para que agregue un detalle o lo comparta por WhatsApp, y a los **capitanes de su zona** (hasta 10) que lo muevan entre los vecinos. Una sola vez por pedido (candado en Redis), solo entre las 48 horas y los 10 días, y no se insiste en lo cerrado, vencido o en revisión.
- API: `GET /community/feed?seeking=1`; las publicaciones traen `seeking`. Sin migración.

### Nexo Comunidad: «Yo también» en pedidos y avisos (2026-12-29)
- En un **pedido** («Necesito…») aparece **🙋 Yo también lo necesito** y en un **aviso** **A mí también me afecta**: un toque suma tu interés sin escribir un comentario, y otro lo quita. Se ve cuántos vecinos se sumaron («3 vecinos más») en el detalle y en la lista de Nexo. Sin sesión, el botón lleva a iniciar sesión.
- Una vez por persona y publicación; no se puede en lo propio, en otros tipos (ofertas, ventas, perdidos, recomendaciones), ni en lo cerrado, vencido o en revisión.
- Al autor se le avisa solo en hitos (1, 5, 10, 25 y 50 vecinos) para no llenarlo de notificaciones, y sumar, quitar y volver a sumar no repite el aviso.
- API: `PUT /community/posts/:id/interest` con `{ on }`; el detalle trae `interested` e `interestCount` y la lista `interestCount`. Migración `20261229170000_community_interest`.

### Directorio útil: aviso de datos viejos y «Reportar un dato malo» (2026-12-29)
- **Fecha de verificación:** cada lugar guarda cuándo el equipo confirmó por última vez que su dato sigue vigente (al cargarlo, al corregir un dato, o con el botón nuevo «Marcar verificado»). Cambiar solo el turno o el orden no cuenta.
- **Datos viejos:** un lugar sin verificar nunca, o hace más de **90 días** (farmacias, salud, emergencias) o **180 días** (el resto), queda «Por revisar». El público ve «⚠️ Este dato lleva tiempo sin revisarse: confirma antes de ir» y «Verificado hace 3 semanas»; el equipo ve la etiqueta y un filtro «Solo lo que hay que revisar».
- **Reportar un dato malo:** en cada lugar de `/directorio`, sin cuenta: teléfono que no funciona, ya cerró, dirección o horario mal, otro, con un detalle opcional. Llega al equipo como «N avisos» en ese lugar (con los motivos), y los lugares con avisos salen primero. «Marcar verificado» cierra los avisos.
- **Sin abuso ni datos personales:** máximo 5 avisos por minuto por IP, el mismo aviso de la misma persona no se repite, tope de 30 abiertos por lugar, y no se guarda la IP (solo un hash corto).
- Migración `20261229160000_directory_verification` (columna `lastVerifiedAt` y tabla `useful_place_reports`).

### Nexo Comunidad: cerrar una publicación agradeciendo a quien ayudó (2026-12-29)
- Al tocar **Ya está resuelto** en una publicación con respuestas aparece **«¿Quién te ayudó?»**: marcas las respuestas que te sirvieron (hasta 5) y eliges **Cerrar y agradecer** o **Cerrar sin agradecer**. Si nadie respondió, se cierra directo como siempre.
- Las respuestas marcadas quedan como **«me ayudó»** (base del vecino útil) y cada vecino recibe un solo aviso: «¡Te dieron las gracias!», con el nombre de quien cerró y el enlace a la publicación. Lo que ya estaba marcado no se repite. Antes había que volver y marcar respuesta por respuesta.
- Desde **Mis publicaciones**, «Ya está resuelto» abre el detalle directamente con el panel de gracias si ya hay respuestas.
- API: `PUT /community/posts/:id/resolve` acepta `thanksCommentIds` (opcional, máx. 5; solo respuestas visibles de esa publicación y que no sean del autor: si alguna no corresponde no se cierra nada). Un fallo al avisar no frena el cierre. Sin migraciones.

### Nexo Comunidad: alertas de zona «Avísame cuando publiquen…» (2026-12-29)
- Al buscar en Nexo aparece **🔔 Avísame**: guardas la búsqueda («bombona», «plomero») para la zona que estás viendo y, cuando un vecino publica algo que incluye todas esas palabras (en título o detalle, sin importar tildes ni mayúsculas), te llega una notificación que abre la publicación. Hasta 5 alertas por persona; se ven y se quitan desde la misma pantalla.
- Un vecino recibe un solo aviso por publicación aunque varias alertas coincidan, nunca el autor por lo suyo, con tope de 100 avisos por publicación. Solo avisa de lo que ya es visible: lo que queda en revisión avisa cuando se aprueba. Un fallo al avisar no frena la publicación.
- API: `GET/POST /community/alerts` (idempotente) y `DELETE /community/alerts/:id`; cada persona ve y borra solo las suyas. Migración `20261229160000_community_alerts`.
- Las reglas de texto de las alertas (normalizar, palabras, coincidencia) pasaron a un lugar común, `alert-match.util`, que usan también las alertas de empleo.

### Nexo Comunidad: buscar, «Mis publicaciones» y publicaciones que no se vuelven viejas (2026-12-29)
- **Buscar en Nexo:** caja de búsqueda sobre el feed de la zona («gas», «plomero», «bicicleta»). Cada palabra debe estar en el título o el detalle, en cualquier orden y con o sin tilde; funciona también sin sesión. Si no hay nada, lo dice y invita a publicarlo.
- **Mis publicaciones:** nueva pestaña junto a «Mi zona» y «Vecinos que sigo». Hasta ahora el autor no tenía dónde ver lo que publicó. Cada una muestra su estado («Activa · vence en 2 días», «Vence mañana», «Venció», «En revisión», «Resuelta») con los botones **Renovar** y **Ya está resuelto**.
- **Renovar:** alarga la publicación por otro período completo de su tipo (14 días pedidos y ofertas, 30 ventas y perdidos). Se puede cuando faltan 3 días o menos para que venza, o hasta 14 días después de vencida: no se extiende de golpe ni se revive lo resuelto, retirado o en revisión. También está en el detalle para el autor.
- **Recordatorio de vencimiento:** cada día a las 9:00 (Caracas) se avisa al autor de lo que vence en las próximas 24 horas (pedidos, ofertas, ventas y perdidos) con «¿Todavía te sirve tu publicación?» y el enlace para renovarla o cerrarla. Un candado por publicación evita avisar dos veces. Así Nexo no se llena de cosas viejas.
- API: `GET /public/community/feed?q=`, `PUT /community/posts/:id/renew`; `GET /community/mine` y el detalle del autor traen `expiresAt` y `canRenew`. Sin migraciones.

### Directorio útil: carga masiva desde una hoja de cálculo (2026-12-29)
- En **Directorio útil** (administración) hay un bloque nuevo, «Cargar muchos lugares desde una hoja de cálculo»: se pegan las celdas copiadas de Excel o Google Sheets (o se sube un .csv) y se importan de una vez, en vez de lugar por lugar. Hay una plantilla para descargar.
- Obligatorias: **nombre** y **categoría** (acepta «farmacias», «salud», «policía», «bancos»…, con o sin tildes). Opcionales: teléfono, whatsapp, zona, dirección, horario, notas. Detecta solo si va separado por tabulador, «;» o «,».
- Antes de importar muestra cuántos lugares están listos y qué filas tienen problemas (sin nombre, categoría no reconocida), con su número de fila de la hoja. Las filas malas no impiden importar las buenas.
- **Repetir la carga no duplica**: un lugar con el mismo nombre y teléfono se salta. Máximo 200 filas por carga y 300 lugares en total.

### Los textos que escriben los negocios rechazan groserías (2026-12-29)
- Productos y packs, servicios, empleos, compras grupales, lotes de preventa, publicaciones, y nombre y anuncio de la tienda ya no se guardan si traen groserías o contenido sexual explícito; se avisa a quien los escribe.
- A propósito **solo groserías**: en un negocio, política y religión darían falsos positivos («tacos al pastor», «Ferretería Machado», «frente a la iglesia»), y los teléfonos o enlaces son normales en una tienda.
- Corrección: una «x» suelta («2 x 1», «talla X») ya no se toma por contenido sexual en el filtro de «Se busca», Nexo y comentarios.

### Empleos: página «Mis alertas» (2026-12-28)
- Nueva página `/job-alerts` para administrar tus alertas de empleo: ves todas (con cuándo las creaste), guardas una nueva con su propio campo, entras a **Ver empleos** con esa búsqueda y las quitas con confirmación. Avisa cuando llegas a las 5 y no deja repetir una alerta.
- Se llega desde el botón **Mis alertas** de la pestaña Empleos de Descubrir y desde el enlace «Administrar» de la tarjeta de alertas.
- Solo frontend: usa la API de alertas que ya existía.

### Comentarios, reseñas y respuestas a reseñas pasan por el filtro de contenido (2026-12-29)
- Los **comentarios en publicaciones**, las **reseñas** (y su edición) y las **respuestas del negocio a una reseña** ya no admiten groserías, política, religión, enlaces ni teléfonos: se rechazan al enviarlas con un aviso claro y no se guardan.
- Usa el mismo filtro que «Se busca» y Nexo Comunidad. No hay cola de aprobación: el texto limpio se publica al instante, como antes.

### Denunciar publicaciones y comentarios (2026-12-29)
- Cualquier persona con sesión puede **denunciar una publicación** (botón «Denunciar» en el visor) o **un comentario** ajeno (botón «Denunciar» al pasar el cursor). No se puede denunciar lo propio.
- Las denuncias llegan a `/reports-admin`. Al marcar una como **Resuelta** se elimina la publicación o el comentario (y se recalcula el contador de comentarios); **Descartada** lo deja como está.
- Migración: dos valores nuevos en `ReportEntityType` (`POST`, `POST_COMMENT`).

### Descubrir: resultados vacíos de servicios y empleos que llevan a algo (2026-12-28)
- **Servicios sin resultado:** igual que en productos, aparece **«¿No encuentras quién lo haga? Que te respondan los prestadores»** con un botón para publicar lo que buscas en «Se busca» (les llega a prestadores y comercios de tu zona). Además, la búsqueda de servicios sin resultado cuenta como demanda en Oportunidades (anónima, una vez por texto y visita).
- **Empleos sin resultado:** nueva tarjeta **«¿Todavía no hay? Que te avisemos»** con **Avísame cuando haya**. Guardas la búsqueda («cajero», «chef en Caracas») y, cuando alguien publica un empleo que incluye todas esas palabras (en título, descripción, etiquetas o lugar, sin importar tildes), te llega una notificación que abre la búsqueda. Hasta 5 alertas por persona; se ven y se quitan desde la misma tarjeta. Una persona recibe un solo aviso por empleo, nunca el empleador por su propio empleo, y un fallo al avisar no frena la publicación.
- API nueva: `GET /jobs/alerts/mine`, `POST /jobs/alerts` (idempotente) y `DELETE /jobs/alerts/:id`; solo cada persona ve y borra las suyas. Migración `20261229150000_job_alerts`.

### Descubrir: tarjetas de producto más limpias (2026-12-28)
- **Precios consistentes:** «$2,1», «$7,2» y «$9,5» ahora salen «$2,10», «$7,20» y «$9,50» (enteros siguen sin decimales: «$10»). También en el envío y en «otras tiendas desde…».
- **El envío ya no se corta:** «Envío desde $1 · 2 zonas · Envi…» pasa a «🛵 Envío desde $1 · ~30 min · Gratis desde $20», sin el número de zonas (queda en la página de la tienda) y con hasta dos líneas.
- **Etiquetas sin pisarse:** la categoría y «Nuevo/Popular» comparten fila; un nombre largo («Plomería y electricidad») se recorta en lugar de montarse sobre el otro, y ya no sale una etiqueta vacía si el producto no tiene categoría.

### «Corridas y Fletes» pasa a llamarse «Transporte y Fletes» (2026-12-29)
- El menú, el encabezado de la página y el panel principal usan ahora el nombre «Transporte y Fletes»; es solo el nombre, la ruta y el funcionamiento no cambian.

### Descubrir: compartir una búsqueda por WhatsApp (2026-12-28)
- Cuando hay algo concreto que compartir (un texto buscado o un ramo elegido), sobre los resultados aparecen **Compartir por WhatsApp** y **Copiar enlace**. El mensaje dice qué se encontró («Mira lo que encontré en WorkPlace: «queso» 👉 …») y el enlace abre Descubrir con la misma búsqueda.
- El enlace lleva el texto, la pestaña (si no es productos) y el **ramo** (`/s?q=queso&sector=GROCERY`); quien lo abre —con o sin cuenta— ve lo mismo. Un ramo que llega por enlace manda sobre el que la persona tenía guardado, sin cambiárselo.
- Sin cambios en el servidor.

### Oportunidades: la demanda de productos cierra el ciclo con Descubrir (2026-12-28)
- **Nueva sección «Lo que piden en “Se busca”»** en Oportunidades: lo que los compradores publicaron a propósito, agrupado (iguales aunque cambien mayúsculas, tildes o espacios) y con cuántas personas lo piden, con enlace a **Ver y responder**. Respeta el filtro de ciudad (compara con municipio y parroquia). Nunca muestra quién lo pidió.
- **Las búsquedas de productos sin resultado en Descubrir ahora cuentan como demanda.** Cuando la persona deja de escribir y la búsqueda sigue sin resultados (y el único filtro es el texto), la página avisa una sola vez por visita a `POST /catalog/unmet-search`. Es anónimo: guarda solo el texto y la ciudad de la cuenta; descarta textos con groserías, política, enlaces o datos de contacto, y no cuenta dos veces lo que la búsqueda global ya registró.
- Antes solo se registraba la búsqueda global cuando no había nada en ninguna pestaña; un producto que faltaba pero con servicios o empleos parecidos nunca aparecía como oportunidad. Oportunidades también deja de decir que es solo de servicios.

### Descubrir: resultados vacíos que llevan a algo (2026-12-28)
- Cuando una búsqueda de productos no da resultados, aparece una tarjeta **«¿No lo encuentras? Que te respondan los comercios»** con un botón **Publicar lo que busco**: publica la búsqueda en «Se busca» con un toque (antes era un enlace pequeño que llevaba a otra página), avisa a los comercios de tu zona y confirma «Publicamos tu búsqueda… te avisamos cuando uno responda».
- Si no hay sesión invita a iniciarla; si falta el municipio del perfil o ya tienes el máximo de búsquedas abiertas, lo dice y enlaza a Configuración. Otra búsqueda sin resultados vuelve a ofrecer publicar; con menos de 4 letras no aparece.
- Sin cambios en el servidor: usa la API existente de «Se busca», con sus mismos filtros de texto y límites.

### Descubrir: «Volver a pedir» y tiendas de siempre (2026-12-28)
- Con sesión, sobre las tiendas cercanas aparece una tira **«Volver a pedir»**: una tarjeta por tienda donde ya pediste, con lo del último pedido («Queso blanco duro y 2 más»), cuándo fue y un botón **Pedir de nuevo** que llena el carrito con el precio y la disponibilidad de hoy (avisa de lo que ya no está o cambió de precio). Los pedidos cancelados no cuentan.
- La tienda a la que ya le pediste **dos o más veces** se marca **♥ De siempre** y va primero. No hay que marcar nada: sale de tu historial.
- Solo se ofrecen tiendas activas; la tira se oculta al escribir una búsqueda o ver favoritos. API nueva `GET /catalog/reorder-suggestions` (solo el comprador ve sus pedidos; no entrega el enlace de tiendas no públicas).

### Descubrir: «Tiendas cerca de ti» (2026-12-28)
- Sobre los productos aparece una tira de tiendas con su **distancia** («a 1,6 km»), si están abiertas, cómo reparten y cuánto cuesta (reparto desde $0.50 · ~50 min), su valoración y cuántos productos tienen. Abiertas primero y, dentro de cada grupo, la más cercana. Tocar una tarjeta filtra los productos por esa tienda; «Ver tienda» abre su página.
- La distancia sale de la **ubicación que el comprador guardó** en Configuración. Sin ella (o sin sesión) no se inventa nada: la tira se muestra sin distancias y, con sesión, invita a guardarla. Se respeta el ramo elegido y la tira se oculta al escribir una búsqueda o ver favoritos.
- **Privacidad:** la API nueva `GET /catalog/nearby-commerces` nunca devuelve las coordenadas de la tienda, solo la distancia redondeada a 100 m, y no entrega el `slug` de tiendas no públicas.

### Descubrir muestra los productos antes (2026-12-28)
- **Encabezado más bajo:** el bloque rojo pasó de unos 380 px a unos 210 px. Quedan el título, las pestañas, el buscador y una línea de resumen («Buenas tardes, Usuario · 42 productos en 4 comercios») en lugar de las dos tarjetas grandes de estadísticas.
- **Una sola caja de búsqueda:** en `/s` se oculta el buscador de la cabecera, porque la página ya trae el suyo (con búsquedas recientes).
- **«Abierto ahora» junto a los ramos:** pasa a la misma fila que Todo / Comida preparada / Bodega…, separado por una línea; se gana una fila entera. En móvil queda al final de esa fila, que se desliza.

### Descubrir pasa de `/search` a `/s` (2026-12-28)
- La página de Descubrir (productos, servicios, empleos y negocios) ahora vive en **`/s`**, como en las tiendas en línea (`/s?tab=servicios&q=plomero`). Se actualizaron el menú, la barra inferior, la cabecera, los accesos del dashboard, las notificaciones, el resumen del canal y los enlaces del bot de Telegram.
- **Los enlaces viejos siguen funcionando:** `/search?…` redirige a `/s?…` conservando la búsqueda y la pestaña, también para quien llega sin sesión. La API (`/api/search/suggest`) no cambia.

### «Búsqueda» pasa a llamarse «Descubrir» (2026-12-28)
- En el menú lateral había dos lupas seguidas: el campo «Buscar en el menú…» y el ítem «Búsqueda» (`/search`). El ítem ahora se llama **Descubrir** y usa un icono de globo; el campo del menú conserva la lupa. Cambia igual en la barra inferior del móvil y en el título de la cabecera. La ruta sigue siendo `/search` (los enlaces compartidos no se rompen).
- Se renombró `waitingLabel` de `utils/driverAvailable.ts` a `deliveryWaitingLabel`: chocaba con el de `useWorkQueue` y Nuxt avisaba de importaciones duplicadas.

### Permisos de comercio y profesional: auditoría y ajustes (2026-12-28)
- **Recibos:** `POST /receipts` crea un recibo y ahora exige `orders:edit` en vez de `orders:view` (ambos perfiles ya lo tienen, no cambia nada para ellos).
- **Oportunidades y Mis servicios:** `GET /services/opportunities` exige `opportunities:view` y `GET /services/mine` y `mine/stats` exigen `services:view`; antes desmarcar esas casillas en la matriz solo ocultaba el menú y la API seguía respondiendo.
- **Contrato:** un test comprueba que cada permiso de la matriz se use en el código; los tres que hoy no se comprueban en ninguna parte (`catalog:view`, `notifications:view`, `search:view`) quedan listados a propósito y el test falla si aparece uno nuevo sin usar.

### Nexo Comunidad también revisa groserías (2026-12-29)
- Las publicaciones y comentarios con groserías o insultos ahora quedan **en revisión** (igual que ya pasaba con política, religión o enlaces): no se muestran a los vecinos hasta que un capitán de zona o un administrador los apruebe, y el capitán ve el motivo «posible lenguaje inapropiado». Un comentario con groserías queda oculto y no avisa a nadie.
- Reconoce tildes, mayúsculas y letras repetidas («puuuta») y solo palabras completas, así que «cono de helado» o «perra cachorro» no se marcan. La lista es la misma que usa «Se busca».
- Sin migración.

### Los prestadores de servicios sin tienda ya pueden responder en «Se busca» (2026-12-29)
- **Antes** el aviso de «Se busca» llegaba a prestadores de servicios, pero solo quien tenía comercio podía responder.
- **Ahora** cualquier persona con al menos un servicio activo ve «Lo que buscan en tu zona» en la página **Se busca** (las búsquedas abiertas de su municipio, la de su parroquia primero) y puede responder con «Lo tengo» y un mensaje opcional.
- Quien buscó recibe «✅ Luis ofrece lo que buscas» con un enlace al servicio que mejor coincide con lo pedido (si ninguno coincide, el primero del prestador), y en «Mis búsquedas» ve su respuesta con «Ver servicio». Una respuesta por búsqueda; no se puede responder la propia ni una cerrada.
- El mensaje pasa por el mismo filtro de contenido (sin groserías, política, religión, enlaces ni contactos).
- Quien no tiene comercio ni servicio activo no ve el bloque. Los comercios siguen respondiendo desde «Mi tienda» y también desde esta página.
- Migración: `wanted_responses` admite una respuesta de un prestador (`providerId` y `serviceId`); `commerceId` pasa a ser opcional con la garantía de que siempre hay uno de los dos. Las respuestas existentes no cambian.

### El cliente deja de traer permisos de vendedor y de empleador (2026-12-28)
- **Permisos por defecto del cliente (rol NORMAL):** ya no incluyen publicar/editar/borrar vacantes (`jobs:create/edit/delete`), ver Oportunidades (`opportunities:view`) ni gestionar pedidos de un comercio (`orders:view`). Esos permisos llegan con el perfil de negocio o profesional, así que al activarlo no se pierde nada. `jobs:view` se queda para poder postularse. Migración `20261229130000_cliente_sin_permisos_de_negocio`: solo apaga esas cinco claves para el rol cliente y respeta cualquier otro ajuste de la matriz.
- **Oportunidades en la API:** `GET /services/opportunities` ya no es público: pide sesión y un perfil de negocio o profesional (la administración la sigue viendo).
- **Planes:** un cliente sin perfil ya no se suscribe por `POST /plans/self-subscribe`; para elegir un plan activa primero su perfil (el flujo de «Planes y precios» ya lo hacía así).

### «Se busca» avisa a prestadores de servicios y filtra el contenido (2026-12-29)
- **Prestadores:** además de los comercios con un producto parecido, ahora se avisa a quienes tienen un servicio activo del mismo municipio cuyo nombre, descripción o etiquetas coinciden (por ejemplo, «Alguien que arregle neveras»). Quien coincide por las dos vías recibe un solo aviso; el total sigue limitado a 30. Si el prestador tiene tienda, el aviso lo lleva a «Mi tienda» para responder; si no, a sus solicitudes de servicio.
- **Filtro de contenido:** una búsqueda (y el mensaje con que un comercio responde) ya no se publica si contiene groserías o insultos, temas políticos o religiosos, enlaces, teléfonos o correos; en vez de publicarse se le explica a la persona qué cambiar. Reconoce tildes, mayúsculas y letras repetidas («puuuta»), y solo palabras completas, para no marcar palabras inocentes («cono de helado», «perra cachorro»).
- La lista de política y religión que ya usaba Nexo Comunidad pasó a un lugar común (`content-screen.util`) para usar la misma en ambos sitios; Nexo se comporta igual que antes.
- Sin migración.

### Solicitar un servicio desde Telegram (2026-12-29)
- **En el bot de búsqueda,** cada servicio que aparece en los resultados trae un botón «🛠️ nombre del servicio». Al tocarlo, el bot pregunta paso a paso: **día** (botones Hoy / Mañana / Pasado mañana, o escribes «25/12»), **dirección** (solo si el servicio es presencial) y **detalles** (opcional), muestra un resumen y envía la solicitud con «✅ Enviar solicitud».
- **Mismas reglas que en la web:** cuenta vinculada con correo verificado y teléfono, la política de verificación de «solicitar servicio», no puedes pedirte tu propio servicio, una solicitud abierta por servicio y tope de solicitudes seguidas. Si algo lo impide, el bot lo explica en lugar de fallar.
- **Seguridad:** no deja pasar teléfonos, correos ni enlaces en los detalles (la conversación se hace dentro de WorkPlace); la fecha se cuenta con el calendario de Caracas, hasta 90 días adelante; confirmar dos veces no envía dos solicitudes; un botón viejo no puede saltarse pasos.
- El prestador recibe el aviso de siempre y te avisamos por Telegram cuando responda. Sin migración.

### Auditoría de accesos de un usuario normal (2026-12-28)
- **Oportunidades** (demanda de servicios por zona) y **Presupuestos** ya no aparecen en el menú de un cliente sin perfil: son herramientas de quien vende o presta un servicio. Se muestran si la cuenta tiene un comercio, un perfil de negocio o uno profesional.
- **`/jobs` («Mis Empleos», publicar vacantes) se abría escribiendo la dirección** aunque el menú la escondía, porque el filtro de módulos del frontend deja pasar a los clientes. Ahora la ruta también exige un perfil y un cliente vuelve al inicio. Lo mismo para `/opportunities` y `/presupuestos`.
- **Crear un presupuesto** por la API también exige ese perfil (antes cualquier cuenta podía): responde 403 con un mensaje claro.
- Sin cambios para comercios y profesionales; probado con la bodega y el independiente demo.

### El repartidor toma las entregas pendientes de su comercio (2026-12-28)
- **Antes:** una entrega nueva sin repartidor esperaba a que el comercio se la asignara a mano, uno por uno.
- **Ahora, en «Mis Entregas»:** bloque «Entregas por tomar» con las entregas pendientes de su comercio (dirección, zona, envío, cuánto llevan esperando) y un botón **Tomar**. La primera persona que la toma se la queda; si otra se adelantó, se lo dice.
- **Aviso al crear la entrega:** los repartidores del comercio que estén libres, activos y con identidad verificada reciben «Entrega disponible» (campana y Telegram) con el envío.
- **Reglas para que nadie acapare:** una a la vez (con una en curso o fuera de servicio no puede tomar otra) y la misma verificación de identidad (KYC) que al asignarle desde el comercio. Solo ve entregas de su propio comercio.
- **Privacidad:** antes de tomarla no ve el nombre ni el teléfono del cliente, solo la dirección y el envío.
- Al tomarla, el comercio y el cliente reciben el aviso de «asignada» (el repartidor no se avisa a sí mismo) y el seguimiento arranca como si el comercio la hubiera asignado.
- Sin migración.

### Se quitan los avisos de «Duplicated imports» al arrancar el frontend (2026-12-28)
- Nuxt avisaba de 8 nombres repetidos entre `utils/` y `composables/` (`formatMoney`, `daysLeft`, `expiryLabel`, `linesTotal`, `restockMessage`, `OrderStatus`, `OrderItem`, `TokenPair`) y elegía uno al azar para la importación automática. Se renombró la copia menos usada de cada uno (`formatSaleMoney`, `linkDaysLeft`, `linkExpiryLabel`, `quoteLinesTotal`, `restockCalcMessage`, `LotOrderStatus`, `LotOrderItem`) y se quitó la reexportación de `TokenPair`. Sin cambios de comportamiento: todas las pantallas ya importaban cada función de forma explícita.

### Foto de prueba de entrega (2026-12-29)
- **El repartidor puede adjuntar una foto al entregar** (botón «📷 Foto de la entrega», abre la cámara del celular). Es opcional y la protege a él si el cliente dice que no llegó, y al cliente y al comercio si hay un reclamo.
- **Quién la ve:** el cliente (en el seguimiento de su entrega), el comercio (en la lista de entregas) y el propio repartidor. Nadie más: la foto es privada, no tiene enlace público y se sirve solo con sesión iniciada.
- Solo JPG, PNG o WebP de hasta 5 MB; se verifica el contenido real del archivo, no solo su extensión. Se puede reemplazar mientras la entrega siga en curso o recién entregada; en una cancelada o fallida no.
- Migración: una columna nueva en `deliveries` (`proofPhoto`).

### Datos demo para Nexo Comunidad (2026-12-28)
- El seed demo ahora carga Nexo de Casacoima: 9 publicaciones de todos los tipos (una resuelta y una en revisión para probar la moderación), comentarios con un «me ayudó», vecinos que se siguen, un capitán de zona y un aviso de existencias de la bodega. Así «Hoy en Casacoima» y la cola del capitán no salen vacíos.
- Es idempotente y no pisa nada: si ya está la publicación demo de referencia no repite, y Nexo solo se enciende si nadie había definido el ajuste.

### Avisos de entregas demoradas o sin repartidor (2026-12-28)
- **Sin repartidor:** si una entrega lleva 15 min pendiente sin que nadie la tome, el comercio recibe «Entrega sin repartidor» para que la asigne o llame a alguien.
- **Demorada:** si una entrega ya en curso pasa su tiempo previsto (45 min si no se indicó) más 15 min de margen, el comercio recibe «Entrega demorada» y el cliente con cuenta un aviso (campana y Telegram) con el enlace al seguimiento, para que no tenga que adivinar si su pedido se perdió.
- **Un solo aviso de cada tipo por entrega** (compuerta atómica en la base de datos, sin duplicados aunque haya dos instancias). No avisa de entregas entregadas, canceladas o falladas, ni de las abiertas hace más de 12 h (datos olvidados).
- Revisión cada 5 minutos. Migración: dos columnas nuevas en `deliveries` (`unassignedAlertSentAt`, `lateAlertSentAt`), sin riesgo para los datos existentes.

### El pedido pasa a «entregado» solo cuando el repartidor completa la entrega (2026-12-28)
- **Antes:** cuando el repartidor entregaba un pedido de catálogo, el pedido seguía «en curso» hasta que el comercio se acordara de marcarlo entregado; mientras tanto el comprador no recibía aviso y el plazo para confirmar no empezaba.
- **Ahora:** cada 10 minutos se revisan los pedidos en curso cuya entrega ya fue completada: se marcan entregados (con la hora real de la entrega) y el comprador recibe «Tu pedido fue entregado» con el plazo de 72 h para confirmar o reportar un problema.
- **No cierra el pedido ni libera la garantía:** eso sigue siendo del comprador (o del cierre automático a las 72 h), y un reporte o una disputa abierta lo frenan igual que antes. Un pedido en disputa no se marca.
- Si el comercio lo marca a mano al mismo tiempo, no se avisa dos veces.
- Sin migración.

### Pedir de nuevo en los pedidos de comida (2026-12-27)
- **Botón «🔁 Pedir de nuevo»** en *Mis Pedidos → Comida* para los pedidos entregados o cancelados: llena el carrito con lo que se pidió, con el **precio y la disponibilidad de hoy** (nunca el precio viejo), y avisa de lo que ya no está o cambió de precio. Es lo mismo que ya existía para los pedidos de catálogo.
- Los pedidos en curso no tienen el botón (repetirlos duplicaría el pedido).
- **Privacidad:** el pedido de comida se enlaza a la persona por su correo, así que solo se puede repetir con el correo verificado; con otro correo responde «Pedido no encontrado», igual que si no existiera.
- Una línea que el comercio cobró suelta (sin producto del menú) no se puede repetir y se avisa por su nombre.
- Sin migración.

### Directorio útil de la zona (2026-12-27)
- **Nueva página pública «Directorio útil»** (`/directorio`, sin cuenta; también en Comunidad): farmacias, salud, emergencias, oficinas, servicios, transporte y bancos con teléfono, WhatsApp, dirección, zona y horario. Busca por nombre, zona o dirección, filtra por categoría y por **«De turno ahora»**.
- **Farmacias de turno:** el equipo marca «de turno hasta» una fecha y hora (hora de Caracas); mientras no pase, el lugar sale primero con la etiqueta «De turno hasta el 28/12 8:00», y al vencer deja de aparecer como de turno solo, sin que nadie tenga que apagarlo.
- **Botones para llamar** (`tel:`) y para abrir WhatsApp (solo con móviles venezolanos reconocibles).
- **Administración:** pantalla «Directorio útil» (permiso nuevo `directory:manage`, para admin y superadmin) para agregar, editar, ocultar y borrar lugares. Los teléfonos se validan (solo dígitos, +, espacios, guiones y paréntesis).
- El directorio **empieza vacío**: no se cargaron teléfonos ni farmacias, porque los datos reales los pone el equipo.
- Migración `20261227220000_useful_places` (tabla `useful_places` y enum de categorías).

### El ramo se pide al crear la tienda (2026-12-28)
- **Onboarding** (paso «Cuéntanos sobre tu negocio» y la versión rápida): un selector de ramo, obligatorio para negocios, para que la tienda aparezca desde el primer día en el grupo correcto de /search. Las cuentas profesionales no lo piden.
- **Activar un perfil de negocio** y **alta de un comercio por un promotor**: también piden el ramo. Con la activación, el ramo se guarda con la solicitud (`pendingCommerceSector`) y se aplica cuando el comercio se crea al aprobarla.
- Las apps o clientes anteriores que no lo envían siguen funcionando: el comercio queda en «Otros» hasta que el dueño lo elija en Configuración.
- Migración `20261229100000_profile_pending_sector`: una columna opcional, sin tocar datos.

### Mi Libreta: lo que debes en los comercios que te fiaron (2026-12-27)
- **Nueva pantalla «Mi Libreta»** (Mi Actividad): cada comercio que te fió, con el saldo de cada cuenta, su fecha de pago («Vence mañana», «Vencida hace 3 días») y el total que debes. Es solo lectura: los pagos se acuerdan con el comercio.
- **Te reconocen solo por datos verificados:** el teléfono (por código) o el correo confirmado se comparan con los del cliente en la libreta del comercio (el teléfono se compara por los 10 dígitos aunque el comercio lo escribiera como «0412-123 4567»). Sin verificar, la pantalla pide verificar en vez de mostrar deudas, para que nadie vea las de otra persona escribiendo su número.
- **Recordatorio amable** a las 11:00 (Caracas) cuando una cuenta vence en los próximos 2 días: un solo aviso por persona y ventana, con los comercios y el total. Llega por la campana y por Telegram (con enlace) y se puede silenciar en las preferencias de notificaciones.
- Sin migración: usa las cuentas por cobrar y los clientes que ya existen.

### Resumen semanal personalizado (2026-12-27)
- **Un solo aviso por semana** (sábados 10:00, hora de Caracas) con las ofertas vigentes en lo que a la persona le importa: sus **productos favoritos** y los productos de las **tiendas que sigue**. Hasta 5 líneas (favoritos primero, luego mayor descuento) y «…y N más».
- Solo cuenta ofertas reales (descuento de 10 % o más, sin vencer, producto disponible, tienda pública con dueño activo); precio en $ o Bs según la tienda.
- **Sin ofertas que le importen no se manda nada**, y nadie recibe más de un resumen en 6 días. Llega por la campana y por Telegram, y se silencia desde las preferencias de notificaciones.
- Sin migración.

### Tarjeta de sellos por comercio (2026-12-27)
- **El comercio la activa en Ajustes → «Envío y retiro»:** elige cuántos sellos (3–30) y cuál es el premio (hasta 80 caracteres, sin datos de contacto). No se puede activar sin premio.
- **Cada pedido de catálogo completado suma un sello** a quien lo compró, y le llega un aviso con el avance («Llevas 4 de 10») o, al completarla, «¡Completaste tu tarjeta!» con el premio.
- **Canje en el siguiente pedido:** en el pedido aparece el avance y, con la tarjeta completa, la casilla «Usar mi premio». El premio queda anotado en las notas del pedido (el comercio lo entrega con ese pedido) y la tarjeta vuelve a empezar; el pedido del canje no suma sello. Si ese pedido se cancela, el premio vuelve a estar disponible.
- **Sin trampas:** el canje se valida dentro de la misma transacción que crea el pedido (si falla, no se crea y la garantía se devuelve) y un índice único (persona, tienda, ciclo) impide canjear el mismo premio con dos pedidos simultáneos.
- **«Mis Pedidos → Catálogo»** muestra *Mis tarjetas de sellos* con una barra de avance por tienda (solo tiendas públicas donde ya compró y que tienen programa).
- Migración `20261227200000_loyalty_stamps` (3 columnas en `commerce_settings` y la tabla `loyalty_redemptions`).

### Búsqueda por ramos de negocio, como las verticales de iFood (2026-12-28)
- **Ramo del negocio:** cada tienda pertenece a un ramo: Comida preparada, Bodega y abasto, Ferretería y construcción, Farmacia y salud, Agro y pesca, Hogar y ropa u Otros. El dueño lo elige en Configuración (campo «Ramo de tu negocio»).
- **/search se organiza por ramos** en lugar de «Comida preparada / Mercado y despensa». Antes todo lo que no tenía tiempo de preparación caía en «Mercado y despensa» y mezclaba pinturas y herramientas con charcutería. Ahora el selector muestra solo los ramos con productos y, dentro de cada ramo, solo sus categorías y sus tiendas. En «Todo» no se muestran categorías mezcladas.
- **Comercios existentes clasificados al migrar** por su tipo o nombre, por las categorías de sus productos y por si venden platos preparados; los que tienen productos y no encajan quedan en «Bodega y abasto» (lo que ya veían) y los que no tienen productos en «Otros». El dueño puede corregirlo.
- API: `GET /catalog/sector-counts` y el parámetro `sector` en productos, categorías y comercios (el filtro anterior por `kind` sigue funcionando).
- Migración `20261228200000_commerce_sector`: un valor por comercio con índice, sin borrar datos. El seed asigna ramo a los comercios demo.

### Recordatorio de recompra: «¿Repetimos tu pedido?» (2026-12-27)
- **Si alguien suele pedir en una tienda con cierto ritmo** (al menos dos pedidos terminados; el ritmo es la mediana de los días entre ellos, acotada a 3–45 días) y ya le toca, recibe un aviso por bandeja/push y Telegram: «Hace 14 días pediste ahí. Con un toque armas el mismo pedido con los precios de hoy».
- **Un toque:** el enlace abre *Mis Pedidos → Catálogo* y arma el carrito con «Pedir de nuevo» (precios y disponibilidad de hoy). La dirección se limpia para que recargar no lo repita; el id del enlace se valida.
- **Sin spam:** una vez por pedido (reserva atómica en `reorderReminderSentAt`), solo si no volvió a pedir, hasta una semana después de cumplirse el ritmo, un aviso por persona por corrida y mínimo 3 días entre avisos. No se recomiendan tiendas ocultas o suspendidas ni se avisa a cuentas suspendidas o al dueño de la tienda. Se envía a las 10:00 de Caracas y respeta las preferencias de avisos de cada persona (canales y tipos silenciados).
- Migración `20261227180000_reorder_reminder` (una columna nullable en `catalog_orders`).

### Pedir de nuevo desde «Mis Pedidos» (2026-12-27)
- **Botón «🔁 Pedir de nuevo»** en los pedidos de catálogo ya terminados (completados o cancelados), en la lista y en el detalle: arma el carrito con lo mismo y lo abre, listo para confirmar.
- **Siempre con datos de hoy:** el precio es el actual, no el del pedido viejo, y solo entra lo que se sigue vendiendo. Si algo ya no está o cambió de precio, un aviso lo dice con nombre y precio anterior → nuevo; si nada sigue disponible, lo explica en vez de dejar el carrito vacío.
- **Seguro:** `GET /catalog/orders/:id/reorder` solo responde al comprador del pedido y no modifica el pedido original; el stock se valida como siempre al confirmar.
- Los pedidos en curso no muestran el botón (repetirlos duplicaría el pedido). No hay migración.

### Nexo Comunidad: avisos de respuestas que hacen volver (2026-12-28)
- **El aviso trae lo que dijeron:** «Rosa en «Necesito un plomero»: «Conozco a uno muy bueno…»», para decidir sin abrir la app.
- **La conversación sigue:** además de quien publicó, avisamos a quienes ya habían comentado cuando alguien más responde («También respondieron donde comentaste»), hasta 10 personas, sin avisar a quien escribe. Un comentario en revisión no avisa a nadie.
- **Sin spam por Telegram:** la campana guarda todos los avisos, pero la copia por Telegram sale una sola vez por publicación cada 10 minutos.
- **Invitación a vincular Telegram** en la publicación de quien espera respuesta o ya respondió, solo si el servidor tiene bot y la cuenta no lo vinculó; se puede descartar y no vuelve a salir. WhatsApp sigue siendo manual (enlaces); no hay envío automático por ese canal.

### Sidebar más ordenado y consistente (2026-12-27)
- **Menús mejor agrupados:** «Operaciones» tenía 12 ítems mezclados; ahora son tres secciones: *Operaciones* (pedidos, delivery, agendamientos, clientes), *Caja y Finanzas* (caja, ventas del día, pagos recibidos, gastos, cuentas por cobrar/pagar) y *Compras y Proveedores* (proveedores, compras, compra agrupada, calculadoras). **Nexo** pasó de «Mi Actividad» a **Comunidad**, con «Se busca» e «Invitar». «Mis Pedidos» va primero en la actividad del comprador.
- **Administración:** Ajustes de la plataforma pasaron a *Sistema* y la Moderación de Nexo a *Personas* (antes estaban en *Dinero*).
- **Ítems que faltaban:** **Mis entregas** (vista del repartidor vinculado a un comercio; antes solo se llegaba por enlace) y **Créditos de uso** (Negocio, para quien presta servicios, solo con el interruptor encendido). Nueva capacidad `IS_DRIVER` en `/auth/me`; al aceptar una invitación de repartidor se refresca la sesión para no rebotar a la persona.
- **Íconos propios:** Nexo, Lotes, Presupuestos, Promotor, Créditos, Mermas y Categorías propuestas dejan de compartir glifo con otro concepto; Delivery pasa a un camión; Configuración usa el engranaje de ajustes. Órdenes únicos dentro de cada sección.
- **Pruebas de consistencia:** ningún ítem repite orden ni ícono dentro de su sección, las secciones tienen orden único y todo ícono del árbol existe en el frontend.
- Auditoría de seed: todos los permisos que usa el sidebar existen en `permission-defaults.js` y están concedidos a algún rol o perfil; no hizo falta sembrar permisos nuevos.

### Nexo Comunidad, etapa 3: capitanes de zona, métricas del piloto y enlace a VTP (2026-12-28)
- **Capitanes de zona:** la administración designa vecinos de confianza (con teléfono verificado) por municipio o por parroquia. Ven en `/nexo/capitan` solo lo que está en revisión de su zona, con el primer nombre de los autores, y pueden aprobar o retirar. No pueden moderar su propio contenido, fuera de su zona la respuesta es «no encontrado», y todo queda en la auditoría marcado como acción de capitán. Reciben un aviso (app y Telegram) cuando algo entra a revisión en su zona. La administración sigue viendo y decidiendo todo.
- **Cómo va el piloto** en Moderación de Nexo: % de pedidos con respuesta (sin contar al autor), mediana de la primera respuesta, % de vecinos que vuelven a publicar, reportes cada 100 publicaciones, «me ayudó» y pendientes de revisión, en ventanas de 7, 28 o 90 días.
- **Enlace a VTP:** ajuste opcional `community.vtpUrl` (solo https). Si está, Nexo muestra «¿Necesitas transporte? Ver VTP». Es solo un enlace: no se comparten datos ni cuentas.
- Migración `20261228100000_community_captains`: una tabla nueva, sin tocar datos existentes.

### Aviso de bajada de precio de favoritos (2026-12-27)
- **Quien guardó un producto como favorito recibe un aviso** (bandeja, push y Telegram, con el enlace al producto) cuando el precio de venta baja de verdad: al menos 10%, haya o no «oferta» marcada. Retoques menores o subidas no avisan.
- **Sin spam:** máximo un aviso por persona y producto al día (reserva atómica por favorito, columna `priceAlertAt`), hasta 500 personas por cambio; no se avisa a la persona dueña de la tienda, a cuentas suspendidas, ni de tiendas ocultas o productos no disponibles. Si el aviso falla, la edición del producto igual se guarda.
- Convive con el aviso a seguidores de la tienda: son listas distintas y cada una tiene su propio límite.
- Migración `20261227160000_favorite_price_alert`.

### Nexo Comunidad, etapa 2: fotos, vecino útil, seguidos y resumen semanal (2026-12-27)
- **Fotos:** hasta 3 por publicación. La app las reduce antes de subirlas (máx. 1280 px, JPEG) para gastar pocos datos, y el servidor solo acepta jpeg, png o webp, verifica el contenido real del archivo y descarta cualquier URL que no sea una foto subida por Nexo. Se borran del disco cuando se retira o borra la publicación.
- **Vecino útil:** quien publicó marca la respuesta que le sirvió con «Me ayudó» (y puede quitarla). El vecino recibe un aviso de agradecimiento y gana la insignia «Ha ayudado» (1+) o «Vecino útil» (3+). No se puede marcar la propia respuesta.
- **Perfil del vecino** `/nexo/vecino/:id` (solo primer nombre, zona, desde cuándo, ayudas, seguidores y publicaciones activas) y **seguir** vecinos (tope de 100). Los seguidores reciben un aviso en la app cuando publica (no si queda en revisión). Pestaña «Vecinos que sigo» en el feed. Tabla de seguimiento propia: el seguimiento social de WorkPlace muestra nombres completos y Nexo no.
- **Resumen semanal** en el canal de Telegram de la zona (domingos 8:00 de Caracas, el mismo `TELEGRAM_CHANNEL_ID` del resumen diario): cifras de la semana, lo más movido y los vecinos que ayudaron. Solo si Nexo está activo; con candado para no repetirlo.
- Migración `20261227200000_community_stage2`: una columna en publicaciones, una en comentarios y una tabla nueva.
- Pendiente (etapa 3): capitanes de zona como moderadores, enlaces con VTP, y medir con el piloto antes de seguir.

### Cuenta normal: rubro coherente y comentarios de cuentas suspendidas (2026-12-27)
- **Rubro y subrubro propios validados** (`PATCH /users/:id`): un rubro inexistente daba un error 500 de clave foránea y se podía guardar un subrubro de otro rubro (que decide qué módulos se habilitan). Ahora el rubro debe existir, el subrubro pertenecer a él, y al cambiar de rubro sin indicar subrubro el anterior se quita.
- **Publicaciones de cuentas suspendidas:** sus comentarios seguían abiertos con solo conocer el id de la publicación, y los comentarios de cuentas suspendidas se mostraban. Ahora ambos se ocultan, igual que su perfil y sus listas de seguidores.

### Favoritos del cliente en la cuenta (2026-12-27)
- **Antes:** los favoritos vivían solo en el navegador (`localStorage`): se perdían al cambiar de teléfono o borrar datos, y el filtro «Favoritos» solo veía los de la página ya cargada (los demás aparecían como «Aún no tienes favoritos»).
- **Ahora, con sesión iniciada,** se guardan en la cuenta (`ProductFavorite`, hasta 200): `GET/PUT/DELETE /catalog/favorites` y `POST /catalog/favorites/sync`. Al entrar se juntan con los del navegador sin duplicar; guardar es optimista y se deshace si el servidor no lo acepta.
- **El filtro «Favoritos» trae la lista completa** de la cuenta con el precio y la oferta de hoy. Solo se guardan y se muestran productos públicos: una tienda suspendida u oculta no se filtra por haberlo guardado antes. Sin sesión, todo sigue como antes (solo en el navegador).
- Migración `20261227140000_product_favorites`.

### Servicios: cierre bilateral sin carreras ni cobros duplicados (2026-12-27)
- **Declaraciones con compare-and-set:** cada parte registra su confirmación una sola vez; la fila solo cambia si esa parte aún no declaró, el estado no cambió y no hay disputa. Si la otra parte declaró a la vez, se relee y se reintenta: cliente y prestador simultáneos convergen en un único cierre, sin pisarse ni duplicar el historial.
- **Estado + historial en una transacción**, tanto al declarar como al cerrar.
- **Cierre recuperable:** la comisión se registra con una referencia única, la garantía ya liberada no se vuelve a liberar, y si falla el cierre final la solicitud vuelve al estado anterior (nunca queda como cerrada con fondos sin resolver). Si ni siquiera se pudo devolver, el cron (`recoverStuckClosures`) termina de liberar la garantía de las `CLOSED` con garantía retenida (pasados 10 minutos).
- **Disputa bloquea el cierre** por cualquier vía (manual o automática). Manual y cron a la vez: solo uno toma el cierre.
- Sin cambios en KYC, guards de contratación ni reglas de escrow/disputas.

### Nexo Comunidad: red de utilidad por zona, etapa 1 (2026-12-27)
- Nuevo dominio `community` y pantallas `/nexo` (feed por zona, «Hoy en tu zona») y `/nexo/:id` (detalle con respuestas). Lo ven los visitantes sin cuenta con un enlace de WhatsApp; publicar, responder y reportar piden sesión.
- No hay muro libre: cada publicación tiene un tipo (Necesito, Ofrezco o regalo, Vendo, Aviso, Perdido o encontrado, Recomiendo) y vence sola según el tipo. Publicar exige teléfono verificado y tiene tope de 5 por día; los comentarios son de 200 caracteres.
- Política, religión y enlaces: el texto dudoso queda en **revisión** (no se muestra) hasta que un administrador lo apruebe; con 3 reportes de vecinos distintos pasa igual. Cola en `/community-moderation`, con motivo, aviso al autor y auditoría.
- «Hoy en tu zona» junta lo nuevo de la zona: publicaciones, avisos de disponibilidad de los comercios y lotes abiertos. El WhatsApp del autor solo lo ve alguien con sesión y solo si el autor lo permitió; no hay pagos dentro de Nexo.
- Apagado por defecto: el ajuste `community.enabled` lo enciende un superadministrador en Ajustes de la plataforma. Los avisos de respuesta y de retiro también llegan por Telegram.
- Pendiente (etapa 2): fotos, perfiles y seguidos, reconocimiento al vecino útil, resumen semanal, capitanes de zona como moderadores y enlaces con VTP.

### Documentación: índice, estado real del piloto y limpieza (2026-12-26)
- Nuevo `docs/README.md` con el índice de todo; el `README.md` raíz describe ahora el piloto de Casacoima y qué funciones existen (lotes, red de comida, reparto, promotores, Telegram/WhatsApp).
- El plan del piloto (`docs/plans/red-economica-casacoima.md`) marca qué fases están hechas, qué se construyó además y qué falta antes de abrirlo.
- Eliminados por obsoletos o duplicados: `CAPACITOR_MOBILE_APP.md` (lo cubre `frontend/docs/CAPACITOR_APK_BUILD.md`), `docs/DEPLOYMENT_GUIDE.md` (lo cubre `docs/DEPLOY.md`, que ahora incluye la tabla de recursos), `docs/CODECOV_SETUP.md` (el error que describía ya no frena el CI; queda una nota en `.github/workflows/README.md`), `AUDITORIA_V1_FUNCIONAL.md` y `WORKPLACE_STATUS_FEEDBACK.md` (fotografías de agosto/noviembre superadas). Se corrigieron los enlaces que apuntaban a ellos.

### Al cancelar un pedido, se cancela su entrega (2026-12-26)
- **Antes:** cancelar un pedido de catálogo dejaba abierta la entrega creada desde él, y el repartidor seguía yendo a llevar algo que ya no existía.
- **Ahora**, cancele el comercio, el comprador o la expiración automática, la entrega ligada se cancela (queda el motivo «El pedido se canceló»), el repartidor queda libre para otra entrega y **recibe el aviso** (con Telegram si lo tiene vinculado) de que ya no tiene que llevarlo.
- No toca entregas ya entregadas, canceladas o fallidas, ni pedidos sin entrega. Si falla, **la cancelación del pedido no se deshace** (reembolso y stock siguen igual).
- Catálogo y entregas se hablan por `DELIVERY_FACADE`, sin imports cruzados nuevos.
- Pendiente: lo inverso (cerrar el pedido cuando la entrega se completa).

### Avisar al repartidor de una asignación por WhatsApp (2026-12-26)
- En la lista de entregas, bajo el nombre del repartidor asignado, **«Avisarle por WhatsApp»** abre su chat con el mensaje listo: pedido, dirección de entrega y nota, y que la abra en «Mis entregas». Útil para el repartidor que no tiene la app abierta ni Telegram vinculado.
- **No lleva el teléfono del cliente** (el repartidor lo ve en la app) y solo aparece con entrega activa y teléfono válido del repartidor.
- Sale del WhatsApp del comercio (`wa.me`): sin API ni costo.

### Avisos de entregas también por Telegram (2026-12-26)
- **Cliente con cuenta:** cada paso de su entrega (repartidor asignado, en camino, entregada, cancelada, fallida) le llega también por Telegram si lo vinculó, con el enlace de seguimiento. «Va a recoger» se queda solo en la app, para no hacer ruido.
- **Repartidor:** la asignación, la reasignación y el cierre de rendición también por Telegram, con enlace a «Mis entregas». Antes solo llegaban a la app y el push, y con mala señal podían perderse.
- Respeta las preferencias de cada quien: si apagó Telegram, no se manda. Los avisos que no son de entregas siguen igual (sin enlace extra).
- Los clientes que solo existen como ficha del comercio ya recibían su aviso por Telegram con el código de entrega; eso no cambia.

### Botones en el bot de Telegram (2026-12-26)
- **Buscar y pedir con toques:** cada producto de la búsqueda trae su botón «🛒 Pedir N»; luego cantidad (1, 2, 3, 5), forma de entrega (retiro o cada zona con su costo) y **✅ Confirmar pedido / ❌ Cancelar**. Escribir el número, la cantidad o «SI» sigue funcionando igual.
- **Los botones no se pueden usar mal:** cada uno solo vale en el paso para el que se mostró (uno viejo no salta pasos ni confirma un pedido que ya no está en curso), el botón de producto lleva el id del producto (no depende de la última búsqueda), y al tocar uno se quitan los botones del mensaje, así que un segundo toque no duplica nada. Los datos de los botones se validan (`[\w:.-]`, ≤ 64) antes de llegar a un manejador.
- El webhook atiende `callback_query` con el mismo secreto y límite de frecuencia; Telegram ofrece `registerCallbackHandler` en `TELEGRAM_BOT_FACADE` para que cualquier dominio pueda mostrar botones sin imports cruzados.
- Pendiente: botones para elegir entre más resultados, y pedir servicios.

### Canal de ofertas de la zona en Telegram (2026-12-26)
- **Resumen diario** (8:00 hora de Caracas) en un canal de Telegram: hasta 8 ofertas reales (mayor descuento primero, con comercio, precio, «antes», % y fecha fin) y hasta 5 lotes abiertos con fecha de reserva y entrega, con enlaces a la búsqueda y a los lotes.
- **Apagado por defecto:** solo funciona si se define `TELEGRAM_CHANNEL_ID` (`@canal` o id numérico) y el bot es administrador del canal. Sin canal no consulta ni publica nada.
- **Solo datos públicos y vigentes:** comercios públicos y activos, productos disponibles a la venta, ofertas no vencidas (`price < compareAtPrice`), lotes abiertos con fecha de corte futura. Si no hay nada que mostrar, no publica.
- **Sin duplicados:** candado en Redis por día de Caracas (`SET NX`), así que varias instancias o la pasada de respaldo (14:00 UTC) no repiten; si Telegram rechaza el mensaje, se libera el candado para reintentar.
- Nuevo `TELEGRAM_SENDER_FACADE` (`postMessage`) para que otros dominios publiquen en un chat sin imports cruzados.

### Pedir desde Telegram (2026-12-26)
- **La búsqueda del bot numera los productos** y dice «responde con su número para pedir». Con el número el bot guía el pedido: cantidad → cómo lo recibes (retiro o cada zona de envío, con su costo) → dirección si es a domicilio → resumen con el total → **SI** para confirmar o **NO / cancelar** para salir.
- **Crea el pedido con el mismo `createOrder` de la web**: aplican las mismas reglas (stock, zonas y envío gratis, límites de pedidos abiertos, bloqueo de compradores, Pago Protegido) y los errores se muestran tal cual al usuario.
- **Requiere cuenta vinculada**, correo verificado, teléfono y la **misma política de verificación** que la web (`catalog.order`), expuesta como `KYC_POLICY_FACADE` para no importar entre dominios. Sin eso, el bot explica qué falta y no crea nada.
- El borrador del pedido vive 15 minutos en Redis, un segundo «SI» no duplica el pedido y un error inesperado no filtra detalles internos.
- Solo productos de catálogo; el pago se acuerda con el comercio como en la web. Pendiente: botones en vez de números, y pedir servicios.

### WhatsApp en las entregas (2026-12-26)
- **Comercio → cliente:** el botón de la lista de entregas ahora dice «Avisar por WhatsApp» y abre el chat con el texto listo según el estado (preparando, con repartidor, en camino con el nombre del repartidor) y el código de entrega, que el cliente le da al repartidor.
- **Repartidor → cliente:** en cada entrega activa, «Avisar: voy en camino» y «Avisar: ya llegué» abren WhatsApp con el mensaje armado (solo si el teléfono del cliente sirve).
- **Repartidor → comercio:** en «Mis entregas», «Enviar este resumen al comercio por WhatsApp» arma el resumen de la rendición (entregas, efectivo, ganancia y neto) y deja elegir el contacto.
- Todo sale del propio WhatsApp de quien toca el botón (enlaces `wa.me`): sin API de pago, sin plantillas y sin que la app escriba por nadie. No guarda conversaciones.
- Pendiente: avisar al repartidor de una asignación por WhatsApp, y el bot oficial de WhatsApp Business si el volumen lo justifica.

### Buscar por Telegram (2026-12-26)
- **Escríbele al bot lo que buscas** («pollo», «plomero», «moto mensajero») y responde con hasta 3 resultados de productos, servicios y empleos —los mismos de `/search`, con el mismo orden y presupuesto detectado— más un enlace a la web para ver todo y pedir.
- Solo lee datos públicos: **no crea pedidos** ni pide cuenta. Consultas de menos de 2 letras se rechazan y se recortan a 80 caracteres; el webhook sigue protegido por su secreto y el límite de frecuencia.
- Telegram expone un registro de manejadores de texto (`TELEGRAM_BOT_FACADE`) y la búsqueda se registra ahí, sin imports cruzados entre dominios ni ciclos de módulos.
- Pendiente: elegir un resultado y pedir desde el chat (requiere vincular cuenta y confirmar), y botones en vez de enlaces.

### El envío es del repartidor, con porcentaje (2026-12-26)
- **Cada repartidor tiene un «% del envío»** (0–100, por defecto 100): la parte del envío que paga el cliente que se queda el repartidor. Se edita en el formulario del repartidor.
- **La rendición ahora es neta**: efectivo cobrado − ganancia del repartidor = lo que debe entregar. Si el cliente pagó por transferencia o ya estaba pagado, igual gana su parte del envío y el comercio se la debe (el neto sale negativo: «Le debes pagar $X»; el pago se registra como monto en sentido contrario y se rechaza el signo equivocado).
- La rendición guarda ganancia, % usado (queda fijo aunque luego se cambie) y neto esperado; el repartidor ve en «Mis entregas» su efectivo, su ganancia y lo que debe entregar o le deben. Las rendiciones anteriores quedan con ganancia 0 (neto = efectivo).
- Con el valor por defecto (100 %), **un comercio que se quedaba el envío debe poner 0 %** en sus repartidores; el cambio aplica a las entregas aún sin rendir.
- Migración incluida (`drivers.feeSharePercent`, `driver_settlements.driverEarnings/feeSharePercent/netExpected`).

### Avisos de lotes y de reparto también por Telegram (2026-12-26)
- **Reservas de lote y envíos de comida llegan al Telegram vinculado.** Antes solo se veían dentro de la app (y el push), así que con poca señal el organizador no se enteraba de una reserva ni el repartidor de un envío disponible o cancelado. Ahora llevan también la copia por Telegram, sin correo, y respetan las preferencias del usuario (se puede apagar el canal).
- Nueva opción `telegram` en el aviso interno: copia solo por Telegram, para lo que pide acción y no justifica un email.

### Rendición de cuentas del repartidor (2026-12-26)
- **Efectivo por rendir.** Hasta ahora se guardaba lo que el repartidor cobraba en la puerta, pero nadie lo conciliaba. Nueva sección «Rendición de repartidores» en Entregas: por cada repartidor, cuánto efectivo debe entregarte (solo el efectivo pasa por sus manos; transferencia y «ya pagado» se muestran aparte), con avisos de entregas cerradas por el comercio sin cobro declarado o con un monto distinto del total.
- **Registrar la rendición** cierra de una vez las entregas pendientes del repartidor: guarda lo esperado, lo recibido y la diferencia (con motivo obligatorio si no cuadra). Si los números cambiaron mientras el comercio revisaba, se rechaza (409) en vez de registrar sobre datos viejos; dos rendiciones a la vez no cierran la misma entrega dos veces.
- El repartidor ve en «Mis entregas» cuánto efectivo lleva sin rendir y recibe un aviso cuando se registra su rendición. Historial de rendiciones.
- Nuevo modelo `DriverSettlement` y `Delivery.settlementId` (migración incluida). Endpoints: `GET/POST /delivery/settlements`, `GET /delivery/settlements/pending`, `GET /delivery/driver/cash-summary`.
- Pendiente: integrar con el arqueo de caja, y la ganancia del repartidor por envío (hace falta definir si se le paga por entrega o un porcentaje).

### Red de comida de Casacoima y repartidores de WorkPlace (2026-12-26)
- **Directorio de comida (`/comida`):** página pública, sin cuenta, con los locales de comida preparada por localidad. Cada tarjeta dice si está abierto, quién reparte (reparto propio, reparto de WorkPlace o solo retiro), desde cuánto cuesta el envío y cuánto tarda. Los abiertos salen primero. Se llega desde «Explorar» y la tienda de cada local muestra la etiqueta «Reparto por WorkPlace».
- **Reparto de la plataforma:** en Configuración → Operaciones, el local que no tiene repartidor marca «No tengo repartidor: usar los de WorkPlace». Necesita al menos una zona con tarifa. Cuando el pedido está por salir, toca «Pedir repartidor» en sus pedidos: se crea un envío en moto, se avisa a los repartidores aprobados y el primero que lo toma lo lleva.
- **Tarifa incluida:** el repartidor gana la tarifa de la zona del pedido, que el cliente ya pagó dentro de su pedido al local; el local se la paga al repartidor y este no cobra nada en la puerta. Si el envío era gratis por monto mínimo, la cubre el local. WorkPlace no custodia ese dinero: se paga directo, como el resto de los pagos manuales.
- **Seguimiento:** el cliente ve en «Mis pedidos» si se está buscando repartidor, quién lo tomó y puede llamarlo mientras va en camino (el teléfono se oculta al terminar). Si se cancela el pedido antes de que salga, el envío se cancela solo y el repartidor que ya lo había tomado recibe un aviso.

### Pedido del catálogo → entrega (2026-12-26)
- **«Crear entrega» en cada pedido a domicilio.** El comercio ya no reescribe número, dirección y total a mano: la entrega nace del pedido con la dirección, el total (productos + envío), la zona y el detalle de productos, y vinculada a la cuenta del comprador (chat y seguimiento; el teléfono del comprador sigue sin llegar al comercio). Con pago protegido, la nota avisa al repartidor que no cobre.
- Un pedido tiene a lo sumo una entrega (índice único; dos clics a la vez dan 409). Nuevo `Delivery.catalogOrderId` (migración incluida) y `POST /delivery/from-catalog-order/:orderId`.
- El comercio ve «Ver entrega» en el pedido, y el comprador «Seguir mi entrega» en Mis pedidos.
- Pendiente: cancelar la entrega si se cancela el pedido, y cerrar el pedido al entregarse.

### Entregas: avisos al repartidor y al cliente, reasignación segura (2026-12-26)
- **El cliente por fin recibe los avisos de su entrega.** `notifyCustomerDeliveryStatus` pasaba el id de un usuario donde se esperaba el de un comercio; la FK fallaba y el error se tragaba en silencio. Ahora usa `createForUser`.
- **El repartidor recibe «Nueva entrega» (y «reasignada»)** en su cuenta, con enlace a Mis entregas. El cliente con cuenta se entera también al crear/asignar.
- **Reasignar** al mismo repartidor ya no devuelve una entrega en camino a «asignada»; asignar tiene compuerta atómica (409 si la entrega cambió).
- **Estadísticas y filtros por fecha** usan el día de Caracas, no el del servidor (el «hoy» cambiaba a las 8 pm).
- Informe completo y pendientes: `docs/AUDITORIA_ENTREGAS.md`.

### Actualización en vivo del frontend de la APK (2026-12-24)
- **Autoalojada.** El SUPERADMIN publica un paquete `.zip` de la web en Ajustes de la plataforma (`app.ota`: versión, enlace, SHA-256, APK mínima, porcentaje de despliegue) y las APK instaladas lo descargan, verifican y activan en el siguiente arranque, sin reinstalar. Reversión automática si el paquete no arranca; solo cambia HTML/CSS/JS, nunca código nativo. Usa `@capgo/capacitor-updater` en modo manual y con estadísticas desactivadas (sin servicio de terceros). El workflow Android Release ahora genera el paquete y su SHA-256. No probado en un teléfono real. Ver `CAPACITOR_APK_BUILD.md` §17.

### Imágenes: miniaturas y carga perezosa (2026-12-24)
- **Miniaturas en vez de originales.** El backend ya generaba miniaturas WebP (`?w=96|160|320|640|960`), pero ~30 imágenes de la app pedían el archivo original: hasta los avatares de 40 px (lista de pedidos, solicitudes, reseñas, seguidores, encabezado) y las fotos de las tarjetas de productos y servicios. Ahora cada una pide el ancho que necesita (160 px para avatares, 320–640 para tarjetas, 960 para portadas y detalle). Para las URL que ya llegan resueltas (tarjetas del catálogo, menú y carrito) hay un ayudante nuevo, `withThumb`.
- **Carga perezosa.** 21 imágenes de listas, tarjetas, widgets y modales ahora llevan `loading="lazy" decoding="async"` (antes solo 12 de 68): las que están fuera de pantalla no se descargan hasta acercarse. Se dejaron sin cambios las de portada (`fetchpriority="high"`), cabecera y barra lateral, vistas previas y códigos QR. El ahorro por modo de ahorro de datos se mantiene.
- Comprobado en un navegador con 24 productos simulados: todas las fotos se piden con `?w=640` y al cargar `/search` se descargan 20 de 24 (el resto al bajar). **No medí el ahorro en bytes** con fotos reales (la sandbox no tiene las de producción); una foto de cámara de 1–4 MB pasa a una miniatura de decenas de KB.
- Prueba nueva `withThumb.test.ts`.

### Carga más rápida de JavaScript (2026-12-24)
- **Sentry ya no frena el arranque.** El plugin esperaba (`await`) a descargar ~450 KB (dos fragmentos) antes de montar la app. Ahora se carga en segundo plano cuando el navegador está libre; los errores que ocurran mientras tanto se guardan y se envían al iniciar. Comprobado: errores lanzados a partir de 0,5 s llegan a Sentry (antes de eso la app ni había arrancado, igual que antes).
- **Se quita el prefetch de ~66 fragmentos (1,3 MB).** Nuxt añadía un `<link rel="prefetch">` por cada pantalla de la app en todas las páginas, aunque el usuario no las abra: en datos móviles compite con lo que se está viendo y gasta plan. Cada pantalla se descarga al visitarla; el service worker sigue precacheando todo para uso sin conexión.
- Medido con Chrome a 1,6 Mbps / 150 ms (3G rápido), Sentry activado, en una compilación real: el formulario de `/login` aparece en **5,5 s en vez de 12,1 s**, y se descargan **1,3 MB en vez de 2,2 MB** en los primeros 6 s. La portada prerenderizada se ve igual de rápido (~0,25 s).
- Prueba nueva `jsLoading.test.ts`. Quedan el JavaScript de entrada (477 KB / 164 KB comprimido) y el precache completo del service worker en la primera visita, que no se tocaron.

### Fuente Inter alojada en la app (2026-12-24)
- La tipografía se pedía a Google Fonts con un `@import` en `main.css`. Eso **bloquea el dibujado** de la página hasta que responde otro servidor, **no funciona sin internet** (APK y PWA caían a la fuente del sistema) y le avisa a Google de cada visita.
- Ahora Inter va dentro de la app: fuente variable (pesos 100–900) en dos archivos, `latin` (47 KB) y `latin-ext` (83 KB), con `unicode-range`: el navegador solo baja el de latín (suficiente para español, inglés y portugués) y el otro únicamente si aparece un carácter extendido. Se sirve desde el mismo origen, con `font-display: swap`, y el service worker la precachea.
- Se quitaron `fonts.googleapis.com` y `fonts.gstatic.com` de la política de seguridad de contenido (`traefik/dynamic/middlewares.yml`).
- Comprobado con una compilación real: Inter carga desde `/_nuxt/…woff2`, sin ninguna petición a Google.
- Licencia OFL incluida en `assets/fonts/Inter-LICENSE.txt`. Prueba nueva `localFont.test.ts`.

### CSS 3,5 veces más liviano (2026-12-24)
- El CSS de la app pesaba **700 KB (52 KB comprimido)** y lo descarga todo visitante antes de ver nada. Unas 3.000 de sus 5.000 reglas (~510 KB) eran gradientes `from-` / `via-` / `to-` de todos los tonos y opacidades, forzados por el `safelist` de `tailwind.config.js`. Ninguna clase de gradiente se arma con variables (todas aparecen completas en el código y en los datos de `useQuickAccess`), así que Tailwind ya las genera cuando se usan.
- Ahora pesa **200 KB (28 KB comprimido)**: ~70 % menos. Se mantienen los demás patrones del safelist (componentes `card`, `btn`, `badge`, `nav`, animaciones).
- Comprobado: las 112 clases de gradiente que usa el código siguen en el CSS, y 8 pantallas a 390 px (portada, login, dashboard, pedidos, inventario, perfil, búsqueda, precios) salen **idénticas píxel a píxel** antes y después (solo cambia el reloj del dashboard).
- Prueba nueva que impide reintroducir el patrón en el safelist.

### Arreglo: la APK y el service worker abrían la portada en rutas internas (2026-12-24)
- **Qué pasaba** (regresión del prerenderizado de #329): al ser `index.html` la portada, la APK de Capacitor —que responde `index.html` a cualquier ruta sin archivo— abría la portada al entrar por un enlace profundo, recargar o tocar una notificación en `/dashboard`, `/orders`, etc., aunque hubiera sesión. El service worker de la web usaba `/` como respaldo de navegación y tenía el mismo riesgo.
- **Arreglo:** en `nuxt generate` (APK) no se prerenderiza nada y `index.html` vuelve a ser el shell de la SPA (se detecta por el comando o con `NUXT_STATIC_BUILD=1`, que el workflow de Android también fija). En la web, el respaldo del service worker pasa a `/200.html`, un shell que ahora se genera como archivo.
- Comprobado con `nuxt generate` y un servidor que imita a Capacitor: `/dashboard` y `/orders` con sesión se quedan en su ruta; antes terminaban en `/`. La web (`nuxt build`) conserva la portada prerenderizada y el service worker no la usa como respaldo.
- Prueba ampliada en `prerenderRoutes.test.ts`.

### Prerenderizado de las páginas públicas estáticas (2026-12-24)
- **Qué cambia.** La portada (`/`), `/privacy`, `/terms`, `/support` y `/download` se generan como HTML al compilar. Antes todas las rutas llegaban vacías y la portada ponía título y metaetiquetas con JavaScript, que los rastreadores de vistas previas (WhatsApp, Facebook) no ejecutan. Ahora el HTML ya trae título, `<h1>`, `og:*`, `canonical` y JSON-LD. El resto de la app sigue siendo SPA (`'/**': { ssr: false }`), incluido el APK de Capacitor.
- **No cambia** el SEO de tiendas, productos, perfiles y servicios: lo siguen resolviendo `server/middleware/*-seo.ts` para cada rastreador, y el sitemap.
- **CSS como archivo.** Al activar SSR, Nuxt incrustaba ~700 KB de CSS en el HTML de *todas* las rutas (también las de SPA), perdiendo el caché. `features.inlineStyles: false` lo evita: la portada pesa ~57 KB y el shell de la SPA ~8 KB.
- **URL pública.** El `canonical`/`og:url` de la portada quedan grabados en la compilación, así que `Dockerfile.prod` acepta `NUXT_PUBLIC_SITE_URL` y `deploy.yml` lo pasa desde la variable de repositorio `SITE_URL` (si no existe usa `https://workplace-manager.app`). **Conviene definir `SITE_URL` en GitHub con el dominio real.**
- Arreglos: `LandingHero` llamaba a `requestAnimationFrame` al montar (500 en el servidor) y mostraba una cifra «en vivo» por defecto en el HTML; ahora esa cifra solo se pinta en el cliente.
- Se dejó **fuera `/pricing`**: muestra el layout de la app o el público según la sesión, y prerenderizarla rompería la hidratación.
- Comprobado con una compilación real: sin avisos de hidratación en español en las 5 páginas. Con el idioma en inglés, el HTML sale en español y Vue corrige el texto al cargar (un destello breve).
- Prueba nueva `prerenderRoutes.test.ts`: solo las 5 rutas públicas, sin dependencia de sesión, CSS sin incrustar.

### Contraste de color AA y controles táctiles restantes (2026-12-24)
- **Texto legible (WCAG AA, 4,5:1).** `text-gray-400` sobre blanco medía 2,5:1 (unos 40 textos por pantalla: fechas, subtítulos, etiquetas) y los avisos de color (`text-green-600` sobre `bg-green-100`, etc.) quedaban entre 2,7 y 3,5. En vez de tocar ~1.100 clases, los colores de texto afectados pasan por variables CSS (`frontend/tailwind.a11y.cjs`): sobre fondo claro usan un tono más oscuro de la misma familia (gris 400 → 500, verde/naranja/ámbar/celeste → 700; gris medio sobre gris claro y colores sobre su propio fondo suave, un escalón más); en modo oscuro y sobre superficies oscuras vuelven al tono original. Las plantillas no cambian. Los placeholders grises siguen el mismo criterio.
- **Rojo de marca**: `#ea1d2c` → `#e61a29` (4,45:1 → 4,62:1 sobre blanco; el cambio es imperceptible).
- Medido con axe-core a 390 px en 13 pantallas con datos simulados: **modo claro 75–79 → 18 nodos; modo oscuro 97 → 13**. Lo que queda: el contador del panel de desarrollo de Nuxt (no existe en producción), un par de insignias de texto blanco de 10 px sobre rojo puro/naranja/verde y casos aislados sobre fondos de colores propios.
- **Controles chicos**: de 33 a **0** menores de 44 px en el mismo recorrido a 390 px (solo en móvil; `sm:` conserva el tamaño de escritorio): botones de periodo y «Personalizar», engranaje de acciones rápidas, «Ver detalle», «Actualizar», filtros y chips de la búsqueda, selector de orden, USD/Bs y cuadrícula/tabla del inventario, botón «Añadir» y de detalle de las tarjetas, cambio de idioma, enlaces del pie y «¿Olvidaste tu contraseña?», botón de Google, ojo de contraseña, avatar y enlaces del perfil. El selector desplegable de `SearchableSelect` ahora tiene nombre accesible.
- Prueba nueva (`tailwindContrast.test.ts`): comprueba que cada tono sustituido llegue a 4,5:1 sobre blanco y sobre sus fondos suaves, y que en modo oscuro se restauran los originales.
- Solo frontend. Probado en un navegador, **no en la app Android**.

### Accesibilidad móvil: zoom, tamaño táctil y letra legible (2026-12-24)
- **Zoom permitido.** La app bloqueaba el zoom de pantalla (`user-scalable=no`), lo que impide a quien ve poco ampliar el contenido (y Google Play lo observa). Ahora se puede pellizcar para ampliar. Para que iOS no «salte» al enfocar un campo, en pantallas táctiles los campos de texto usan letra de 16 px.
- **Botones fáciles de tocar (44 px).** Una auditoría en un navegador a 390 px encontró unos 100 controles más chicos que 44 px en 7 pantallas. Subí los más repetidos: el botón de la lupa, los enlaces del pie (28 px), los `−` / `+` del inventario (24 px → 44 px), las pestañas de Configuración, los filtros de pedidos, los botones de periodo del dashboard, el corazón de favoritos, los botones de cerrar de la búsqueda, los botones `btn-primary` / `btn-secondary` y los campos `input-field` en pantallas táctiles. Resultado de la misma auditoría: **de ~100 a 33 controles chicos** (quedan los secundarios, ver abajo).
- **Nombres para lectores de pantalla.** La campana de notificaciones no tenía nombre en **ninguna** pantalla; ahora dice «Notificaciones, N sin leer». También los `−` / `+` («Quitar / Agregar una unidad») y los botones de cerrar. El botón del menú pasa de «Toggle sidebar» a «Abrir o cerrar el menú».
- **Letra más legible en teléfonos** (menos de 640 px): el texto de 12 px sube a 13 px, y el de 9–11 px (unas 300 ocurrencias) a 12 px. No toca tablets ni escritorio.
- **«Reducir movimiento».** Quien lo activa en su sistema ya no ve animaciones decorativas ni transiciones; los indicadores de carga (`animate-spin`) se conservan.
- Arreglado de paso: a 320 px la pantalla de búsqueda se desbordaba hacia un lado (ya ocurría antes); el selector de orden ahora se encoge.
- Solo frontend. Probado en un navegador, **no en la app Android**.

### Vibración suave y «tirar para refrescar» en el celular (2026-12-24)
- **Tirar para refrescar** (solo móvil): en las pantallas con datos que cambian —dashboard, pedidos del comercio, mis pedidos, solicitudes de servicio, billetera, inventario y delivery— jalas la pantalla hacia abajo desde arriba y se recargan. Un círculo con una flecha indica el progreso. Es el mismo gesto para toda la app: cada pantalla solo dice cómo recargarse y, si una no lo dice, el gesto no hace nada (no promete refrescar lo que no sabe).
- El gesto **no se activa** si el dedo está en un campo de texto, un modal, un mapa, un panel con su propio scroll, la barra inferior o el menú lateral, si la página ya está desplazada, o si el movimiento es hacia arriba o de lado. Antes solo existía en Delivery, enganchado a toda la página (un tirón dentro de un modal podía recargar la lista).
- **Vibración suave** (app del teléfono): un toque ligero al tocar la barra inferior y al agregar al carrito, y un patrón de éxito / advertencia / error cuando aparece un aviso de ese tipo; también al pasar el umbral al tirar y al terminar de refrescar. No hace nada en el navegador, respeta «reducir movimiento» del sistema y se apaga en **Configuración → Este dispositivo → Vibración**.
- Solo frontend. Probado en un navegador con eventos táctiles simulados; **la vibración no se probó en un teléfono** (el navegador no la tiene) y tampoco el gesto en la app Android.

### Tablas que en el celular se vuelven tarjetas (2026-12-24)
- Las listas en tabla (inventario en vista de tabla, reporte de márgenes de compras, reporte de stock, usuarios, estados de cuenta, auditoría, solicitudes de servicio, permisos por usuario y el panel del piloto) obligaban a deslizar de lado en el teléfono para ver las columnas. Ahora, en pantallas menores a 768 px, **cada fila es una tarjeta**: la primera celda es el título y cada dato lleva el nombre de su columna («Precio: $5»). En escritorio no cambia nada.
- Se logra sin reescribir ninguna tabla: una clase (`table-stack`) y una directiva (`v-stack-table`) que copia el encabezado de cada columna a sus celdas; se re-etiqueta sola cuando cambian las filas. El encabezado queda disponible para lectores de pantalla. Las filas de «sin resultados» y las columnas de botones se respetan.
- Dejé como tabla a propósito las matrices (permisos por rol, comparación de planes), donde una tarjeta perdería el sentido, y la cotización pública, que solo tiene 4 columnas y cabe en el teléfono.
- Solo frontend. Probado en un navegador con viewport de teléfono, **no probado en la app Android**.

### Barra de navegación inferior en el celular (2026-12-24)
- En pantallas chicas (<1024 px: celular y tablet vertical) aparece una **barra fija abajo** con los destinos que más se usan, al alcance del pulgar: *Inicio · Buscar · Pedidos · Perfil · Más*. «Más» abre el menú lateral completo. Antes el único menú era el cajón que se abre desde la hamburguesa de arriba a la izquierda.
- Los destinos salen del mismo menú que el sidebar (`/navigation`), así que nunca ofrece una pantalla que no te corresponda: el comprador ve sus compras (`/my-orders`), el comercio sus pedidos y su dashboard. Marca el destino activo, respeta la zona segura de la barra de gestos, tiene botones de 56 px y se **esconde mientras escribes** (con el teclado abierto), y también en el asistente de IA.
- **Altura de pantalla real:** las pantallas usaban `100vh`, que en el celular cuenta la barra del navegador y hace que el contenido «salte». Ahora usan `100dvh` (con `100vh` de respaldo).
- El contenido deja espacio libre debajo para que la barra no tape nada, y los avisos flotantes (carrito, instalar la app) suben por encima de ella.
- Solo frontend. Probado en un navegador con viewport de teléfono, **no probado en la app Android**.

### Seguridad, avisos y privacidad al mismo nivel (2026-12-23)
- **Configuración** ahora separa tres temas en pestañas propias: *Avisos* (antes «Cuenta y avisos»), *Seguridad* y *Privacidad*. Los enlaces antiguos siguen funcionando: `?activar=2fa` y `#two-factor` abren Seguridad y bajan a la tarjeta del 2FA.
- **Seguridad:** un resumen de cuánta protección tiene la cuenta (correo verificado, teléfono verificado, verificación en dos pasos) con porcentaje, qué falta, por qué importa y el botón para resolverlo. Aparece en Configuración → Seguridad y arriba de Mi perfil → Seguridad. Ahí mismo, **Alertas de seguridad**: hasta ahora el backend guardaba los eventos raros de la cuenta (sesión renovada desde otra red o dispositivo, intento de reutilizar una sesión cerrada…) pero ninguna pantalla los mostraba. Se traducen a lenguaje simple, se resaltan las que piden atención (últimos 30 días) y hay un botón «Cerrar todas mis sesiones».
- **Privacidad:** nueva pestaña «Lo que otros ven de ti» (nombre, foto, perfil público, y para quien vende, si la tienda y su contacto son visibles —con la razón si el administrador desactivó el contacto público—) con el enlace para cambiar cada cosa, más acceso a la política de privacidad, los términos y la eliminación de cuenta.
- Sin cambios en el backend. **No probado en la app Android.**

### El usuario ya no puede cambiar su nombre (2026-12-23)
- El formulario del perfil ya mostraba nombre y apellido de solo lectura, pero la API (`PATCH /auth/me`) seguía aceptando un cambio desde cualquier cliente. Ahora el backend lo rechaza (400): el nombre respalda la verificación de identidad (KYC), los recibos y la confianza entre compradores y vendedores. Reenviar el mismo nombre no cuenta como cambio (el formulario manda todos sus campos), y el panel de administración sigue pudiendo corregirlo.
- En la pantalla se explica el porqué, con un candado, y se indica que un error se corrige pidiéndolo a soporte desde «Reportar un problema».

### Modo ahorro de datos (2026-12-23)
- Nueva tarjeta **Ahorro de datos** en Configuración → Este dispositivo, con cuatro modos: *Automático* (se activa solo si el teléfono tiene el ahorro de datos encendido o la red es 2G o peor), *Solo con datos móviles*, *Siempre* y *Nunca*. Se aplica al instante, sin recargar, y sigue los cambios de red en caliente.
- Con el ahorro activo, las fotos que pasan por `getAssetUrl` se piden en una miniatura más chica (el backend ya las reduce a WebP): las que iban en original bajan a 640 px y las de 960/640 px bajan un escalón. Los avatares y miniaturas ya chicas no cambian. Los enlaces «ver foto» y los metadatos para compartir siguen usando la foto completa.
- Las actualizaciones pasivas en segundo plano (tasa del dólar, pendientes de trabajo, panel, versión de permisos) se espacian cuatro veces. No cambian los chats ni las entregas en curso, que son lo que el usuario está haciendo en ese momento.
- Alcance: solo cubre las fotos que se piden con `getAssetUrl` (la mayoría: avatares, tiendas, servicios, productos); no cambia el peso de los textos ni de los scripts de la app.
- Prueba: el alias `~` ahora también existe en vitest, para poder probar módulos que lo usan.

### Tokens de sesión de la app Android en almacenamiento seguro (2026-12-23)
- En la app, los tokens de sesión estaban en `localStorage` (texto plano en el WebView, legible también desde una copia de respaldo). Ahora van en el almacén seguro del sistema (Android Keystore, AES-GCM) con `@aparajita/capacitor-secure-storage`. En la web no cambia nada: siguen en cookies httpOnly.
- **Nadie pierde la sesión al actualizar:** los tokens que una versión anterior dejó en `localStorage` se migran al almacén seguro y se borra la copia en claro. Si el almacén falla, la app sigue funcionando con `localStorage` y lo avisa en consola.
- El plugin de auth espera la carga de los tokens antes de la primera petición, y guardar/borrar van en cola para que un cierre de sesión lento no borre el inicio de sesión siguiente.
- Límite: protege el dato en reposo, no contra un XSS (el JS de la app sí puede leerlo). Plugin nuevo: `npx cap sync android` y recompilar. **No probado en dispositivo.**

### Aviso de «versión nueva» en la app Android (2026-12-23)
- La APK se reparte desde el sitio y hasta ahora nadie se enteraba de que había otra. Ahora la app compara su `versionCode` con el ajuste público `app.android` y, si hay una más nueva, muestra un aviso con el botón «Actualizar» (abre la APK en el navegador). Se puede descartar por versión; con un *mínimo compatible* el aviso no se descarta, pero no bloquea el uso.
- El SUPERADMIN lo maneja en **Ajustes de la plataforma → App Android**, sin desplegar: con código 0 no avisa a nadie. El backend valida el ajuste (enteros, mínimo ≤ último, enlace https o ruta del sitio) y un valor dañado nunca llega a la app. El workflow de Android imprime en su resumen el código a escribir.
- Plugin nuevo `@capacitor/browser`: hay que correr `npx cap sync android` y recompilar. **No probado en dispositivo.**

### APK/AAB firmados desde GitHub Actions (2026-12-23)
- Nuevo workflow manual **Android Release** (o etiqueta `android-v*`): compila la web, crea el proyecto Capacitor, aplica manifest/versión/firma y deja la **APK** y el **AAB** (Play Store) como artefactos, con la firma verificada. `versionCode` sube solo en cada run; el keystore y las contraseñas viajan como secretos del repositorio y el workflow no corre en pull requests.
- `frontend/scripts/android-prepare.mjs` automatiza lo que antes se rehacía a mano tras `cap add android` (permisos y deep links, versión, firma, `google-services.json`), con tests.
- Pendiente tuyo: cargar los secretos y, cuando el keystore esté respaldado, quitarlo del repositorio (ver `CAPACITOR_APK_BUILD.md`, sección 14). **No ejecutado aún de punta a punta.**

### APK: compartir, guardar archivos y enlaces que abren la app (2026-12-23)
- **Compartir y descargar funcionaban solo en el navegador:** el WebView de Android no soporta `navigator.share` ni `<a download>`. Ahora todo pasa por `utils/nativeFile.ts`: en la app se abre la hoja de compartir del sistema (WhatsApp, Archivos, Drive) y en la web se descarga como siempre. Afecta al QR, el cartel y la imagen para el estado de la tienda, el botón «Compartir» de tienda y producto, los recibos PDF y las exportaciones CSV/JSON (gastos, ventas, reportes, inventario, compras, categorías). En la app el cartel no se imprime desde un iframe: se entrega la imagen.
- **Deep links:** además de contraseña y verificación de correo, ahora abren la app los enlaces `/loja/*` (tienda y producto), `/p/*`, `/pro/*`, `/servicio/*`, `/presupuesto/*` y `/register?ref=` (invitaciones). Lista única en `utils/deepLink.ts`, validada contra el manifest por un test; el manejador solo acepta `https` y el dominio propio.
- Plugins nuevos `@capacitor/share` y `@capacitor/filesystem`: hay que correr `npx cap sync android` y recompilar la APK. **No probado en dispositivo** (sin emulador en el entorno de desarrollo).

### Menú lateral renovado (2026-12-23)
- **Buscar en el menú:** caja con atajo **Ctrl/⌘+K**; filtra por nombre o sección sin importar tildes, Enter abre el primer resultado y Esc limpia. En el rail contraído hay un botón de lupa, y el rail no se cierra mientras se escribe.
- **Ruta activa más precisa:** `/users/123` enciende «Usuarios» (antes no se marcaba ninguno) y nunca se prenden dos ítems; barra roja lateral igual en claro y oscuro, anillo de foco con teclado y `aria-current`.
- **Secciones con ícono** y las cuatro de administración bajo un solo título «Administración» (sus nombres pasan a Personas/Catálogo/Dinero/Sistema).
- **Menús nuevos:** sección **Comunidad** (Se busca, Invitar a tu gente) y cinco páginas de administración que existían sin entrada en el menú: Reportes de usuarios, Solicitudes de servicio, Categorías de servicio, Billeteras y Depósitos a billetera (estas dos solo con Pago Protegido activo).
- Logo «W» en lugar de «iF», respeto de «reducir movimiento» y atajo oculto en móvil. Backend: `icon` y `group` opcionales por sección en `GET /navigation`.

### Lotes: reservar sin cuenta con un enlace de WhatsApp (2026-12-23)
- **Enlace público del lote:** el organizador comparte su lote abierto por WhatsApp (botón «Compartir por WhatsApp» en Lotes). Quien lo recibe lo abre sin instalar ni registrarse, elige kilos, deja su nombre y WhatsApp y reserva. No cobra nada: el adelanto se paga directo al organizador.
- **Seguimiento con enlace secreto:** al reservar recibe un enlace propio (`/reserva/…`) para ver el estado, el total y el adelanto, escribirle al organizador por WhatsApp o cancelar mientras el lote esté abierto. El enlace es la única forma de verla: se le pide que lo guarde.
- **Para el organizador:** las reservas por enlace aparecen en sus pedidos marcadas «por enlace», con un botón de WhatsApp para contactar a cada persona, y recibe un aviso por cada reserva o cancelación. Ajustar kilos, confirmar el adelanto y el resto del flujo funcionan igual; los avisos dentro de la app no le llegan a quien no tiene cuenta, por eso se le escribe por WhatsApp.
- **Protecciones:** el mismo teléfono no puede reservar dos veces ni pisar una reserva ajena, máximo 150 reservas por enlace en un lote, límites por IP y solo se ven lotes abiertos.

### Vencimientos, mermas y cierre del día compartible (2026-12-23)
- **Vencimientos:** al editar un producto puedes ponerle «Vence el». El inventario marca en naranja lo que vence en 3 días o menos y en rojo lo ya vencido (si aún queda stock), y cada mañana (7:30, hora de Caracas) llega un aviso con lo que hay que mover primero. Una fecha por producto: la del lote que vence antes.
- **Mermas:** nueva pantalla `/mermas` (Inventario → «Vencimientos y mermas») con dos pestañas: lo que está por vencer, con el costo en riesgo, y el historial del mes por motivo. Registrar una merma baja el inventario sobre lo realmente disponible (también con decimales en kg o litros), guarda el costo al que estaba el producto y no deja perder más de lo que hay.
- **Cierre del día:** en Reportes, una tarjeta con el resumen de cualquier día: ventas por medio de pago (dólares y bolívares por separado), compras, gastos, mermas y cómo cuadró la caja. Se envía por WhatsApp o se copia. «Queda del día» es ventas en $ menos compras y gastos de ese día; no incluye lo cobrado en Bs ni lo fiado.

### Para emprendedores e independientes: estado de ingresos y gastos, presupuestos con enlace y margen en inventario (2026-12-23)
- **Ingresos y gastos del mes:** en Reportes hay una tarjeta con lo que entró (pedidos, ventas de mostrador en $ y en Bs, servicios cerrados), lo que se compró y gastó, y lo que queda, mes por mes. Se envía por WhatsApp o se copia como resumen para quien lo pida (por ejemplo un microcrédito). Los Bs se convierten a la tasa de hoy y, si no hay tasa, se avisa en vez de inventar el total. Un independiente sin comercio ve solo sus servicios cerrados. Es un registro propio, no un documento oficial.
- **Presupuestos con enlace:** nueva pantalla `/presupuestos`. Armas el presupuesto, lo mandas por WhatsApp y el cliente lo abre sin cuenta y lo acepta o rechaza; te llega un aviso. El total lo calcula el servidor, el enlace es un código largo imposible de adivinar, vence entre 1 y 30 días y solo se responde una vez. No mueve dinero: el pago se acuerda entre las partes.
- **Margen en inventario:** los productos cuyo precio ya no cubre reponerlos con el margen mínimo muestran «Precio bajo · sube a …» en el inventario (misma regla del aviso semanal de márgenes).

### Correcciones: caja en bolívares completa y compras con decimales (2026-12-23)
- **Movimientos de caja en bolívares:** ingresos y retiros manuales ahora se registran en dólares o en bolívares. Los de Bs entran al esperado en Bs (antes el arqueo en Bs los ignoraba y mostraba diferencias falsas) y una salida en Bs no puede superar los Bs que hay en caja.
- **Compras con decimales:** un producto en kg, litros u otra medida admite compras de 12,5; el inventario sube sobre lo realmente disponible y anular la compra devuelve lo mismo. Los productos por unidad, paquete o caja siguen pidiendo enteros, con un mensaje que explica qué hacer. El historial muestra la cantidad con su unidad.
- «Unidad» ya no es la única unidad entera: solo las medidas (kg, g, lb, L, ml, m...) admiten decimales en stock y compras.
- Migración `20261223120000_fractional_purchases_ves_movements`: `purchases.quantity` pasa a decimal (3 decimales) y `cash_movements` gana `currency` (default USD, los movimientos viejos quedan en dólares).

### Caja en bolívares, cobro de fiados en cola y alerta de margen (2026-12-23)
- **Arqueo en bolívares:** al abrir la caja puedes anotar los Bs del cajón y al cerrar contarlos. Se compara con lo esperado (Bs de apertura + ventas de mostrador en Bs cobradas en efectivo; el Pago Móvil no cuenta) y el cierre guarda el sobrante o faltante en Bs. Las ventas en Bs anotadas sin señal después del cierre también se suman. Es opcional: quien no maneja Bs no ve diferencia.
- **Cobrar a los vencidos:** en Cuentas por cobrar, un botón abre una cola paso a paso con los clientes vencidos a quienes no se les recordó en los últimos 2 días (el atraso más largo primero). Cada paso abre tu WhatsApp con el mensaje listo y marca el recordatorio; puedes saltar clientes.
- **Alerta de margen por reposición:** nuevo `GET /price-guard/margin-alerts` y aviso semanal (lunes) a los comercios cuyos precios ya no cubren el costo de reposición con su margen mínimo. En Compras → Reporte de Márgenes aparece la lista con el precio mínimo sugerido. No cambia precios solo.
- Migración `20261223110000_cash_session_ves` (4 columnas nuevas en `cash_sessions`).

### Stock fraccionario: kilos y litros se ven y se cuentan bien (2026-12-23)
- Un producto en **kg o L** ahora admite stock con decimales (12,5): al crearlo o editarlo se guarda como entero + parte ya vendida. Un producto por «unidad» sigue exigiendo enteros, con un mensaje que explica qué hacer.
- Inventario, tarjetas del menú, reporte de stock (cantidad, valor y estado Agotado/Bajo/OK), packs, exportaciones y la lista de reposición muestran lo **realmente disponible** (antes 0,5 kg se veía como 1 o 0).
- Reposición compara lo disponible con el mínimo y sugiere cantidades enteras de compra.
- Al fijar la cantidad a mano, o al quedar en 0, se descarta la parte vendida pendiente (antes al reponer quedaba restando de más). Al editar un producto sin tocar el stock ya no se pierde la parte vendida.
- Sin migración. Pendiente: las compras se registran en unidades enteras; el catálogo del promotor aún muestra el entero.

### Pantalla de Lotes: reservar, organizar y seguir la temperatura (2026-12-23)
- Nueva página **Lotes** (menú «Mi Actividad») para la preventa por lotes:
  - **Abiertos:** cada lote muestra el precio por kilo, una barra de cuánto falta para el mínimo del viaje, el tiempo que queda para reservar, el retiro y si lleva cadena de frío. Reservar abre un modal con el total y el adelanto, y avisa que el pago va directo al organizador.
  - **Mis reservas:** estado del pedido, kilos (con lo ajustado tachado), total y adelanto, las temperaturas del viaje (en rojo si pasaron el máximo), cancelar mientras el lote está abierto y hacer reclamos cuando el lote llega; también ves la respuesta del organizador.
  - **Mis lotes** (solo con comercio): publicar un lote (con enlace a la calculadora del viaje para fijar el mínimo), confirmar, marcar salida, llegada y entrega, cancelar con motivo, cambiar la fecha de entrega, anotar la temperatura por etapa, marcar el adelanto como recibido, ajustar los kilos de cada pedido y aceptar o rechazar reclamos. Las acciones que avisan a otros piden confirmación con el diálogo de la app.
- La API de «Mis reservas» ahora devuelve también los reclamos del comprador. Sin migración.

### Preventa por lotes con cadena de frío: backend (2026-12-23)
- Nuevo módulo `preorder-lots` para vender por encargo un lote que se trae de otro lugar (p. ej. marisquería de Carúpano a Casacoima): el organizador abre un lote con fecha de corte, kilos mínimos, presentaciones con precio por kilo y, si hace falta, temperatura máxima; los compradores reservan kilos.
- Estados del lote: abierto → confirmado → en camino → llegado → entregado (o cancelado). Al llegar la fecha de corte, un proceso por hora **confirma el lote si se juntó el mínimo y lo cancela si no**, avisando a cada comprador. Los pedidos pasan por reservado / confirmado / ajustado / reprogramado / entregado.
- **Cadena de frío:** el organizador registra la temperatura en origen, carga, camino y llegada; las lecturas sobre el máximo quedan marcadas y avisan a los compradores, y un lote con frío no puede marcarse como llegado sin lectura de llegada. Los compradores ven la trazabilidad de su lote.
- Ajuste de kilos finales por pedido, reprogramación de entrega y reclamos del comprador (temperatura, peso, dañado, tamaño) que el organizador acepta o rechaza con respuesta.
- **Sin custodia de dinero:** el adelanto se calcula y se muestra, pero se paga directo al organizador (Pago Móvil/transferencia) y él solo lo marca como recibido. El precio por kilo queda fijo al reservar.
- Organizar exige comercio y el módulo de compras habilitado por la administración (mismo control que Compra Agrupada); reservar y reclamar solo piden sesión. Migración nueva, solo tablas nuevas. La pantalla de este módulo viene en un cambio aparte.

### Calculadoras del comerciante: viaje, cotización y reposición (2026-12-23)
- Nueva página **Calculadoras** (menú del negocio, dentro del módulo de Compras) con tres herramientas que funcionan sin señal y recuerdan lo último escrito:
  - **Viaje de compra:** con kilos, precio en origen, merma, flete, hielo, combustible y precio de venta calcula el **costo puesto por kilo**, la ganancia, el **precio mínimo para no perder**, el precio para el margen buscado y el **lote mínimo rentable** (cuántos kilos hay que juntar en encargos antes de salir). Muestra qué pasa si la merma empeora, el precio baja o se vende solo el 80 %.
  - **Cotizar:** arma una cotización a partir de lo que te cuesta cada artículo, con margen, descuento y envío; muestra cuánto ganas y deja el mensaje listo para WhatsApp.
  - **Reponer:** con stock, ventas por día, días de entrega y colchón calcula cuánto pedir (en cajas completas), en cuántos días hay que pedir y el costo, y arma el pedido para el proveedor. Puede cargar los productos «por reponer» de Compras.
- Opcional: una tasa Bs/USD para ver los resultados también en bolívares. Todo en dólares. Sin migración.

### Invitaciones entre usuarios (2026-12-20)
- Nueva página `/invitar` (con un aviso en el panel): cada usuario tiene un **código de invitación** de 8 caracteres y un enlace `/register?ref=CÓDIGO`; puede compartirlo por WhatsApp o copiarlo y ve cuántos entraron con él. Al registrarse alguien con ese código, quien invitó recibe un aviso.
- El registro guarda el código del enlace (también si la persona navega antes de registrarse). Un código inválido o propio se ignora sin romper el registro; una persona solo puede haber sido invitada una vez. Sin recompensas por ahora: primero se mide cuánta gente trae cada uno.
- Backend: `User.referralCode`, modelo `Referral`, `GET /auth/referrals/me`, `referralCode` opcional en `POST /auth/register`. Migración `20261220100000_referrals`.


### El comercio ve quién lo registró (2026-12-20)
- En «Ayuda de promotores», el dueño ve ahora «Quién registró tu negocio»: nombre y localidad del promotor que dio de alta cada comercio y la fecha. Es un dato histórico: sigue visible aunque el acceso se haya quitado o vencido. Backend: `GET /promoters/mine/registered-by`.

### Ventas de mostrador: kilos y caja cerrada (2026-12-19)
- Las ventas **por fracción** (0,5 kg, 1,25 L) ahora **descuentan inventario**: el stock sigue siendo entero y lo vendido se acumula hasta completar una unidad (dos ventas de 0,5 bajan 1). El selector muestra lo que queda con decimales («quedan 17,50»). Packs y platos con receta no se venden por fracción. Migración: `products.stockFraction`.
- Si una venta **en efectivo (USD) anotada sin señal** llega cuando la caja donde se hizo ya cerró, se **suma al esperado de ese cierre**, se recalcula la diferencia y queda una nota en el cierre. Un reenvío no suma dos veces.
- El selector de productos de «Ventas del día» se probó en el navegador y ahora se refresca tras cada venta.

### Aviso para verificar el teléfono (2026-12-19)
- La verificación del teléfono por SMS ya existía, pero solo se encontraba en Perfil → Seguridad. Ahora un aviso en el panel y en «Mi tienda» invita a verificarlo («Teléfono verificado» aumenta la confianza del comprador). Solo aparece si el servidor tiene el SMS habilitado y el teléfono no está verificado; «Ahora no» lo oculta 7 días.

### «Se busca»: compradores piden, comercios responden (2026-12-19)
- Nueva página `/se-busca`: el comprador escribe qué necesita (hasta 200 caracteres, máximo 3 búsquedas abiertas, dura 7 días), ve qué comercios respondieron y la cierra con «Ya lo conseguí». Desde una búsqueda sin resultados hay un enlace para publicarla.
- Se avisa (hasta 30 comercios) a los del mismo municipio que tienen un producto con palabras parecidas. En «Mi tienda», la tarjeta «Lo que buscan en tu zona» muestra primero lo de su parroquia, y «Lo tengo» le avisa al comprador con el enlace de la tienda (una respuesta por comercio).
- Backend: `WantedPost` y `WantedResponse`; `POST /catalog/wanted`, `GET /catalog/wanted/mine`, `PATCH /catalog/wanted/:id/close`, `GET /catalog/wanted/feed`, `POST /catalog/wanted/:id/respond`.

### Avisos de disponibilidad (2026-12-19)
- «Mi tienda» tiene una tarjeta para avisar que llegó mercancía («llegaron cilindros de gas», «hay pollo fresco», hasta 140 caracteres). El aviso llega como notificación, con el enlace a la tienda, a quienes siguen al dueño (hasta 500).
- Máximo 3 avisos por comercio cada 24 horas, para que sea una señal útil y no spam. La tarjeta muestra los últimos avisos y a cuántos seguidores llegaron. Nuevo `POST /catalog/stock-notices` y `GET /catalog/stock-notices/mine`.

### Seeds: puesto patrocinado incluido en planes (2026-12-19)
- El seed de planes ahora crea la regla `search_sponsor` (puesto patrocinado en /search sin gastar créditos): Pro incluye 3 al mes y Enterprise 10. Sin esa regla el puesto siempre se cobraba en créditos. En producción solo se crea si falta; los montos se pueden ajustar luego desde el panel de funciones de plan.

### Ventas de mostrador: inventario y caja (2026-12-19)
- Al anotar una venta se puede **elegir el producto del catálogo** (escribiendo su nombre): la venta **descuenta el inventario** y avisa cuántas unidades quedan. Solo mueve cantidades enteras; media libra se anota pero no descuenta. Sin permiso de inventario o sin copia, se anota a mano como antes. Un reenvío sin señal nunca descuenta dos veces.
- Las ventas de mostrador **en efectivo y en dólares suman al efectivo esperado** de la caja abierta; las de otros medios aparecen en «Otros medios de pago» y las de **bolívares se informan aparte** (la caja lleva dólares), para no mezclar monedas. Sin migración.

### Medición del tope de búsqueda sin cuenta (2026-12-19)
- Se cuenta cuántos visitantes sin sesión llegan a la página 5 de búsqueda y cuántos tocan «Inicia sesión para ver más resultados». Son solo contadores por día (`search_gate_daily`): no se guarda quién es el visitante, y cada sesión del navegador cuenta una vez.
- El panel del piloto muestra los últimos 30 días y el porcentaje que toca «Inicia sesión».

### Plan fundador: pantallas (2026-12-19)
- En Comisiones, nueva tarjeta «Plan fundador» para el superadmin: busca al dueño, le otorga el plan (0 % por 90 días) y muestra los cupos libres y la lista de fundadores con su vencimiento. Sus excepciones ya no llenan la lista de «Excepciones».
- En «Estado de cuenta» del negocio aparece un aviso verde mientras el plan fundador esté vigente, con los días que quedan.

### Ventas sin señal: rechazadas visibles y confianza (2026-12-19)
- Si el servidor **rechaza** una venta anotada sin conexión (p. ej. tiene más de 30 días), ya no se pierde en silencio: queda en una lista roja en «Ventas del día» con el motivo, con **Reintentar** y **Descartar** (con confirmación).
- Las ventas de mostrador suman a las **operaciones de la insignia de confianza** del negocio, como máximo **una por día con ventas** (últimos 90 días), porque las anota el propio dueño y así no se infla la insignia. Sin migración.

### Piloto: contactos medidos, historial de catálogos y metas (2026-12-19)
- El panel `/pilot-admin` mide ahora **«visitas que terminan en contacto»**: se suma un contador diario anónimo cuando alguien toca el teléfono, WhatsApp o una red social en la tienda pública (una vez por visita y tienda; no se guarda quién es). Se ve en la tarjeta nueva y por semana.
- Cada domingo se guarda una **foto de los catálogos al día** por localidad, y el panel muestra el historial semana a semana (antes solo veía «hoy»).
- Las **metas de éxito** (solicitudes por semana, % respondido, % catálogos al día, % contacto) se definen en el panel y cada tarjeta indica si se logró. Migración: columna `contactClicks` y tabla `pilot_weekly_snapshots`.

### Promotores: SMS verificable y reclamo con permisos de negocio (2026-12-19)

- El administrador ve en Promotores si el SMS de consentimiento está activo (`GET /promoters/admin/sms-status`) y puede enviarse una prueba a su propio teléfono (`POST /promoters/admin/sms-test`, 3 por hora). Guía de prueba de campo en `docs/plans/modo-promotor.md`.
- Corrección: al reclamar su cuenta, el dueño recibe rol de negocio, billetera y perfiles Cliente y Negocio. Antes quedaba con rol de cliente y sin perfil de negocio, así que no tenía los permisos de Caja, Ventas del día, etc.

### Plan fundador (2026-12-19)
- Un superadmin puede otorgar el plan fundador a un negocio: 0 % de comisión en todos los tipos durante 90 días, máximo 50 negocios y una sola vez por usuario (`POST /platform-fees/founders`; lista en `GET /platform-fees/founders`).
- El dueño consulta su estado en `GET /platform-fees/founders/me` (vigente, vence el, tasa).
- Los overrides de comisión ahora pueden vencer (`expiresAt`): pasada la fecha vuelve la tasa normal sin intervención.

### Promotor: «Mis negocios» ordenado por urgencia (2026-12-19)
- Arriba quedan los negocios que piden atención: autorización vencida, consentimiento pendiente del dueño y los que vencen en 14 días o menos (el vencimiento se resalta). Un resumen sobre la lista dice cuántos hay de cada tipo.

### Reseñas con foto del trabajo (2026-12-19)
- Quien reseña puede adjuntar hasta 3 fotos (jpeg/png/webp, 5 MB) del trabajo o la compra; se ven como miniaturas en la reseña del perfil. Al editar la reseña se pueden quitar o añadir.
- Backend: `Review.photos`, `POST /profiles/reviews/photo` (con límite de 20/min y verificación del contenido real del archivo). Solo se aceptan rutas propias `/uploads/reviews/…` que existan, nunca URLs externas; las fotos quitadas o de reseñas borradas se eliminan del disco.

### Reposición: «Por reponer» en Compras (2026-12-19)
- Nueva pestaña **Por reponer** en Compras con los productos cuyo inventario llegó a su mínimo, los más urgentes primero, con una cantidad sugerida (hasta el doble del mínimo, sin pasar del máximo). No incluye packs ni platos con receta.
- Cada fila muestra la **última compra** (proveedor, costo y fecha). **Registrar compra** abre el formulario ya pre-llenado y **Pedir por WhatsApp** abre el chat con el proveedor con el pedido listo. Sin migración.
- Arreglo: el reporte de márgenes ya no puede mostrarse también bajo «Historial» cuando este tiene una sola página.

### Pedir ahora, recoger al volver (2026-12-19)
- Al pedir con **Recoger**, el comprador puede elegir cuándo pasa: hoy en la mañana/tarde/noche o mañana en la mañana/tarde (opcional). Lista cerrada, sin texto libre.
- El comercio ve la franja junto al tipo de entrega en sus pedidos del catálogo y deja el pedido listo para esa hora. Con domicilio o digital la franja se ignora. Migración `20261219140000_catalog_order_pickup_window`.

### Fiado con recordatorios (2026-12-19)
- En **Cuentas por cobrar → por cliente**, los fiados **vencidos van primero** y se ve la etiqueta «Vencido · N d» con el atraso más largo.
- Al pulsar **Recordar** (WhatsApp) se guarda la fecha: la lista muestra «Recordado hace N días» y atenúa el botón si fue hace menos de 2 días, para no insistir.
- Aviso diario al comercio (in-app, máx. cada 3 días) cuando tiene clientes con fiado vencido y a cuánto suma. Migración `20261219130000_customer_fiado_reminded`.

### Cierre del piloto: comprobante en Bs, bloqueo de compradores, Pago Móvil primero (2026-12-19)
- El comprobante PDF muestra también el **total en bolívares** y la tasa usada (solo si el comercio vende en USD y hay tasa vigente).
- El comercio puede **bloquear a un comprador** desde sus pedidos del catálogo (con motivo opcional, solo lo ve él) y desbloquearlo después. Un comprador bloqueado no puede crear pedidos nuevos en ese comercio; el mensaje es genérico. Migración `20261219120000_catalog_buyer_blocks`.
- Al reportar un pago, **Pago Móvil aparece primero** y el efectivo al final.

### Ventas del día sin conexión (2026-12-19)

- Nueva pantalla `/quick-sales` (permiso de Caja, sin requerir el módulo de pedidos) para anotar ventas de mostrador: artículos, cantidad, precio, moneda y medio de pago. `POST /counter-sales` es idempotente por `clientId`; el servidor calcula el total y rechaza ventas de más de 30 días.
- Sin señal la venta queda en la cola del teléfono y se envía sola al volver la conexión (varias ventas a la misma URL ya no se pisan: `enqueue(..., { keepAll })`). La pantalla muestra las ventas sin enviar y el listado del día se puede ver sin conexión.
- Migración `20261219130000_counter_sales` (tabla nueva).

### Panel del piloto por localidad (2026-12-19)

- Nuevo `/pilot-admin` (solo ADMIN/SUPERADMIN, `GET /admin/pilot`): solicitudes de servicio por semana, % respondido en menos de 24 h, negocios publicados y cuántos actualizaron su catálogo en la semana, filtrable por localidad y período (4/8/12 semanas).
- La localidad de una solicitud es la del prestador. «Visitas sin cuenta que terminan en contacto» queda sin medir: hoy no se registra ese dato.

### Seguridad: vite parcheado (2026-12-19)

- Se actualiza vite a 8.4.x y se fuerzan por `overrides` las ramas 7.x (>=7.3.8) y 8.x (>=8.3.7), corrigiendo la advisory crítica GHSA-p4f5-76q4-ffq7 que hacía fallar `pnpm audit` en CI.

### Promotores: vista de administrador (2026-12-19)
- Nueva página `/promoters-admin` (solo admins, en Personas): designar promotores por correo y localidad, suspender o reactivar (suspender cierra todas sus autorizaciones al instante) y ver cuántos negocios creó cada uno.
- Alertas de uso inusual para saber dónde mirar, sin bloquear nada: más de 150 cambios en un día, cambios de madrugada (hora de Venezuela) y cambios de precio de 5× o más repetidos.
- Actividad de todos los promotores, con filtro por promotor y localidad, incluidas las reversiones hechas por los dueños.

### Reclamo de cuenta y control del dueño sobre los promotores (2026-12-15)
- Nueva página pública `/reclamar`: el dueño de un negocio que registró un promotor confirma su teléfono con un código por SMS y elige su correo y contraseña. Nunca revela si un teléfono tiene una cuenta por reclamar.
- Nueva página `/promotores` ("Ayuda de promotores", en el menú de Negocio): el dueño acepta o rechaza solicitudes, quita el acceso y ve la línea de tiempo de lo que hicieron los promotores.
- El dueño puede **deshacer** un cambio de un promotor (producto creado, precio, existencias, pausa). Si el producto ya cambió después, no se toca y se avisa.

### Panel del promotor (2026-12-15)
- Nueva página `/promotor` (solo para promotores activos, con entrada en el menú): registrar un negocio sin cuenta, pedir autorización sobre uno existente, confirmar el código del dueño y ver el estado de cada autorización.
- Con autorización vigente, el promotor administra el catálogo del negocio: categorías, productos, precio, existencias y pausar/reactivar. Aplican los mismos límites de plan que al dueño.
- Cada cambio queda auditado a nombre del promotor, con el antes y el después. No puede tocar dinero, pedidos ni la cuenta del dueño.
- Nueva capacidad `IS_PROMOTER` en `/auth/me`.

### Modo promotor: base (2026-12-15)
- Un admin puede designar promotores por localidad. Un promotor puede dar de alta comercios cuyo dueño aún no tiene cuenta, o pedir autorización sobre uno existente.
- Nada se opera sin el consentimiento del dueño: código por SMS a su teléfono o aceptación en su cuenta. Vence a los 90 días y el dueño, el promotor o un admin pueden revocarlo.
- Cada comercio queda atribuido al promotor que lo dio de alta, base para un reconocimiento futuro. Migración `20261215120000_promoter_mode`.

### Confianza y frescura del catálogo (2026-12-15)
- Señales de confianza separadas y honestas en la ficha pública y en `/explorar`: "Teléfono confirmado", "Identidad verificada" y "N operaciones completadas" (cada una aclara qué no garantiza).
- "Catálogo actualizado hace…" con aviso ámbar si pasaron más de 14 días.
- Recordatorio diario (in-app) a comercios con productos sin actualizar hace más de 7 días, máx. uno cada 14 días. Sin migración.

### Descubrir sin cuenta: directorio público y fichas compartibles (2026-12-14)

- **Nuevo `/explorar`** (sin registro): negocios y servicios con búsqueda sin acentos y filtro por localidad (El Triunfo, Sierra Imataca…), pensado para el piloto de Casacoima. Actuar (consultar, pedir) sigue pidiendo cuenta. Nuevo endpoint público `GET /catalog/directory` con límite de uso.
- **Ficha pública del servicio** con modalidad, duración, trabajos completados y botones «Compartir por WhatsApp» / «Copiar enlace»; el botón pasa a «Consultar al prestador».
- **Aparece en Google y en las vistas previas de WhatsApp**: metaetiquetas para `/servicio/:id` (como tiendas y perfiles) y servicios + `/explorar` en el sitemap.
- **Mejor con señal inestable**: las lecturas públicas del directorio y del catálogo de servicios se guardan en el dispositivo y se refrescan en segundo plano.
- Plan completo del piloto en `docs/plans/red-economica-casacoima.md`.

### Solicitudes de servicio: lectura más clara (2026-12-14)

- **Estado del proceso en 5 etapas** (Recibida → Aceptada → En curso → Confirmación → Cerrada) que caben sin scroll horizontal, con el paso exacto actual («Ahora: Programada · hace 1 semana»), su tiempo y qué sigue. La pausa se marca en ámbar.
- **Acciones del proveedor con jerarquía**: una acción principal por estado («Iniciar trabajo», «Aceptar solicitud»), las demás como secundarias con iconos propios y «Declarar trabajo terminado» como atajo aparte. Rechazar se distingue en rojo.
- **Pestañas de estado sin cortes**: solo aparecen los estados con solicitudes (más «Todas» y la activa). «Qué sigue» marca con color lo que requiere tu respuesta.
- **Más ágil**: respuestas rápidas en el chat de la solicitud (rellenan el campo, no envían solas), marca «Sin responder» para el proveedor tras 24 h, y «Volver a contratar» en solicitudes cerradas (abre el servicio directo con `/search?tab=servicios&service=<id>`).

### Búsqueda de servicios y feedback prestador–cliente (2026-12-14)

- **Consulta vs. contratación, sin ambigüedad.** El botón pasa a «Consultar al prestador», con la aclaración de que primero se envía una consulta sin costo; el aviso de éxito dice «Consulta enviada» y lleva a «Mis consultas».
- **Motivos que sí llegan.** Rechazar, pausar y cancelar (solicitud, trato o consulta) piden un motivo opcional con el confirmador de la app; la otra parte lo ve en la notificación y en el detalle. Cerrar una consulta admite un mensaje de cierre.
- **Calificar desde la solicitud cerrada** («Calificar al prestador») y un segundo recordatorio a los 3 días si aún no calificaste.
- **Calificación y orden reales.** La estrella ya no cuenta reseñas ocultas ni carga todas las reseñas por tarjeta; «Relevancia» pondera calificación, trabajos completados y novedad, y hay «Mejor calificados».
- **Filtros nuevos**: modalidad, precio mínimo/máximo y calificación mínima (escritorio y móvil). Los servicios remotos siguen apareciendo al filtrar por zona y la búsqueda ignora acentos. Las tarjetas muestran modalidad, trabajos completados y duración legible (h/d).
- **Consultas sin respuesta**: aviso al prestador a las 24 h y vencimiento a los 14 días con aviso al cliente. Requiere migración `20261214180000_services_feedback_loop`.

### Servicios y solicitudes: auditoría completa (2026-12-14)

- **Borrar un servicio ya no borra sus solicitudes.** Antes la eliminación arrastraba en cascada solicitudes, mensajes, reseñas e incluso garantías retenidas. Ahora solo se elimina un servicio que nunca tuvo solicitudes; con historial se **archiva** (Inactivo), y con solicitudes en curso se explica qué hacer. Pausar avisa de las solicitudes abiertas.
- **Solicitudes de servicio**: la lista ya no se queda en las primeras 20. Filtros por estado en el servidor con conteos reales, «Cargar más», búsqueda, y todos los estados cubiertos (nuevo «En curso» y «Por confirmar»). La barra lateral pasa de un flujo fijo a «Qué sigue» con lo que requiere atención, y cada fila indica el siguiente paso.
- **Solicitudes atascadas**: cliente o proveedor pueden cancelar de común acuerdo un trato ya aceptado si no hay garantía retenida, y las solicitudes sin avances se vencen solas (14 días sin respuesta, 30 aceptadas sin moverse), con aviso a ambos.
- Rechazar una solicitud pide confirmación; «Vista» se marca tras unos segundos con el detalle abierto, no al primer clic.
- **Mis servicios**: cada tarjeta muestra sus solicitudes (con enlace filtrado), «Ver como cliente», copiar enlace, duplicar y archivar; nueva tarjeta de solicitudes en curso, estado vacío con guía y el aviso de cuenta de cobro lleva a la pestaña correcta. Corrige que al editar un servicio no se precargaba su categoría.

### Mi tienda al siguiente nivel: QR que sí funciona, menos repetición (2026-12-14)

- El QR ya se genera y comparte: se muestra directo en Mi tienda (Tienda/Perfil), con «Enviar por WhatsApp», «Copiar link», «Descargar QR» y «Imprimir cartel» (hoja lista para pegar en el local, con el color de tu marca). Si falla, avisa y deja «Reintentar» en vez de un spinner infinito; en desarrollo se precarga la librería que causaba el fallo. El modal de compartir de la tienda pública usa el mismo componente y ahora se cierra con Esc.
- Encabezado nuevo: logo, estado, enlace copiable, interruptor para publicar/ocultar sin salir de la página y un único «Siguiente paso» (con toda la lista desplegable). Los pendientes llevan directo a Configuración → Mi negocio (antes caían en «Cuenta y avisos»).
- Pestañas Resumen / Apariencia / Rendimiento (`?tab=`). Se quitaron la tarjeta «Dónde se ve tu negocio», los enlaces repetidos a Configuración y los accesos duplicados; los botones de la tienda (`store-action`) ahora tienen estilo en toda la app.

### Módulos que tu cuenta no incluye: explicación y solicitud al admin (2026-12-14)

- En Módulos aparece «No incluidos en tu cuenta»: cada módulo que falta dice si es por el plan o por el rubro, y hay un botón «Solicitar activación» que avisa a los administradores (una vez cada 7 días por módulo). Un comercio que también presta servicios llega ahí desde Mi tienda («¿También prestas servicios?»).
- Mi tienda: los accesos a «Mis servicios» y «Solicitudes» usaban nombres de módulo equivocados y nunca se mostraban; ya aparecen cuando la cuenta tiene el módulo, también para un negocio sin perfil profesional.

### Estadísticas de la tienda más útiles (2026-12-14)

- «Mi tienda» muestra el rendimiento por periodo (7, 30 o 90 días) con la comparación frente al periodo anterior (▲/▼), la tasa de pedidos por cada 100 visitas, los días con pedidos en el gráfico y los rankings «Más vistos» y «Más pedidos».
- Las vistas por producto se guardan como un contador diario anónimo (nunca quién las hizo). Los pedidos cancelados ya no cuentan como pedidos.

### Recordatorio para reseñar tras un pedido (2026-12-14)

- Un día después de cerrar un pedido de catálogo, el comprador recibe un aviso («¿Qué tal tu pedido?») con enlace para reseñar la tienda. Se envía una sola vez, no se insiste pasadas dos semanas, y no se avisa si ya reseñó la tienda o ya se le avisó por otro pedido de ella. Respeta sus preferencias de notificación.

### Duplicar productos y orden de la tienda (2026-12-14)

- En Productos, cada tarjeta tiene un botón «Duplicar»: crea una copia («… (copia)») al final de su categoría, sin destacar, sin oferta y sin código de barras. No aplica a packs y respeta el límite del plan.
- La tienda pública ahora respeta el orden que el dueño arma arrastrando productos en su menú (categoría y luego posición). «Novedades» queda como opción del selector de orden.

### El dueño responde a las reseñas desde su tienda (2026-12-14)

- En la tienda pública, el dueño ve «Responder» / «Editar» / «Eliminar respuesta» en cada reseña y un aviso con las reseñas sin responder. Eliminar pide confirmación con el modal de la app. Los visitantes solo ven las respuestas publicadas.

### «Editar este producto» en la página del producto (2026-12-13)

- El dueño ve, arriba de la página de cada producto de su tienda, un botón «Editar este producto» que abre el formulario del producto en Productos. Los visitantes no lo ven.

### El dueño edita su tienda desde la propia tienda y desde su perfil (2026-12-13)

- En `/loja/:slug`, el dueño ve una barra «Esta es tu tienda» con el botón **Personalizar mi tienda** (y un engranaje junto a Compartir). Abre un panel lateral (hoja desde abajo en el móvil) con el interruptor «Tienda visible para los clientes» y toda la apariencia: color, logo y portada, aviso, estilo del catálogo. Los cambios se ven al instante, sin recargar.
- Si la tienda está escondida, la barra lo dice y ofrece **Publicar ahora** en un clic.
- En el engranaje del perfil público hay un bloque «Tu tienda» con el mismo acceso: ya no hace falta ir a Mi tienda.
- Escape cierra el panel. Los visitantes no ven nada de esto.

### Personaliza tu tienda: color, fotos, aviso, estilo y destacados (2026-12-13)

- Nueva sección «Apariencia de tu tienda» en Mi tienda: color de marca (9 colores con buen contraste), logo y portada propios (o usar los del perfil), un aviso destacado con fin opcional (máx. 140 caracteres) y el estilo del catálogo (cuadrícula, lista o tarjetas grandes; categorías como filtros o como secciones).
- Productos destacados: «★ Destacar en mi tienda» en el formulario del producto (hasta 6). Salen primero en una franja «Destacados».
- El color de marca también tiñe la página de cada producto. El color es una clave de paleta validada por la API, nunca CSS libre.
- Si la API rechaza guardar un producto (p. ej. un séptimo destacado), ahora se avisa con un mensaje en vez de cerrar el formulario en silencio.
- Migración: nuevas columnas en `commerces` (brandColor, announcement, announcementEndsAt, catalogLayout, catalogGrouping, storeLogo, storeBanner) y `products.isFeatured`.

### Compartir: elegir entre el QR de la tienda y el del perfil (2026-12-13)

- El modal de compartir tiene un selector Tienda / Perfil. Por defecto es la tienda (lo que ven los clientes); el perfil sirve para tarjetas, bio de redes o currículum.
- El enlace, el QR, el mensaje de WhatsApp y el nombre del archivo del QR cambian según la opción. La imagen para el estado solo está con la tienda.
- Aparece en «Mi tienda» y en la página pública de la tienda; sin perfil disponible, el modal queda como antes.
- El nombre del archivo del QR ya no deja letras cortadas por los acentos.

### Política de privacidad: visitas a tiendas y seguidores (2026-12-13)

- La política explica que se cuentan las visitas a tiendas solo como número diario agregado (sin identidad ni IP) y que la lista de seguidores de un perfil es pública.

### Las ofertas terminan solas (2026-12-13)

- Al poner un precio anterior, ahora hay que indicar "Oferta válida hasta" (fecha futura). Sin fecha, la API responde 400.
- Cada 5 minutos se cierran las ofertas vencidas: el precio de venta vuelve al precio anterior y la oferta se quita. Es una sola sentencia atómica, así que no se aplica dos veces.
- El dueño recibe un aviso en la bandeja (sin push) con los productos cuya oferta terminó.
- Las ofertas creadas antes de este cambio no tienen fecha y siguen activas; al editar su oferta se pide la fecha.
- Migración: `products.offerEndsAt` (con índice).

### Los seguidores se enteran de las ofertas nuevas (2026-12-12)

- Cuando una tienda abre una oferta (un producto pasa a tener precio anterior con al menos 10% de descuento), sus seguidores reciben un aviso en la campana con el producto, el precio y el % de descuento, y un enlace a su página.
- Sin ruido: solo en la bandeja (nada de push ni correo), como máximo un aviso por tienda al día, y no se repite si solo se retoca una oferta que ya existía. Va a los 500 seguidores más recientes.
- Migración: `commerces.offersNotifiedAt` (para el límite diario).

### Seguir una tienda desde su página (2026-12-12)

- La página de la tienda tiene un botón "Seguir" / "Siguiendo" y muestra cuántos la siguen. Seguir una tienda es seguir a su dueño: es el mismo "Seguir" del perfil, así que cuenta en sus seguidores y aparece en tu lista de "Siguiendo".
- Sin sesión, "Seguir" lleva a iniciar sesión y vuelve a la tienda. El dueño no ve el botón.

### Ofertas: precio anterior tachado con su % de descuento (2026-12-12)

- En el formulario del producto hay un campo nuevo, "Precio anterior (oferta)". Si es mayor que el precio de venta, la tienda y la página del producto lo muestran tachado con un `-NN%` verde. Vacío = sin oferta.
- Es solo informativo: el cobro, los pedidos y los filtros siguen usando el precio de venta. Si el dueño sube el precio hasta alcanzar el anterior, la oferta se quita sola.
- Corregido: guardar un producto desde Menú daba error 400 (el formulario enviaba campos que la API no acepta) y, en productos con foto subida, el navegador bloqueaba el guardado por el campo de imagen.

### Visitas de la tienda en "Mi tienda" (2026-12-12)

- Nueva tarjeta "Visitas a tu tienda": visitas a la tienda, vistas de productos y pedidos de los últimos 30 días, con el gráfico por día.
- Se cuenta una visita por pestaña y página (recargar no suma) y no cuentan las del propio dueño ni las de una tienda oculta.
- Privacidad: solo se guarda un contador por día; nunca quién visitó, ni IP, ni agente. Migración nueva: `store_daily_stats`.

### Cada producto tiene su propia página (2026-12-12)

- Nueva página `/loja/:tienda/p/:producto`: foto, precio en dos monedas, descripción, ingredientes y alérgenos, contenido del combo, "Pedir ahora", "Agregar al pedido", compartir y más productos de la tienda.
- En el catálogo, tocar un producto abre su página (antes abría directo el pedido). El carrito sigue siendo el mismo.
- Buscadores y vistas previas (WhatsApp, etc.) reciben el producto con precio y disponibilidad (`Product` de schema.org); los productos entran al sitemap. Un producto bajo la tienda equivocada no se muestra.

### Tienda pública: se deja encontrar y genera confianza (2026-12-12)

- **Buscadores:**
  - `/sitemap.xml` con las tiendas publicadas y el perfil de sus dueños (solo lo que ya es público sin sesión; máx. 5000 tiendas).
  - `/robots.txt` dinámico: indexa tiendas y perfiles, excluye las áreas con sesión e indica dónde está el sitemap.
- **Datos estructurados de la tienda** (schema.org): ahora incluyen teléfono (solo si el comercio lo hace público), horario de atención, redes sociales, dirección completa sin repetir la ciudad y hasta 5 reseñas.
- **Reseñas en la tienda:** `/loja/:slug` muestra la calificación con su desglose, las últimas reseñas con la marca "Compra verificada" y la respuesta del negocio, y un enlace a todas (`/p/:username?tab=reviews`). Antes solo se veían en la pestaña del perfil.
- Endpoint público nuevo `GET /catalog/sitemap`.

### Se retira `/customer-dashboard` (2026-12-08)

- Era una copia más pobre de `/orders`: usaba los mismos datos y endpoints, y se llamaba "Mi Panel de Cliente" aunque mostraba los pedidos del comercio.
- `/customer-dashboard` (y `/cliente-dashboard`) ahora redirigen a `/orders`, así que los enlaces y notificaciones guardados siguen funcionando.
- Las notificaciones nuevas de pedidos y financiamiento (BNPL), el acceso rápido, el atajo "Ver Pedidos" y la alerta de alto volumen apuntan a `/orders`.
- Se eliminan la página y sus 7 componentes (741 líneas).

### Control de Gastos: menú, presupuestos y recurrencia (2026-12-08)

- **Gastos no aparecía en el menú:** solo estaba registrado como ruta protegida, sin ítem. Ahora está en Operaciones (mismos permisos y módulo de antes).
- **Presupuesto por categoría correcto:** antes se calculaba con los gastos de la página cargada (20 filas, filtradas) y mostraba cifras erróneas. Ahora sale del servidor con el gasto de todo el mes, avisa al acercarse o excederse del presupuesto, y el % global ya no cuenta gasto sin categoría.
- **Vencidos reales** y **vencen esta semana** calculados en el servidor, con el contador exacto.
- **Totales sin cancelados** y con tope de fin de mes; los gastos cancelados ya no suman.
- **Gastos recurrentes** (semanal o mensual): al llegar su fecha se crea el siguiente, pendiente de pago, sin duplicarse.
- **Fecha de pago** (`paidAt`) al marcar pagado; el cambio de estado es atómico.
- **Exportar CSV** con los filtros activos (hasta 5000 filas, no solo la página), abre bien en Excel en español y neutraliza fórmulas.
- **Gráfica de los últimos 6 meses**, total de lo filtrado y búsqueda también por proveedor.
- **Seguridad y robustez:**
  - Validaciones (monto máximo, longitudes, UUID, color hex, `limit` ≤ 100) que antes causaban 500 o consultas enormes.
  - La ruta de un recibo ya no se puede fijar a mano (permitía leer el recibo de otro comercio).
  - La foto del recibo se valida antes de guardarse (se acabaron los archivos huérfanos), toma la extensión del tipo real del archivo y se borra al reemplazarla o eliminar el gasto.
  - Un gasto que vence hoy ya no se marca vencido a medianoche, sino al día siguiente.
  - Quitar la categoría de un gasto al editarlo ahora funciona.
- Migración `20261208130000_expense_recurrence_paid_at` (columnas nuevas e índices).

### Compra Agrupada controlada por administración (2026-12-08)

- **Interruptor global** del módulo (apagado por defecto), con motivo obligatorio y auditoría. Se gestiona en `/group-buying-admin`.
- **Acceso por comercio** (`NONE`, `PARTICIPANT`, `ORGANIZER`): la administración decide quién participa u organiza.
  - El comercio solicita acceso, recibe la decisión por notificación y la administración puede revocarlo (cancela sus compromisos abiertos).
  - La migración da acceso a los comercios que ya usaban el módulo.
- **Seguridad:**
  - tope de plazo (90 días) y de campañas abiertas (5);
  - se rechaza cerrar una campaña sin compromisos;
  - los compromisos ajenos dejan de ser visibles;
  - cierre y compromisos concurrentes serializados;
  - cancelación por administración;
  - cancelación automática de campañas abandonadas.
- **Pantalla `/group-buying`:** estados (módulo apagado, sin acceso, solicitud en revisión), pestañas (abiertas, organizadas, mis compromisos), retirar compromiso y marcar cumplida, todo con confirmaciones de la app.
- Detalle en `docs/commerce/GROUP_BUYING.md`.

### Comunicación y seguridad entre repartidores y clientes (2026-11-13)

- **Chat de la entrega** (cliente ↔ repartidor ↔ comercio): reemplaza el intercambio de teléfonos. Bloquea teléfonos y correos y queda de solo lectura al terminar la entrega. Incluye respuestas de un toque ("Llegué, estoy afuera", "Ya bajo"...).
- **Privacidad:**
  - el repartidor ya no ve el teléfono del cliente con cuenta;
  - el cliente ya no ve el del repartidor;
  - el seguimiento en vivo ya no lleva el teléfono, tampoco por WebSocket.
- **Avisos al cliente** en cada paso de la entrega, con enlace al seguimiento. El código de entrega no va en el aviso.
- **Seguimiento:** barra de progreso, chat, calificación del repartidor (1-5 ★, actualiza su promedio) y reportar un problema con la entrega.
- **"Mis pedidos → Entregas":** el cliente encuentra sus entregas.
- **El comercio vincula al cliente por el correo de su cuenta** (antes pedía un id interno).

### Cobro en créditos al aceptar un servicio (2026-11-12, apagado con `USAGE_CREDITS_ENABLED`)

- El prestador ve el cargo por oportunidad y la comisión estimada antes de aceptar una solicitud, y los acepta explícitamente (queda registro auditable del consentimiento).
- El cargo por oportunidad se descuenta en créditos al aceptar, en la misma transacción que la aceptación; la comisión, al cerrar, con el precio final.
- Sin créditos suficientes al cerrar, la comisión va al estado de cuenta semanal.

### Fugas de cobro y auditoría de comercio (2026-11-02 → 2026-11-11)

- **Cobros**
  - Las compras agrupadas cobran la comisión al organizador al cerrar la campaña.
  - El estado de cuenta del vendedor separa comisiones e IVA (`PLATFORM_VAT_RATE`, 16 % por defecto).
  - Aprobar un aumento de precio sin garantía ya no falla con Pago Protegido apagado.
  - Webhook BNPL endurecido: solo resuelve transacciones pendientes y compara el secreto en tiempo constante.
- **Fugas de flujo**
  - Las ventas del POS descuentan inventario; cancelar o borrar el pedido lo devuelve.
  - No se puede borrar la cuenta con estados de cuenta sin pagar, comisiones de la semana o un retiro en curso.
  - Las fotos de recibos de gastos dejan de ser públicas.
- **Moderación y administración**
  - Se pueden reportar productos y comercios desde la tienda pública.
  - La conciliación de garantías cubre servicios y catálogo, y muestra las comisiones retenidas.
  - El usuario técnico de garantías deja de ser admin.
- **Términos**: pagos entre usuarios, comisiones con IVA y que la plataforma no custodia fondos.
- **CI**: Dependabot desactivado; las dependencias se actualizan a mano.
- **Billetera**: oculta y cerrada (403) mientras el Pago Protegido esté apagado; la comisión se paga solo por transferencia o Pago Móvil.

### Cobro tipo Cashea, flujo del prestador y delivery (2026-10-28 → 2026-11-01)

- **Billetera y Pago Protegido**
  - La billetera ya no se recarga ni transfiere entre usuarios: solo se retira, con una solicitud que paga un SUPERADMIN.
  - La garantía de Pago Protegido se paga por operación a una cuenta de la plataforma y la confirma un admin.
  - La comisión que paga el cliente ahora se cobra (antes no se registraba).
  - Aprobar recargas antiguas y ajustar saldos: solo SUPERADMIN, nunca sobre lo propio, de forma atómica.
- **Prestador de servicios**
  - Push en la APK en segundo plano (Firebase, se activa con `FIREBASE_*`) y copia por email de los avisos que piden acción.
  - El proveedor marca el trabajo terminado; si el cliente no responde en 72 h, la solicitud se cierra sola.
  - Disputas desde la solicitud y pantalla `/disputes-admin` para resolverlas (devolver, pagar o repartir).
  - Publicar servicios exige una cuenta de cobro activa.
  - Las garantías sin pagar vencen a las 72 h.
- **Delivery y corridas**
  - El repartidor actualiza su entrega con el código de 4 dígitos del cliente y registra lo cobrado.
  - Conductores de corridas verificados (vehículo, placa, licencia y KYC) en `/ride-drivers-admin`.
  - Envíos con código de entrega para quien recibe.
  - Cancelar una corrida después de aceptarla (pasajero con motivo; el conductor la suelta o reporta que el pasajero no apareció).

### Preparación de la v1.0.0 (2026-10-27 → 2026-10-31)

- **Infraestructura**
  - NestJS unificado en v11 (Express 5).
  - Validación de PRs y deploy en un runner self-hosted (GitHub Actions); se elimina CircleCI.
  - Uploads públicos y privados persistentes, con backup diario.
  - Límite de peticiones de 300/min por usuario (antes 20/min por IP).
- **Seguridad**
  - Seed de producción sin usuarios demo, con el primer SUPERADMIN tomado del entorno; el seed demo no corre con `APP_ENV=production`.
  - `uploads/service-requests` deja de ser público.
  - multer ≥ 2.5 (DoS).
  - Aviso al arrancar en producción si falta la configuración SMTP.
- **Cuenta**
  - Borrado de cuenta desde Mi perfil y página pública `/account-deletion` (Google Play). Anonimiza, conserva los registros financieros y bloquea si hay saldo o pagos abiertos.
- **Calidad**
  - Umbral de cobertura del backend como trinquete (33 % líneas).
  - Fuera el código muerto (`src/database`, `guards`, `interceptors` y `decorators` de pool) y los tests duplicados que nunca corrían.
- **Dependencias**
  - `@pinia/nuxt` 0.11 y pinia 3, class-validator 0.15, pdfkit 0.20, nodemailer 10.2, chart.js 4.6.


### Added — Menú de siguiente nivel (2026-10-05 → 2026-10-17)

- **Búsqueda y filtro por estado** en `/menu` (client-side sobre el catálogo agrupado), con empty-state distinto para "sin resultados" y "sin productos".
- **Acciones masivas**: `POST /menu/products/bulk-activate|bulk-deactivate|bulk-delete|bulk-move-category` (máx. 200 ids, scope por `commerceId` en el `where`) + modo de selección y barra sticky en el frontend.
- **Reordenamiento drag-and-drop** de categorías y de productos dentro de cada categoría: nueva columna `Product.sortOrder` (migración `20261005151012_add_sort_order_to_product`), `POST /menu/categories/reorder` y `POST /menu/products/reorder`, actualización optimista en `useMenu()`. El arrastre de productos solo se habilita sin búsqueda/filtros y con orden "relevancia". `DraggableWidget` acepta `disabled` y detiene la propagación para poder anidarse.
- Botón **"Ver catálogo público"** (`/loja/[slug]`) y `MenuProductCard.vue` migrado a TypeScript.

### Added — Tasas de cambio robustas (2026-10)

- **`BcvSyncService.ensureDefaultRate()`**: al arrancar y en el health-check horario garantiza que exista la tasa VES/BCV, la reactiva y la marca como predeterminada si no hay otra elegida por un admin.
- Sync BCV **fire-and-forget** en `GET /exchange-rates` y `/default` (antes podía bloquear hasta ~40 s si el BCV estaba caído); `SELECT … FOR UPDATE` en `updateCurrencyRate` para evitar historial duplicado por syncs concurrentes; confianza baja + validación de rango cuando la tasa sale del regex de respaldo.
- `GET /exchange-rates/:id/usage` y confirmación de borrado mostrando cuántas compras/cotizaciones/cuentas usan la moneda; badge "Atrasada" en la tabla, errores de red categorizados con botón Reintentar y layout de tabla responsive.

### Changed — Modelo de acceso por capas (2026-09-22 → 2026-10)

- **Perfiles múltiples**: activar, desactivar y reactivar perfiles desde `/profile`; PROFESSIONAL y BUSINESS son mutuamente excluyentes; flujo unificado de conversión (`pricing`/`onboarding`/`profile`) sobre `profile-activations`, con categoría/subcategoría "Otro" propuesta por el usuario para revisión admin.
- **`CategoryScopeService` + `CategoryScopeGuard`**: `ServiceCategory`/`JobCategory` se acotan al rubro del usuario (`userCategoryIds`), con UI admin para editarlos y test de coherencia del seed (`catalog-categories.data.test.ts`).
- **`ModuleAccessGuard` + `@RequireModule`** aplican en el backend los mismos `effectiveModules` que muestra el sidebar; **`CapabilityGuard`/`CapabilitiesService`** (`HAS_COMMERCE`, …) reemplazan a `AccountTypeGuard`. Settings, analytics, reportes, dashboard y navegación deciden por capacidad, no por `accountType`. Un profesional que vende producto físico recibe su `Commerce` de forma determinista (`ensureForUser`).
- `PlanLimitsService` amplía el techo de módulos de servicios para proveedores autónomos en rubros de comercio; `appointments` (reserva de mesa) deja de otorgarse a profesionales.
- Navegación y módulos se invalidan y recargan tras login, OAuth y cambio de perfil.
- Usuario demo `costura@demo.com` y categoría "Reparación y Oficios Técnicos"; `comidarapida@demo.com` pasa a `SERVICE_PROVIDER`.

### Changed — Documentación y GitHub (2026-10-18)

- README reescrito según la arquitectura actual; nuevos `SECURITY.md`, `CONTRIBUTING.md`, plantillas de PR e issues, `CODEOWNERS` y `dependabot.yml`.

### Added — Fase 3 (Network): Sistema de disputas para Pago Protegido (2026-09-28)

Cierra el hueco que quedó explícito al lanzar Pago Protegido: hasta ahora un escrow retenido solo tenía dos salidas binarias (liberar todo, reembolsar todo) sin mediación cuando comprador y comercio/proveedor no se ponían de acuerdo.

- **Modelo `EscrowDispute`** (separado de `Report`, que es moderación de contenido/reputación sin campos de dinero): `raisedByRole` (`PAYER`/`PAYEE`, cualquiera puede abrir), `status` (`OPEN`/`RESOLVED`), `resolution` (`RELEASE_FULL`/`REFUND_FULL`/`SPLIT`), montos de liberación/reembolso. Nuevo estado `EscrowStatus.DISPUTED`.
- **`EscrowService.openDispute()`**: valida que el escrow esté `HELD`, que quien la abre sea el payer o el payee, y que no haya otra disputa `OPEN` — congela la liberación/reembolso automáticos y sincroniza el espejo desnormalizado en `ServiceRequest`/`CatalogOrder`.
- **`EscrowService.resolveDispute()`**: ejecuta los movimientos de dinero reales vía `WalletsService` según la resolución. `SPLIT` valida que `releaseAmount + refundAmount` sea exactamente el monto total retenido (tolerancia 0.01) — no puede aparecer ni desaparecer dinero al resolver, solo redistribuirse. El `Escrow.status` final siempre queda `RELEASED` (representa "ya no queda nada retenido"); el desglose real de cuánto fue a cada parte vive en `EscrowDispute`.
- Endpoints: `PATCH /services/requests/:id/dispute` y `PATCH /catalog/orders/:id/dispute` (comprador o comercio/proveedor, solo desde estado en curso), `GET /escrow/disputes/open` y `PATCH /escrow/disputes/:id/resolve` (admin, mismo patrón `@Roles(SUPERADMIN, ADMIN)` que el resto de operaciones de wallet con impacto real de dinero).
- Tests: 32 casos nuevos (`EscrowService`, `ServicesService`, `CatalogService`) cubriendo apertura, permisos, disputa duplicada, las 3 resoluciones, validación de montos en split, sincronización del espejo y notificaciones a ambas partes.
- Validado end-to-end en Docker con dinero real: comprador abre disputa sobre un pedido con $100 retenidos, admin resuelve con split 60/40 → comercio recibe $60, comprador reembolsado $40 (saldo final $440, matemáticamente correcto), `Escrow.status` y `CatalogOrder.escrowStatus` sincronizados en `RELEASED`, disputa ya resuelta no aparece en el listado de abiertas y no se puede volver a resolver.

### Added — Fase 3 (Network): Pago Protegido / Escrow genérico (2026-09-27)

Cuarta pieza de la Fase 3 ("Network", sección 11 del audit estratégico): generaliza el escrow que ya existía solo para `ServiceRequest` a un modelo reutilizable, y lo activa por primera vez en `CatalogOrder` (pedidos del marketplace público).

- **Modelo `Escrow` genérico** (`entityType: SERVICE_REQUEST | CATALOG_ORDER`, `payerId`, `payeeId`, `status`, `amount`, `heldAt`/`releasedAt`/`refundedAt`): proyección consultable de toda garantía del sistema, independiente de qué dominio la originó — mismo criterio que `ReputationScore` es una proyección derivada.
- **`EscrowService`/`EscrowFacade`** (`domains/money/escrow/`) envuelve `WalletsService.holdEscrow/releaseEscrow/refundEscrow` sin alterar su lógica atómica (Wallet/WalletTransaction siguen siendo la única fuente real de movimiento de dinero) — solo agrega la escritura de la proyección `Escrow`. `hold()` acumula sobre lo ya retenido cuando corresponde (aumento de precio aprobado), nunca sobrescribe el monto total con el delta.
- **`ServicesService` migrado** de `WalletsService` directo a `EscrowFacade` en los 6 puntos donde manejaba escrow (retención, liberación, reembolso en 2 rechazos distintos, los 2 modos de retry de `PENDING_FUNDS`, y el hold del delta en aumento de precio aprobado) — comportamiento 100% preservado, validado con la suite de tests existente de `ServiceRequest` sin modificar ninguna aserción de negocio.
- **`CatalogOrder` — primer pago real de este flujo**: nuevo `CommerceSettings.requiresEscrowForCatalogOrders` (el comercio lo activa por cuenta propia). Si está activo, `createOrder` retiene el monto ANTES de descontar stock (si no hay saldo, el pedido no se crea) y reembolsa automáticamente si la transacción de stock falla después del hold. `confirmOrderCompletion` libera al comercio, cobrando la comisión de plataforma si no se cobró al comprador al crear. Se agregó `CatalogOrderStatus.CANCELLED` (no existía) — el comercio puede cancelar y el escrow retenido se reembolsa automáticamente al comprador.
- **Bug crítico preexistente encontrado y corregido**: las 13 queries `$queryRaw` de `WalletsService` usaban `UPDATE "Wallet"` (nombre del modelo Prisma) en vez de `"wallets"` (la tabla real, `@@map("wallets")`) — Postgres es case-sensitive con identificadores entre comillas, así que **toda operación de wallet vía SQL crudo fallaba con error 42P01** (deposit, withdraw, transfer, payment, adjust, y los 3 métodos de escrow). Nunca se había ejercitado con datos reales en este ambiente hasta validar Pago Protegido end-to-end. Corregido en las 13 ocurrencias.
- Tests: 10 casos de `EscrowService`, 8 casos nuevos de `CatalogService` (retención/fallo por saldo/reembolso en rollback/fee al crear, bloqueo de transición terminal, liberación con y sin fee al confirmar).
- Validado end-to-end en Docker con dinero real: pedido de $100 con escrow → wallet del comprador ($500→$400) → confirmación → comercio recibe $100 (`Escrow.status=RELEASED`); segundo pedido cancelado por el comercio → comprador reembolsado (`Escrow.status=REFUNDED`, saldo final $400, matemáticamente correcto en ambos casos).
- **`ServiceRequest` no se migró de sus propios campos `escrowStatus`/`escrowAmount`/`escrowHeldAt`** a leer desde `Escrow` — decisión deliberada: su flujo tiene ~15 puntos con edge cases finos (retry de `PENDING_FUNDS` en 2 modos, ajustes de precio dinámicos) ya probados; migrar la lectura sin necesidad real habría sido riesgo sin beneficio. Sí escribe en `Escrow` como proyección, para que la reconciliación admin pueda consultar todo el sistema desde un solo lugar en el futuro.
- **`Order` (pedido interno/POS) queda explícitamente fuera de escrow**: usa `Customer` (registro sin cuenta ni wallet), no tiene comprador con capacidad de pago real — solo `CatalogOrder` (marketplace, `requesterId: User` opcional) tiene sentido económico para retener garantía.

### Added — Fase 3 (Network): WorkPlace Score — satisfacción + clientes recurrentes (2026-09-23)

Tercera pieza de la Fase 3 del roadmap ("Network"): el `ReputationService` (sección 10 del audit estratégico) medía solo cumplimiento operacional (completion/cancellation/dispute rate) — nunca si al cliente le gustó ni si vuelve. Se agregaron las dos señales que le faltaban para acercarse al "WorkPlace Score" de la visión.

- **`satisfactionRate`**: promedio de `Review.rating` (1-5, no ocultas) del dueño de la entidad, normalizado a 0-1, calculado directo desde `Review` en vez de depender de `Commerce.avgRating` (que es no-op para `PROFESSIONAL`, sin Commerce propio).
- **`repeatCustomerRate`**: % de clientes/solicitantes con ≥2 transacciones — `Customer` con ≥2 `Order` para `COMMERCE`, `User` (`ServiceRequest.requesterId`) con ≥2 solicitudes para `PROFESSIONAL`. Reemplaza la ausencia total de cálculo automático (`CustomerSegment` VIP/PREMIUM/REGULAR/NEW seguía siendo 100% manual, sin relación con este número).
- **Pesos redistribuidos**: completion 30% (antes 40%), no-cancelación 20% (antes 25%), puntualidad 15% (antes 20%), no-disputa 15% (sin cambio), satisfacción 15% (nuevo), clientes recurrentes 5% (nuevo).
- **`confidenceMultiplier` ahora también penaliza señales faltantes**, no solo volumen bajo: antes solo dependía de `sampleSize/CONFIDENCE_FLOOR`; ahora se multiplica además por la fracción de señales realmente disponibles (`dataConfidence`) — mismo criterio ya validado en `MatchingService` esta misma fase, para que una entidad sin reviews/clientes recurrentes no aparente la misma confianza que una con las 6 señales.
- `DRIVER` no tiene `satisfactionRate` (Review no lo referencia, solo referencia `User.id`) ni `repeatCustomerRate` (las asignaciones son del comercio, no "clientes propios" del driver) — ambos quedan `null`, excluidos honestamente del promedio.
- Tests: 18 casos nuevos (`ReputationService` no tenía ninguno hasta ahora) cubriendo los 3 `entityType`, normalización de rating, exclusión de clientes sin `requesterId`/`customerId`, y el caso explícito de que más señales reales nunca pierde contra una sola señal perfecta.
- **Pendiente de validar end-to-end** contra el backend real en Docker (Docker Desktop no estaba disponible al cerrar esta fase) — próxima sesión debe confirmar con datos reales antes de dar por cerrada la fase.

### Added — Fase 3 (Network): Matching Inteligente (2026-09-22)

Segunda pieza de la Fase 3 del roadmap ("Network"): ranking de comercios/profesionales por precio + distancia + reputación + disponibilidad, en vez de solo texto/rating (sección 12 del audit estratégico).

- **`MatchingService.rankCandidates(candidates, { origin })`**: recibe candidatos `COMMERCE`/`PROFESSIONAL` ya resueltos por el caller y devuelve un ranking 0-100 combinando 4 señales — reputación (`ReputationService.getScore`, ya existente, solo se consume), precio (más barato = 100, el doble del mínimo = 0), distancia (Haversine real, satura a 0 más allá de 30km) y disponibilidad (producto en stock / servicio `ACTIVE`).
- **El score final se penaliza por `confidence`** (fracción de señales realmente disponibles): sin este factor, un candidato con una sola señal perfecta (ej. solo "disponible") podía superar a otro con más señales pero ninguna perfecta, porque el promedio ponderado normaliza por peso disponible sin considerar cuántas faltan. Con la penalización, menos datos nunca gana a más datos con score comparable.
- **Ubicación real agregada** (no existía): `Commerce.latitude/longitude`, `FreelancerSettings.latitude/longitude`, `User.latitude/longitude` — fijadas manualmente en un selector de mapa (Leaflet + OpenStreetMap, sin geocoding automático), no derivadas de país/ciudad/estado.
- **`SearchService.suggest()`** ahora reordena productos/servicios por `matchScore` cuando el comprador tiene coordenadas fijadas — best-effort: si el ranking falla, devuelve el orden original sin romper la búsqueda. Empleos mantienen su orden (MatchingService solo conoce COMMERCE/PROFESSIONAL).
- Fórmula Haversine deduplicada: extraída a `common/utils/geo.util.ts`, reutilizada tanto por `MatchingService` como por `routing.service.ts` (antes duplicada).
- Endpoint standalone `POST /api/matching/rank`, pensado para el futuro AI Orchestrator (recibe candidatos + origin, devuelve el ranking) — no depende de productos/servicios, reutilizable desde cualquier dominio.
- **Frontend**: `LocationPickerMap.vue` (mapa interactivo, clic o arrastre de marcador, botón "usar mi ubicación actual"), `LocationSettingsCard.vue` (Commerce/FreelancerSettings, en Settings de negocio) y `LocationPreferenceCard.vue` (User, en preferencias personales).
- Tests: 11 casos de `MatchingService` (precio, distancia con saturación a 30km, reputación, disponibilidad, confidence, penalización del score, ordenamiento).
- Validado end-to-end en Docker: dos comercios con el mismo producto al mismo precio, uno a 400m del comprador y otro a 505km — el cercano resultó primero (`matchScore: 75` vs `46`) en `/search/suggest`.

### Added — Fase 3 (Network): Group Buying B2B (2026-09-22)

Primera pieza de la Fase 3 del roadmap ("Network"), fuera del núcleo de Business Shield: compra agrupada entre comercios para acceder a mejores precios por volumen.

- **`GroupBuyingCampaign`**: un organizador crea una campaña con `priceTiers` (tramos de precio por cantidad mínima acumulada), `deadline` y unidad. Comercios hacen `Pledge` (compromiso de cantidad). El tramo aplicable es el de mayor `minQuantity` alcanzado por la SUMA de pledges activos — más volumen agregado nunca empeora el precio de nadie, y todos pagan el mismo precio final.
- Pledge reactivable si estaba cancelado (UPDATE en vez de duplicar; `@@unique([campaignId, commerceId])` lo garantiza a nivel de DB). Cancelar un pledge o una campaña siempre es lógico (soft-cancel), nunca borra historial.
- Al cerrar la campaña (`POST /campaigns/:id/close`, solo el organizador), se resuelve el tramo final y se registra la comisión de plataforma por pledge vía `PlatformFeesFacade` (`FeeTransactionType.GROUP_BUYING`) — snapshot inmutable (`platformFeeRate`/`platformFeeAmount` en el momento del cierre, nunca recalculado después).
- Campos computados por la API (no persistidos): `totalQuantity`, `currentUnitPrice`, `nextTier` (con `unitsToUnlock`, para mostrar cuánto falta para desbloquear el siguiente precio).
- Endpoints: `GET /api/group-buying/campaigns` (abiertas), `GET /api/group-buying/campaigns/:id`, `POST /api/group-buying/campaigns`, `POST /api/group-buying/campaigns/:id/close`, `POST /api/group-buying/campaigns/:id/cancel`, `POST` y `DELETE /api/group-buying/campaigns/:id/pledges`.
- Migración `20260922115044_add_group_buying`.
- Tests: 19 casos (`createCampaign` validaciones de tramos/deadline, `pledge` nuevo/reactivado/duplicado/deadline vencido/campaña cerrada, `cancelPledge`, `close` con fee por pledge y sin config de fee, `withComputedFields` en sus tres estados).
- Validado end-to-end contra el backend en Docker: campaña con tramos 100→$5 / 500→$4 / 1000→$3, pledge de 300 + pledge de 250 de dos comercios distintos → `totalQuantity: 550`, `currentUnitPrice: 4`, `nextTier` correcto a 450 unidades del tramo de $3; cierre exitoso.
- **Nota de proceso**: el commit original (`8889a3eb`) agregó service/controller/DTOs/migración pero el registro en `app.module.ts` y los modelos en `schema.prisma` no llegaron a persistirse en ese commit (la tabla ya existía en la DB por la migración, pero Prisma Client no la conocía) — causaba 404 y luego un 500 en runtime. Corregido reconstruyendo el schema a partir del DDL real ya aplicado, confirmando cero drift con `prisma migrate diff` antes de regenerar el cliente.
- **Frontend**: `useGroupBuying.ts` (composable, mismo patrón que `useSuppliers.ts`), `GroupBuyingCampaignModal.vue` (crear campaña con tramos de precio dinámicos), `GroupBuyingPledgeModal.vue` (comprometer cantidad, muestra precio actual y cuánto falta para el siguiente tramo), página `/group-buying` (tarjetas con progreso, cerrar/cancelar solo para el organizador). Ítem de sidebar agregado reutilizando el permiso `purchases:view` — mismo módulo de plan/categoría que Compras, sin introducir un tercer "techo" nuevo. Validado: `/api/navigation` devuelve el ítem para un comercio con el módulo `purchases` habilitado, ruta `/group-buying` responde 200.

### Added — Business Shield: Purchasing Power (2026-09-21)

Última pieza del núcleo del roadmap "WorkPlace Business Shield" (sección 7 del audit estratégico): "no debe pretender ser un índice oficial de inflación... debe representar el poder adquisitivo operativo del negocio."

- **`PurchasingPowerService.getPurchasingPower(commerceId)`**: compara el costo de reponer la MISMA cesta de productos (los que el comercio compró en los últimos 30 días, ponderados por esa cantidad) usando los precios de la ventana anterior (30-60 días atrás) vs. los precios actuales — 100% basado en `Purchase` real, sin depender de ningún índice externo. La cesta se fija con las cantidades de la ventana ACTUAL para que un cambio de volumen de compra no distorsione la señal de precio.
- Productos sin una compra comparable en la ventana anterior se excluyen de la cesta — no se inventa un "antes" que no existe. Sin compras en absoluto, responde `hasData: false` con la razón.
- Endpoint: `GET /api/purchasing-power`.
- **Frontend**: `PurchasingPowerWidget.vue` en el dashboard principal — semáforo de color, mensaje "tu capital nominal se mantuvo, pero el costo de reponer tu cesta subió X%", detalle expandible por producto. `usePurchasingPower.ts`.
- Tests: 8 casos (sin datos, cesta sin comparación previa, el ejemplo exacto del audit, cesta fijada a cantidad actual para aislar el efecto de volumen, exclusión de productos no comparables, promedio ponderado con múltiples compras en la misma ventana, orden por peor variación).
- Validado end-to-end: cesta de 100 unidades a $10 (hace 45 días) vs. $11.80 (hace 5 días) → `valueAtPreviousPrices: 1000`, `valueAtCurrentPrices: 1180`, `purchasingPowerChangePct: 18` — coincide exactamente con el ejemplo del audit estratégico.

Con esto, los 6 pilares originales de Business Shield (Purchases, Supplier Intelligence, Price Guard, Accounts, Business Health Score, Alert Engine, Purchasing Power) quedan implementados y validados end-to-end.

### Added — Business Shield: Alert Engine generalizado (2026-09-06)

Hasta esta fase, `MARGIN_DROP` era la única alerta real y su umbral estaba fijo en código (5 puntos porcentuales, sin forma de ajustarlo por comercio). Se generalizó el motor siguiendo la sección 21 del audit estratégico: reglas configurables por comercio y tipo de alerta, con default de fábrica si el comercio no personalizó nada.

- **Modelo `AlertRule`**: `commerceId` + `alertType` (enum `MARGIN_DROP | REPLACEMENT_COST_RISK | SUPPLIER_PRICE_CHANGE | LOW_LIQUIDITY`) + `thresholdValue` + `enabled`. Único por comercio+tipo.
- **`AlertEngineService.shouldFire(commerceId, alertType, observedValue)`**: punto único que cualquier servicio de negocio consulta — lee la regla personalizada si existe y está habilitada, si no cae al default de fábrica (mismos valores que antes estaban hardcodeados). Una regla `enabled: false` nunca dispara, sin importar el valor observado.
- **`PurchasesService.checkMarginDrop()` refactorizado** para usar el motor en vez de su umbral hardcodeado — mismo comportamiento por defecto, ahora configurable.
- **`SuppliersService` — nueva alerta `SUPPLIER_PRICE_CHANGE`**: al registrar una cotización, compara contra la anterior del mismo proveedor+producto (mismo cálculo que `compareForProduct`) y notifica si el aumento supera el threshold configurado. `NotificationsService.notifySupplierPriceChange()` nuevo.
- Endpoints de autoservicio: `GET /api/alert-rules` (los 4 tipos siempre, con su threshold y si es default), `PUT /api/alert-rules/:alertType`, `DELETE /api/alert-rules/:alertType` (restablece al default).
- Migración `20260906032558_add_alert_rules`.
- **Frontend**: `AlertRulesSettingsCard.vue` en Settings — toggle on/off y threshold editable por tipo de alerta, con indicador de "(default)" o botón "Restablecer default". `useAlertRules.ts`.
- Tests: suite completa de `AlertEngineService` (defaults, override, disabled-siempre-false, listRules combinando reglas propias y defaults, upsert, reset) + tests actualizados de `PurchasesService`/`SuppliersService` verificando que consultan el motor con el valor observado correcto.
- Validado end-to-end: umbral de `SUPPLIER_PRICE_CHANGE` personalizado a 3% (default 8%), aumento de precio de 5% disparó la alerta (por encima del umbral personalizado, por debajo del default — confirma que lee la regla real, no el hardcode); reset volvió al default de fábrica correctamente.
- La sesión que trabajó en paralelo sobre esta misma base extendió el motor con `ExpenseOverdueScheduler` (cron diario que marca gastos vencidos y dispara `LOW_LIQUIDITY`) y una alerta de margen al vender en `catalog.service.ts` — quedaron integrados en la misma suite verde (709/709).

### Added — Business Shield: Business Health Score compuesto (2026-09-06)

Con Purchases + Price Guard + Accounts (Receivable/Payable) ya construidos, este era el primer momento en que un Business Health Score podía apoyarse en datos reales sin caer en "una puntuación arbitraria" (sección 10 del audit estratégico) — se pospuso deliberadamente hasta este punto.

- **`BusinessHealthService.getScore(commerceId)`**: score 0-100, promedio de 4 componentes con peso igual — margen de reposición promedio (de `Purchase`, normalizado 0-40% de margen → 0-100), cumplimiento de Price Guard (% de productos vendiendo en o por encima del precio mínimo recomendado), salud de cuentas por cobrar y por pagar (% de cuentas `PENDING` que no están vencidas).
- **Cada componente se excluye del promedio si no hay datos** (ej. sin compras registradas) en vez de asumir un valor arbitrario — el score sigue siendo honesto con información parcial. **`confidence`** expone qué % de los 4 indicadores tienen datos reales, para que el número no aparente más precisión de la que realmente tiene.
- Rating derivado del score: `SALUDABLE` (≥80) / `ACEPTABLE` (≥60) / `EN_RIESGO` (≥40) / `CRITICO` (<40) / `SIN_DATOS` (score null).
- Endpoint: `GET /api/business-health/score`.
- **Frontend**: `BusinessHealthWidget.vue` en el dashboard principal — semáforo de color (🟢🟡🟠🔴⚪) con el score, aviso de confianza cuando hay datos parciales, y detalle expandible por componente. `useBusinessHealth.ts`.
- Tests: 9 casos (sin datos, cobertura parcial con 1-2 componentes, promedio completo con las 4 señales, límites/piso de los componentes numéricos, los 4 umbrales de rating).
- Validado end-to-end: producto con compra registrada (margen real 50%, capado a 100), cumpliendo Price Guard, más una cuenta por cobrar vencida → score 67, confidence 75% (3 de 4 componentes con datos), rating `ACEPTABLE`.

### Added — Sistema de planes de siguiente nivel: trial autoservicio + Feature Grants (2026-09-05)

Pedido de negocio: además de la duración mensual/anual de una suscripción completa, cada plan debía poder activar features individuales (módulos o funciones puntuales) por tiempo limitado, con tres modos de consumo — un solo uso, múltiples usos con contador, o reactivable indefinidamente.

**Trial autoservicio de 7 días:**
- **`User.trialUsedAt`**: marca permanente de que la cuenta ya usó su prueba gratuita — una sola vez de por vida, sin importar cuántas veces cambie de plan después.
- **`PlansService.activateTrial()`**: activable en cualquier momento mientras el usuario esté en un plan gratuito (o sin suscripción). Crea una `Subscription` con `status: TRIAL`, `endAt`/`trialEnds` = +7 días — reutiliza el `SubscriptionsScheduler` ya existente (expira por `endAt`, no hizo falta un cron nuevo). Rechaza: cuenta que ya usó el trial, plan gratuito (no tiene sentido), o usuario con un plan pago ya activo.
- **`getMySubscription()`** ahora expone `trialAvailable` (calculado, no persistido) para que el frontend sepa cuándo mostrar el CTA.
- Endpoint: `POST /api/plans/trial/activate`.

**Feature Grants — activaciones temporales de módulos/funciones:**
- **Modelo `PlanFeatureRule`**: qué puede activar cada plan por autoservicio — `featureKey` (string libre: módulos como `"business_shield"`, límites como `"extra_branch_slot"`, consumibles como `"ai_credits_10"`), `durationDays`, `usageMode` (`SINGLE_USE | MULTI_USE | REACTIVATABLE`), `maxUses` (solo aplica a `MULTI_USE`).
- **Modelo `FeatureGrant`**: una activación concreta, con snapshot inmutable de la regla al momento de activar (mismo criterio que el snapshot de tasa de cambio en `Purchase`) — si la regla del plan cambia después, los grants ya emitidos no se alteran. Soporta activación por autoservicio (`SELF_SERVICE`, sigue una `PlanFeatureRule`) o manual (`ADMIN`, sin regla, para cortesías/soporte puntual).
- **`FeatureGrantsService.hasFeature()`**: consulta central que cualquier guard/servicio debe usar para saber "¿tiene esto activo ahora mismo?" — evalúa expiración y usos restantes al vuelo (expiración perezosa: si está vencido, lo marca `EXPIRED` en el momento de la consulta, no depende solo del cron).
- **`consumeUsage()`**: decrementa `usesRemaining` en `MULTI_USE`, marca `EXHAUSTED` al llegar a 0. No-op para `SINGLE_USE`/`REACTIVATABLE` (su "consumo" es la expiración misma, no un contador).
- Regla de reactivación: `SINGLE_USE` nunca se puede volver a activar aunque haya expirado (se busca cualquier grant histórico, no solo el activo); `REACTIVATABLE` sí, indefinidamente, una vez que el anterior expiró.
- `FeatureGrantsScheduler`: cron diario de higiene (mismo patrón que `SubscriptionsScheduler`) — no es la fuente de verdad de expiración, solo evita que el `status` guardado quede desactualizado si nadie consulta esa feature en particular.
- Endpoints: autoservicio `GET /feature-grants/mine`, `GET /feature-grants/available`, `POST /feature-grants/activate/:featureKey`, `GET /feature-grants/has/:featureKey`; admin `GET/POST /feature-grants/plans/:planId/rules`, `PUT/DELETE /feature-grants/rules/:id`, `POST /feature-grants/admin/grant`, `POST /feature-grants/admin/:id/revoke`.
- Migraciones `20260905035134_add_trial_used_at` y `20260905040348_add_feature_grants`.
- **Frontend**: CTA "Activar prueba gratis" en `my-plan.vue` (visible solo cuando `trialAvailable`, sobre el plan más popular disponible); panel "Funciones de tu plan" en el mismo sidebar, consumiendo `/feature-grants/available` — activa cada feature con un click y muestra su estado. `useFeatureGrants.ts` nuevo, `usePlans.ts` extendido con `trialAvailable`/`activateTrial()`.
- Tests: suite completa de `PlansService.activateTrial` (7 casos) y de `FeatureGrantsService` (19 casos — cubre los 3 modos de uso, expiración/agotamiento perezosos, reactivación permitida vs. rechazada, admin bypass).
- Validado end-to-end: trial activado sobre plan Pro (`endAt` = +7 días exacto, `enabledModules` con `purchases/suppliers/accounts` incluidos), regla `REACTIVATABLE` de 3 días activada y rechazo correcto de doble-activación, regla `MULTI_USE` con `usesRemaining` inicializado correctamente.

### Added — Business Shield, Fase 2f: Cuentas por Cobrar/Pagar + navegación (2026-09-05)

Cuarto módulo del roadmap "WorkPlace Business Shield" (sección 11 del audit estratégico): detectar cuándo vender fiado en un contexto de inflación destruye valor, sin imponer decisiones — solo mostrar el riesgo real.

- **Modelos `AccountReceivable`/`AccountPayable`** (`domains/money/accounts`): dinero que el comercio tiene que cobrar (venta fiado, vinculada opcionalmente a `Customer`/`Order`) o pagar (compra a crédito, vinculada opcionalmente a `Supplier`/`Purchase`). Mismo criterio de snapshot inmutable de tasa de cambio que `Purchase`/`SupplierQuote`. Deliberadamente separado de `Order.paymentStatus` (que es operativo, "¿ya procesé el pago?") — esto es crédito explícito con vencimiento y riesgo de poder adquisitivo.
- **`AccountReceivablesService.getReplacementRisk()`**: compara la tasa de cambio de la moneda original al momento de la venta contra la tasa actual. Valida el ejemplo exacto del audit: vendió 4000 VES fiado a tasa 40 (=$100 USD), la tasa subió a 50 antes de cobrar → cobrar hoy esos mismos 4000 VES equivale a solo $80 USD, una pérdida de $20 de poder de reposición por el retraso.
- Endpoints: `GET/POST /api/accounts/receivables`, `GET/POST /api/accounts/payables`, `PATCH .../:id/paid`, `DELETE .../:id`, `GET /api/accounts/receivables/:id/replacement-risk`. Permisos nuevos `accounts:view/create/edit/delete`.
- Migración `20260905030345_add_accounts_receivable_payable`.
- **Frontend**: página completa `/accounts` con tabs Por Cobrar/Por Pagar, `useAccounts.ts`, `ReceivablesList.vue` (con el riesgo de reposición expandible por fila) y `PayablesList.vue`, `ReceivableModal.vue`/`PayableModal.vue`.
- Tests: suite completa de `AccountReceivablesService` (incluye el ejemplo del audit con devaluación y el caso de apreciación de moneda) y `AccountPayablesService`.
- Validado end-to-end: cuenta creada en VES a tasa 40, tasa subida a 50 por fuera, `replacement-risk` devuelve exactamente `valueLossUsd: 20` y `rateChangePct: 25`.

**Páginas de listado nuevas + navegación real** (`/purchases`, `/suppliers`, además de `/accounts`): hasta esta fase, Purchases y Suppliers solo eran accesibles desde dentro del modal de un producto — no tenían entrada en el sidebar ni página propia. Se agregaron ambas páginas y las 3 entradas de navegación en la sección "Operaciones".

- **Hallazgo al conectar la navegación**: los módulos nuevos no aparecían en el sidebar aunque el usuario tuviera el permiso — el motivo real era el doble techo `plan ∩ categoría` (`Plan.enabledModules` ∩ `UserCategory.allowedModules`) que decide qué módulos ve cada comercio, independiente de los permisos RBAC. Se agregó `purchases`/`suppliers`/`accounts` a las categorías de comercio físico ("Comida", "Comercio") y a los planes "Pro"/"Enterprise" — Business Shield queda como feature de planes pagos medios/altos, no en "Gratis"/"Básico" (decisión de producto, coherente con la sección K del audit sobre cómo monetizar esto).

### Changed

- `PurchasesService.create()` ahora incluye `product` en la respuesta (antes solo incluía `supplier`) — necesario para que la página `/purchases` muestre el nombre del producto en una compra recién creada sin esperar un refresh.

### Added — Business Shield, Fase 2e: Price Guard (2026-09-05)

Tercer módulo del roadmap "WorkPlace Business Shield" (sección 6 del audit estratégico): calcula el precio mínimo recomendado para no perder margen frente al costo de reposición real, y simula el impacto de una devaluación antes de que ocurra.

- **`CommerceSettings.targetMarginPct`/`minMarginPct`** (defaults 30%/15%): margen objetivo (informativo) y mínimo (usado en el cálculo) por defecto para todo el comercio. **`Product.minMarginPct`** (nullable): override por producto, gana sobre el default del comercio si está seteado.
- **`PriceGuardService.getMinPrice()`**: precio mínimo = costo de reposición efectivo / (1 - margen mínimo). Usa el promedio de compras recientes si existen (`PurchasesService.getReplacementCost`), si no cae al costo histórico cargado a mano. Valida el ejemplo exacto del audit: costo $13, margen mínimo 20% → precio mínimo $16.25.
- **`PriceGuardService.simulatePriceChange()`**: "¿qué pasa si el tipo de cambio sube X%?" — aplica el incremento sobre el costo de reposición efectivo sin tocar ningún dato real, devuelve el nuevo costo, el nuevo precio mínimo, y el margen resultante con el precio ACTUAL (para detectar si ese precio pasaría a vender a pérdida).
- Endpoints: `GET /api/price-guard/:productId/min-price`, `POST /api/price-guard/:productId/simulate`. Settings: `PATCH /api/settings/price-guard`.
- Migración `20260905024405_add_price_guard_margins`.
- **Frontend**: `usePriceGuard.ts`, precio mínimo recomendado + simulador inline integrados en `ReplacementCostCard.vue` (con aviso en rojo si el precio actual está por debajo del mínimo), `PriceGuardSettingsCard.vue` en la página de Settings — visible para cualquier comercio (no restringido a la categoría "Comida" como Operaciones/Pagos, porque Price Guard aplica a cualquier negocio con inventario).
- Tests: suite completa de `PriceGuardService` (ejemplo del audit exacto, fallback a margen default del comercio, simulación de incremento de costo, cálculo de margen resultante).
- Validado end-to-end: compra registrada a $13 con margen mínimo 20% → precio mínimo $16.25 y detecta que el precio actual ($14) está por debajo; simulación de +10% en el costo → margen resultante -2.1% (venta a pérdida detectada antes de que ocurra).

### Added — Business Shield, Fase 2d: Supplier Intelligence (2026-09-05)

Segundo módulo del roadmap "WorkPlace Business Shield": antes de esto, `Supplier` existía como modelo en la base de datos pero sin service, controller ni pantalla — ningún comerciante podía cargar proveedores. Sin proveedores comparables, la sección 12 del audit estratégico (Supplier Intelligence) no tenía dónde apoyarse.

- **Backend**: CRUD completo de `Supplier` (`SuppliersService`/`SuppliersController`). Modelo nuevo `SupplierQuote` — precio *ofertado* por un proveedor para un producto, distinto de `Purchase` (lo que ya se compró): permite comparar proveedores antes de comprarles, no solo después. Mismo criterio de snapshot inmutable de tasa de cambio que `Purchase`.
- **`SuppliersService.compareForProduct()`**: compara la última cotización de cada proveedor para un producto, ordenadas por precio, con variación % respecto a la cotización anterior del mismo proveedor en los últimos 30 días. Valida el ejemplo exacto del brief original: proveedor más barato pero con mayor tiempo de entrega queda visible en la misma respuesta.
- **`ExchangeRatesService.resolveRateToUsd()`**: extraído como método compartido (antes esta lógica de conversión con snapshot vivía solo dentro de `PurchasesService`) — evita duplicar la resolución de moneda→tasa USD en cada módulo nuevo que registre montos en moneda extranjera.
- Endpoints nuevos: `GET/POST /api/suppliers`, `GET/PUT/DELETE /api/suppliers/:id`, `POST/GET /api/suppliers/:id/quotes`, `GET /api/suppliers/compare/:productId`. Los permisos `suppliers:view/create/edit/delete` ya existían huérfanos en el seed desde antes — ahora tienen endpoints reales detrás.
- Migración `20260905022607_add_supplier_quote`.
- **Frontend**: `useSuppliers.ts`, `SupplierModal.vue` (CRUD de proveedores con formulario embebido, mismo patrón que `ExpenseCategoryModal.vue`), `SupplierQuoteModal.vue` (cargar una cotización sin haber comprado todavía), selector de proveedor opcional agregado a `PurchaseModal.vue`, comparación de cotizaciones (proveedor más barato resaltado, variación de precio) integrada en `ReplacementCostCard.vue`.
- Tests: suite completa de `SuppliersService` (CRUD scoped por comercio, conversión de moneda en cotizaciones, ordenamiento por precio, cálculo de variación %, caso sin cotización previa que comparar).
- Validado end-to-end contra el backend real: dos proveedores cotizando el mismo producto ($10/6 días vs. $9.60/2 días) → comparación correcta con el más barato marcado.

### Added — Business Shield, Fase 2a: Purchases + costo de reposición (2026-09-04)

Primer paso del roadmap "WorkPlace Business Shield" (ver audit estratégico de esta fecha): sin un registro real de compras a proveedores, no había forma de distinguir el costo histórico de un producto de lo que realmente costaría reponerlo hoy — condición necesaria para Price Guard, Purchasing Power y cualquier alerta de margen en un contexto de inflación/devaluación.

- **Backend**: modelo `Purchase` (Prisma) — producto, proveedor (opcional), cantidad, costo unitario, moneda, y snapshot inmutable de la tasa de cambio aplicada (`exchangeRateValue`, `exchangeRateSource`) + costo convertido a USD (`unitCostUsd`). El snapshot es deliberado: la tasa cambia después, el historial de la compra no debe recalcularse retroactivamente.
- **`PurchasesService`**: CRUD de compras (`create`, `findAll`, `remove`) + `getReplacementCost(productId, commerceId)`, que compara margen histórico (`Product.cost`) vs. margen de reposición (última compra / promedio de las últimas 5 compras registradas).
- Multimoneda: USD como moneda base (tasa=1 implícita), cualquier otra moneda resuelve la tasa vía `ExchangeRatesService.findByCode()` ya existente — reutiliza el sistema de tasas de cambio (con historial y auto-sync BCV) que ya estaba construido.
- Endpoints nuevos: `POST/GET /api/purchases`, `GET /api/purchases/replacement-cost/:productId`, `DELETE /api/purchases/:id`. Permisos nuevos: `purchases:view`, `purchases:create`, `purchases:delete`.
- Migración `20260904213503_add_purchase`.
- Tests: suite completa de `PurchasesService` (creación en USD y en moneda extranjera con conversión, validación de pertenencia de producto/proveedor al comercio, cálculo de costo de reposición con y sin historial de compras).
- Validado end-to-end contra el backend real corriendo en Docker (`docker-compose.hybrid.yml`): compra en USD y en VES con tasa 40, conversión correcta a `unitCostUsd`, cálculo de margen histórico (33.3%) vs. margen de reposición (13.3%) coincide con el ejemplo del audit estratégico.

### Fixed — RBAC: `ProfilePermission` sin poblar desde la fusión de roles (2026-09-04)

Encontrado al aplicar los permisos nuevos de `purchases:*`: `prisma/seed.js` seguía usando `roles = ['SUPERADMIN', 'ADMIN', 'COMMERCE', 'FREELANCER', 'NORMAL']`, valores que dejaron de existir en el enum `Role` real desde que `COMMERCE`+`FREELANCER` se fusionaron en `PROFESIONAL` (2026-08-25/29) — el seed fallaba al correr.

Al corregir eso se encontró un problema más profundo: `seed.js` **nunca** escribió en la tabla `ProfilePermission` (la que debería distinguir comercio de freelancer/service-provider dentro de `Role.PROFESIONAL`). Efecto real: `getActiveProfilePermissions()` devolvía siempre `[]`, así que todo usuario `PROFESIONAL` tenía exactamente el mismo set de permisos — la unión completa de lo que antes eran los roles `COMMERCE` y `FREELANCER` por separado —, sin importar si había activado un perfil de comercio o de profesional independiente. Un freelancer podía, en teoría, tener acceso a endpoints de `menu`/`inventory`/`cash` que nunca debería ver.

- `ROLE_DEFAULTS.PROFESIONAL` ahora es la unión explícita de `BUSINESS_PROFILE_KEYS` (ex `COMMERCE_KEYS`) + `FREELANCER_KEYS` — sigue siendo correcto a nivel de rol (RBAC = nivel de acceso, no tipo de negocio).
- Nueva función `seedProfilePermissions()`, llamada desde `main()`: puebla `ProfilePermission` con la distinción fina real — `BUSINESS` (69 permisos, el set completo de comercio), `PROFESSIONAL/FREELANCER` y `PROFESSIONAL/SERVICE_PROVIDER` (23 permisos cada uno, el set reducido de servicios).
- Verificado corriendo el seed contra la base de datos real: los conteos de permisos por rol/perfil coinciden con lo esperado y los 598 tests backend siguen pasando.

### Added — Business Shield, Fase 2b/2c: UI de compras + primera alerta del Alert Engine (2026-09-04)

- **Frontend**: `usePurchases.ts` (composable, mismo patrón que `useExpenses.ts`), `ReplacementCostCard.vue` (widget que muestra margen histórico vs. margen de reposición, con aviso visual si la caída supera 5 puntos porcentuales) integrado en `ProductModal.vue` — solo visible al editar un producto existente. `PurchaseModal.vue`: formulario compacto para registrar una compra (cantidad, costo unitario, moneda USD o la moneda por defecto del comercio, notas), reutiliza `useDefaultRate()` ya existente para mostrar el equivalente en USD sin depender del endpoint `/exchange-rates` (que requiere permiso de admin).
- **Backend — primera alerta real del Alert Engine (`MARGIN_DROP`)**: `PurchasesService.create()` ahora recalcula el costo de reposición después de registrar una compra y, si el margen de reposición cae 5 puntos porcentuales o más por debajo del margen histórico, dispara `NotificationsService.notifyMarginDrop()` sobre el canal de notificaciones (WebSocket) ya existente — sin motor de reglas genérico todavía, umbral fijo en código a propósito (ver sección 21 del audit estratégico: validar valor real antes de generalizar). Falla de notificación no bloquea el registro de la compra (fire-and-forget con `.catch()`).
- Validado end-to-end: compra con erosión de margen menor al umbral no genera notificación; compra que hace caer el margen de 33.3% a 22.7% (promedio de 2 compras) sí genera la notificación con el mensaje explicando qué pasa, por qué y el riesgo — sin prescribir una acción, tal como pide la sección 11 del audit ("no imponer decisiones, mostrar riesgo/costo/exposición/recomendación").
- Tests nuevos en `purchases.service.test.ts`: dispara la alerta cuando corresponde, no la dispara si el margen apenas se mueve, y una notificación fallida no rompe la creación de la compra.

### Changed

- `WORKPLACE_STATUS_FEEDBACK.md` actualizado: sección 5.1 nueva (Purchases + UI + alerta), sección 7 con el hallazgo de RBAC y la advertencia de `Float` vs `Decimal` en campos monetarios (71 campos, cero `Decimal` en todo el schema), conteo de tests actualizado (453 → 602).

---

## Convenciones de este archivo

- Cada entrada de `[Unreleased]` describe una unidad de trabajo real, no un commit individual — agrupa varios commits relacionados cuando corresponde.
- Se prioriza explicar **por qué** se hizo un cambio y qué problema resolvía, no solo qué archivos cambiaron (eso ya lo muestra `git log`/`git diff`).
- Hallazgos de deuda técnica o bugs preexistentes encontrados de paso (no causados por el cambio en curso) se documentan bajo `Fixed` o se anotan en `WORKPLACE_STATUS_FEEDBACK.md` sección 7 si quedan pendientes.
