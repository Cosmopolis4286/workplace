-- Cambio de plan programado: bajar a un plan gratuito cuando vence el plan de pago vigente.
ALTER TYPE "SubscriptionStatus" ADD VALUE 'SCHEDULED';
