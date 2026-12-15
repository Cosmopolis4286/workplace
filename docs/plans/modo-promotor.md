# Modo promotor (Casacoima, Fase 2)

Decisiones aprobadas: consentimiento por código al teléfono del dueño o aceptación en su cuenta; el promotor puede crear comercios sin cuenta (el dueño los reclama después); promotores voluntarios, con atribución lista para reconocerlos cuando llegue la monetización.

## Reglas
- El promotor actúa **en nombre** del dueño, nunca como el dueño. Cada acción queda en `AuditLog` (`module = "promoter"`, resumen `[PROMOTER_ACTION]`, con promotor, comercio, dueño, antes/después).
- Un admin designa al promotor (`PromoterProfile`, con localidad). No es un rol y no abre módulos.
- Sin dinero, sin credenciales del dueño, sin aprobar identidad ni confirmar su teléfono, sin aceptar pedidos.
- Vínculo (`PromoterLink`): PENDING → ACTIVE solo con consentimiento; vence a los 90 días; revocable por dueño, promotor o admin. Suspender al promotor cierra todos sus vínculos. Máximo 30 comercios simultáneos.
- Comercio sin cuenta: se crea un usuario `pendingClaim` sin credenciales utilizables. Recibir y dictar el código desde su teléfono es lo que confirma ese número.

## Atribución para la monetización futura
- `Commerce.createdByPromoterId`: quién dio de alta el comercio (inmutable).
- `PromoterLink.consentedAt/consentMethod`: cuándo y cómo autorizó el dueño.
- `AuditLog`: actividad medible por promotor. No hay cálculo de pagos todavía.

## Entrega
1. (hecho) Migración, designación, vínculos con consentimiento, `assertActiveLink` y `recordAction`.
2. (hecho) Panel del promotor y edición de catálogo atribuida.
3. (hecho) Reclamo de la cuenta por el dueño; línea de tiempo y reversión para el dueño.
4. Pendiente: vista de administrador (designar desde la UI, filtros por promotor y localidad, alertas de abuso).
