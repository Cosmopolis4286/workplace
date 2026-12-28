-- El rol NORMAL (cliente sin perfil de negocio) traía permisos que son de quien
-- vende o contrata personal: publicar/editar/borrar vacantes, ver Oportunidades
-- y gestionar pedidos de un comercio. Esos permisos llegan con el perfil de
-- negocio o profesional (profile_permissions), así que no se pierde nada al
-- activarlo. La API ya los bloqueaba por módulo y comercio; esto deja la matriz
-- coherente con lo que el cliente realmente puede hacer.
--
-- jobs:view se queda (sirve para postularse). Solo toca las claves listadas:
-- cualquier otro ajuste hecho desde la matriz de permisos se conserva, y los
-- overrides individuales (user_permissions) no se tocan. En una base sin
-- permisos sembrados no afecta filas y el seed crea la matriz ya con los
-- defaults nuevos.
UPDATE "role_permissions" rp
SET "granted" = false, "updatedAt" = NOW(), "updatedBy" = 'migration:cliente_sin_permisos_de_negocio'
FROM "permissions" p
WHERE rp."permissionId" = p."id"
  AND rp."role" = 'NORMAL'
  AND rp."granted" = true
  AND p."key" IN (
    'jobs:create', 'jobs:edit', 'jobs:delete',
    'opportunities:view',
    'orders:view'
  );
