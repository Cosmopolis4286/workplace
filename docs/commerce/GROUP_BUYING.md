# Compra Agrupada (group-buying)

Los comercios unen volumen en una campaña con tramos de precio por cantidad. Al cerrarla, la plataforma cobra su comisión al organizador (`FEE-GB-<id>`, idempotente).

## Control de administración

**Nota importante: la administración decide quién usa este módulo. Nada está abierto por defecto.**

1. **Interruptor global** (`PlatformSetting groupBuying.enabled`, **apagado por defecto**). Lo cambian ADMIN y SUPERADMIN desde `/group-buying-admin` o `PATCH /admin/group-buying/module`. Exige un motivo de 10 a 500 caracteres y queda auditado.
   - Apagado: nadie crea campañas, se compromete ni solicita acceso.
   - Apagado: cerrar, cancelar y cumplir campañas existentes sigue funcionando, para no dejar dinero a medias.
2. **Acceso por comercio** (`GroupBuyingAccess.level`):

   | Nivel | Puede |
   |---|---|
   | `NONE` (por defecto) | Solo ver su estado y pedir acceso |
   | `PARTICIPANT` | Ver campañas abiertas y comprometerse |
   | `ORGANIZER` | Lo anterior y crear campañas |

   - El comercio pide acceso en `/group-buying` (`POST /group-buying/access/request`).
   - La administración aprueba, rechaza o revoca con motivo obligatorio (`PUT /admin/group-buying/access/:commerceId`).
   - El comercio recibe una notificación con la decisión.
   - **Revocar (`NONE`)** cancela sus compromisos activos en campañas abiertas.
3. **Moderación:** la administración puede cancelar cualquier campaña abierta con motivo (`POST /admin/group-buying/campaigns/:id/cancel`). Se avisa a los comprometidos y queda auditado.

El acceso se aplica con `GroupBuyingAccessGuard` (`@RequireGroupBuyingLevel(...)`), además de `ModuleAccessGuard('purchases')` y el permiso `purchases:view`.

## Límites y protecciones

- Plazo máximo de una campaña: 90 días.
- Máximo 5 campañas abiertas por organizador.
- Precios de tramo: de 0,0001 a 1.000.000, hasta 4 decimales.
- Cerrar sin compromisos se rechaza: hay que cancelar la campaña.
- Compromisos y cierres concurrentes serializados. Un compromiso no entra en una campaña que se está cerrando.
- Cada comercio ve solo su propio compromiso. El organizador ve el total y el número de comercios, no las cantidades de los demás.
- Las campañas abiertas que superan su plazo en más de 7 días se cancelan solas (cron diario, 3:00).

## Migración y despliegue

- La migración `20261208120000_group_buying_access` da acceso a quienes ya usaban el módulo: `ORGANIZER` a quien organizó campañas y `PARTICIPANT` a quien se comprometió.
- El interruptor global **arranca apagado** en producción: un administrador debe activarlo.
- El seed demo lo activa solo si nadie decidió antes, y da acceso a `commerce@demo.com` (organizador) y a `bodega@` y `comidarapida@` (participantes).
