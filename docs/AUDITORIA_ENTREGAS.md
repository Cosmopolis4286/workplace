# Auditoría de entregas y repartidores (2026-12-26)

Alcance: `backend/src/domains/operations/delivery/**`, avisos
(`notifications.service.ts`) y las pantallas `delivery.vue`, `my-deliveries.vue`,
`delivery-tracking`. Leído el código; no probado con un repartidor real.

## Lo que ya está bien
- Estados con compuerta atómica (`updateMany` por estado leído): no se entrega dos veces.
- Prueba de entrega con código de 4 dígitos, limitada a 12 intentos / 10 min por entrega; el repartidor nunca lo ve.
- Entregas cerradas no se reabren; el repartidor solo avanza hacia adelante; KYC o gracia para recibir entregas.
- Seguimiento en vivo acotado a estados activos, con ruta cacheada y GPS filtrado.
- Cobro registrado (`amountCollected`, `collectedMethod`) y motivo de falla obligatorio.

## Hallazgos corregidos en este PR
| # | Gravedad | Hallazgo |
|---|---|---|
| 1 | Alta | **El cliente nunca recibía avisos de su entrega.** `notifyCustomerDeliveryStatus` llamaba a `create()` (que espera el id de un *comercio*) con el id de un *usuario*: la FK fallaba y el `.catch(() => null)` se tragaba el error. Los tests lo simulaban con un mock y no lo veían. Ahora usa `createForUser`. |
| 2 | Alta | **El repartidor no se enteraba de una entrega nueva** (ni de que se la quitaban). No existía ningún aviso a su cuenta; solo veía algo si abría «Mis entregas». Nuevo aviso con enlace a `/my-deliveries`. |
| 3 | Media | **Crear/asignar no avisaba al cliente.** El mensaje «ya tiene repartidor, ten a mano tu código» existía, pero solo salía por `applyStatus`, que nunca pasa por «asignada». |
| 4 | Media | **Reasignar al mismo repartidor devolvía una entrega «en camino» a «asignada»** y reiniciaba su seguimiento. Ahora no hace nada. |
| 5 | Media | **Asignar no tenía compuerta atómica**: una petición simultánea podía pisar un cambio de estado. Ahora responde 409 si la entrega cambió. |
| 6 | Media | **Las estadísticas de «hoy» y los filtros por fecha usaban el día del servidor (UTC).** En Caracas el «hoy» cambiaba a las 8 pm. Ahora usan el día de Caracas (`caracas-date.util`). |

## Pendiente (no incluido; propuesto en este orden)
1. ~~**Pedido del catálogo → entrega.**~~ Hecho en #337. Los pedidos `HOME_DELIVERY` (con zona y costo) no crean una `Delivery`: el comercio reescribe número, dirección, teléfono y total a mano. No hay vínculo (`orderId`) para saber qué entrega es de qué pedido.
2. ~~**Rendición de cuentas del repartidor.**~~ Hecho (efectivo por rendir, cierre con diferencia y motivo, historial). Falta calcular lo que gana el repartidor (`deliveryFee`): depende de cómo le pague cada comercio.
3. **Despacho.** Una entrega PENDIENTE solo la asigna el comercio a mano; el repartidor no puede tomarla ni se sugiere el más cercano/libre.
4. **Entregas atrasadas.** `estimatedTime` existe pero nada avisa si una entrega lleva demasiado en «asignada» o «en camino».
5. **Historial y ganancias del repartidor.** «Mis entregas» solo muestra las activas.
6. **El comercio puede marcar «entregado» sin código ni monto** y sin que quede rastro de por qué; conviene exigir motivo o dejarlo auditado.
7. **Foto de prueba de entrega** y mensajes de «llego en X min» automáticos.
