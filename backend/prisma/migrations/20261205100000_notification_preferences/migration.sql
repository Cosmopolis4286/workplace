-- Preferencias de avisos por canal (push, correo, Telegram) y tipos silenciados.
ALTER TABLE "profile_settings" ADD COLUMN "notificationPrefs" JSONB NOT NULL DEFAULT '{}';
