/**
 * Contrato público de PlatformSettingsService para otros dominios que solo
 * necesitan leer o cambiar el interruptor de Compra Agrupada.
 */
export interface PlatformSettingsFacade {
  isGroupBuyingEnabled(): Promise<boolean>;
  setGroupBuyingEnabled(
    enabled: boolean,
    adminId: string,
    reason: string
  ): Promise<unknown>;
}

export const PLATFORM_SETTINGS_FACADE = Symbol('PLATFORM_SETTINGS_FACADE');
