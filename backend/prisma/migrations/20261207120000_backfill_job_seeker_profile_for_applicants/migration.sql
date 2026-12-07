-- Postularse a un empleo ahora exige el perfil de Candidato de empleo
-- (JobsService.createApplication). Quien ya se postuló antes, sin ese perfil,
-- lo recibe aquí para no quedar bloqueado en su historial.
--
-- Solo se crea para quien no tiene NINGUNA fila JOB_SEEKER: una desactivada por
-- el propio usuario o suspendida por un admin se respeta (el usuario puede
-- reactivar la suya; una suspensión de admin no se revierte desde una migración).
INSERT INTO "user_profiles" ("id", "userId", "type", "status", "createdAt", "updatedAt")
SELECT gen_random_uuid(), a."applicantId", 'JOB_SEEKER', 'ACTIVE', NOW(), NOW()
FROM (SELECT DISTINCT "applicantId" FROM "job_applications") a
WHERE NOT EXISTS (
  SELECT 1 FROM "user_profiles" p
  WHERE p."userId" = a."applicantId" AND p."type" = 'JOB_SEEKER'
);
