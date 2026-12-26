# Documentación de WorkPlace

Punto de entrada a los documentos del repositorio. El resumen del proyecto y cómo arrancarlo está en el [`README.md`](../README.md) de la raíz.

## Producto y piloto de Casacoima
| Documento | Qué es |
|-----------|--------|
| [`plans/red-economica-casacoima.md`](./plans/red-economica-casacoima.md) | Plan por fases y estado de cada una (**el que manda**) |
| [`strategy/RED_ECONOMICA_CASACOIMA.md`](./strategy/RED_ECONOMICA_CASACOIMA.md) | Estrategia: posicionamiento, confianza, monetización por etapas y métricas |
| [`plans/modo-promotor.md`](./plans/modo-promotor.md) | Reglas del modo promotor |
| [`../AUDITORIA_LANZAMIENTO_CASACOIMA.md`](../AUDITORIA_LANZAMIENTO_CASACOIMA.md) | Investigación del contexto local (conectividad, pagos, WhatsApp/Telegram) y refuerzos previos al piloto |
| [`../WORKPLACE_VISION.md`](../WORKPLACE_VISION.md) | Visión del ecosistema |

## Arquitectura, identidad y seguridad
| Documento | Qué es |
|-----------|--------|
| [`architecture/authentication-and-authorization.md`](./architecture/authentication-and-authorization.md) | Autenticación, tokens, sesiones, RBAC |
| [`architecture/rbac-audit-and-tenant-scope.md`](./architecture/rbac-audit-and-tenant-scope.md) | Auditoría de permisos y alcance por comercio |
| [`../IDENTITY_ARCHITECTURE_PLAN.md`](../IDENTITY_ARCHITECTURE_PLAN.md) | Identidad, perfiles y taxonomía |
| [`identity/POLITICA_KYC_PROGRESIVO_VENEZUELA.md`](./identity/POLITICA_KYC_PROGRESIVO_VENEZUELA.md) · [`identity/KYC_POLICY_ADMIN_PHASE.md`](./identity/KYC_POLICY_ADMIN_PHASE.md) | Política de KYC progresivo y su configuración |
| [`identity/VERIFICACION_TELEFONICA_MESSANGI.md`](./identity/VERIFICACION_TELEFONICA_MESSANGI.md) | Verificación telefónica por SMS |
| [`security/`](./security) · [`../SECURITY.md`](../SECURITY.md) | Auditorías de seguridad (nov. 2026) y política de reporte |

## Dinero y comercio
| Documento | Qué es |
|-----------|--------|
| [`payments/`](./payments) | Base de pagos externos y resolvedores de fuente de pago |
| [`MARKETPLACE_CREDIT_MONETIZATION_REVIEW.md`](./MARKETPLACE_CREDIT_MONETIZATION_REVIEW.md) · [`legal/CREDITOS_DE_USO_BORRADOR.md`](./legal/CREDITOS_DE_USO_BORRADOR.md) | Monetización por créditos de uso (borrador legal incluido) |
| [`commerce/`](./commerce) | Compra agrupada y consultas preliminares de servicios |
| [`AUDITORIA_ENTREGAS.md`](./AUDITORIA_ENTREGAS.md) | Auditoría de entregas y repartidores |

## Operación, despliegue y calidad
| Documento | Qué es |
|-----------|--------|
| [`DEPLOY.md`](./DEPLOY.md) | Despliegue por GitHub Actions y recursos del servidor |
| [`VARIABLES_DE_ENTORNO.md`](./VARIABLES_DE_ENTORNO.md) | Cómo se definen y validan las variables |
| [`../.github/workflows/README.md`](../.github/workflows/README.md) | Pipelines de CI/CD |
| [`../backend/docs/TESTING.md`](../backend/docs/TESTING.md) | Pruebas del backend |
| [`../scripts/monitoring/DOCKER_MONITOR.md`](../scripts/monitoring/DOCKER_MONITOR.md) · [`../scripts/security/README.md`](../scripts/security/README.md) | Monitoreo y seguridad del servidor |
| [`../V1_LAUNCH_READINESS.md`](../V1_LAUNCH_READINESS.md) | Checklist de infraestructura y seguridad antes de producción |

## App móvil
[`../frontend/docs/CAPACITOR_APK_BUILD.md`](../frontend/docs/CAPACITOR_APK_BUILD.md) (Android) · [`../frontend/docs/CAPACITOR_IOS_BUILD.md`](../frontend/docs/CAPACITOR_IOS_BUILD.md) · [`../frontend/docs/PUSH_NOTIFICATIONS.md`](../frontend/docs/PUSH_NOTIFICATIONS.md)

## Auditorías puntuales (fotografías con fecha)
Describen el estado en la fecha indicada, no necesariamente el de hoy: [`../AUTH_FLOW_AUDIT.md`](../AUTH_FLOW_AUDIT.md) (ago. 2026), [`../AUDITORIA_COMERCIO_CLIENTE.md`](../AUDITORIA_COMERCIO_CLIENTE.md) (nov.), [`../AUDITORIA_ROLES_MODULOS.md`](../AUDITORIA_ROLES_MODULOS.md) (nov.), [`../FRONTEND_AUDIT.md`](../FRONTEND_AUDIT.md), [`../FRONTEND_COMPONENTS.md`](../FRONTEND_COMPONENTS.md) (inventario de composables).

## Historial
[`../CHANGELOG.md`](../CHANGELOG.md): todo cambio relevante, lo más nuevo primero, bajo `## [Unreleased]` hasta publicar versión.
