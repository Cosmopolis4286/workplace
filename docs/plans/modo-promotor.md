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
4. (hecho) Vista de administrador: designar por correo, suspender, actividad filtrable y alertas de uso inusual.

## Prueba de campo del SMS (antes de salir con promotores)

El código de consentimiento solo llega si el proveedor (Messangi) está activo; el entorno de desarrollo no puede demostrar la entrega real. Orden recomendado:

1. En **Promotores** (admin), revisar el aviso de estado: debe decir «El SMS de consentimiento está activo». Si dice que no, activar `MESSANGI_SMS_ENABLED`, `MESSANGI_API_KEY` y `MESSANGI_SMS_FROM`.
2. Pulsar **Enviar SMS de prueba a mi teléfono** (máximo 3 por hora). Si no llega en unos minutos, la entrega falla: no seguir.
3. Con un promotor y un negocio real: crear el comercio, comprobar que el dueño recibe el código, confirmarlo y revisar que aparece en la actividad.
4. Probar el reclamo: el dueño abre `/reclamar`, recibe un segundo código, fija correo y contraseña, inicia sesión y ve Mi tienda y Ventas del día.
5. Sin proveedor activo, el dueño que ya tiene cuenta puede autorizar aceptando dentro de la app; el que no la tiene no puede autorizar hasta que haya SMS.

Al reclamar, la cuenta recibe rol de negocio, billetera y perfiles Cliente y Negocio (igual que un negocio que se registra solo).
