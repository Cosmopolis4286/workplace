-- Solicitudes de un usuario para que un administrador le active un módulo que
-- su plan o su rubro no incluyen. Una fila por usuario y módulo; volver a
-- pedirlo (tras unos días) actualiza la fecha y avisa de nuevo.
CREATE TABLE "module_requests" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "module_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "module_requests_userId_module_key" ON "module_requests"("userId", "module");
CREATE INDEX "module_requests_requestedAt_idx" ON "module_requests"("requestedAt");

ALTER TABLE "module_requests" ADD CONSTRAINT "module_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
