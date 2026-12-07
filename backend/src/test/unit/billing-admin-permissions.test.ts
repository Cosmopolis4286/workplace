/**
 * Cobros y pagos (/billing-admin): lectura y cada escritura son permisos
 * distintos. Este contrato fija qué permiso exige cada endpoint de admin y
 * qué trae cada rol por defecto.
 */
import 'reflect-metadata';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { SellerBillingController } from '../../domains/money/seller-billing/seller-billing.controller';
import { EscrowFundingController } from '../../domains/money/escrow-funding/escrow-funding.controller';
import { WalletWithdrawalsController } from '../../domains/money/wallet-withdrawals/wallet-withdrawals.controller';
import { WebhookEventsAdminController } from '../../domains/money/payments/webhook-events-admin.controller';
import { UsageCreditsController } from '../../domains/money/usage-credits/usage-credits.controller';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const defaults = require('../../../prisma/permission-defaults.js');
const { ROLE_DEFAULTS, PERMISSIONS } = defaults;

const V = 'billing_admin:view';
const C = 'billing_admin:confirm_payments';
const W = 'billing_admin:pay_withdrawals';
const A = 'billing_admin:manage_accounts';

const expected: [any, string, string][] = [
  [SellerBillingController, 'statements', V],
  [WebhookEventsAdminController, 'list', V],
  [SellerBillingController, 'payments', V],
  [SellerBillingController, 'confirm', C],
  [SellerBillingController, 'reject', C],
  [SellerBillingController, 'collectionAccounts', V],
  [SellerBillingController, 'createCollectionAccount', A],
  [SellerBillingController, 'setCollectionAccountActive', A],
  [SellerBillingController, 'removeCollectionAccount', A],
  [EscrowFundingController, 'list', V],
  [EscrowFundingController, 'confirm', C],
  [EscrowFundingController, 'reject', C],
  [WalletWithdrawalsController, 'list', V],
  [WalletWithdrawalsController, 'markPaid', W],
  [WalletWithdrawalsController, 'reject', W],
  [UsageCreditsController, 'list', V],
  [UsageCreditsController, 'confirm', C],
  [UsageCreditsController, 'reject', C],
];

describe('permisos de Cobros y pagos', () => {
  it.each(expected)('%p.%s exige %s', (ctrl, handler, key) => {
    const fn = ctrl.prototype[handler];
    expect(Reflect.getMetadata(PERMISSION_KEY, fn)).toBe(key);
    // El rol solo abre la puerta al equipo; el permiso decide la acción.
    expect(Reflect.getMetadata(ROLES_KEY, fn)).toEqual(
      expect.arrayContaining(['SUPERADMIN', 'ADMIN'])
    );
  });

  it('los permisos existen en el catálogo', () => {
    const keys = PERMISSIONS.map((p: { key: string }) => p.key);
    for (const k of [V, C, W, A]) expect(keys).toContain(k);
  });

  it('SUPERADMIN trae todos; ADMIN solo la lectura', () => {
    for (const k of [V, C, W, A]) expect(ROLE_DEFAULTS.SUPERADMIN).toContain(k);
    expect(ROLE_DEFAULTS.ADMIN).toContain(V);
    for (const k of [C, W, A]) expect(ROLE_DEFAULTS.ADMIN).not.toContain(k);
  });

  it('los roles no administrativos no traen ninguno', () => {
    for (const role of ['PROFESIONAL', 'NORMAL']) {
      for (const k of [V, C, W, A]) {
        expect(ROLE_DEFAULTS[role]).not.toContain(k);
      }
    }
  });
});
