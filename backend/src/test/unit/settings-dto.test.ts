import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  UpdateCommerceInfoDto,
  UpdateOperationSettingsDto,
  UpdatePaymentSettingsDto,
  UpdateBusinessNameDto,
} from '../../domains/platform/settings/dto/update-settings.dto';

async function errorsOf<T extends object>(cls: new () => T, body: object) {
  const errors = await validate(plainToInstance(cls, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((e) => e.property);
}

describe('DTOs de "Mi negocio"', () => {
  it('acepta el formulario completo tal como lo envía la pantalla (con vacíos)', async () => {
    expect(
      await errorsOf(UpdateCommerceInfoDto, {
        name: 'Bodega El Triunfo',
        type: 'Bodega',
        address: '',
        phone: '',
        email: '',
        schedule: '',
        country: 'Venezuela',
        state: 'Delta Amacuro',
        city: '',
        municipality: '',
        parish: '',
        description: '',
        isPublic: true,
        showPublicContact: true,
        socialLinks: { instagram: '', whatsapp: '0414-1234567' },
      })
    ).toEqual([]);
  });

  it('rechaza nombre vacío, teléfono y correo inválidos, textos desmedidos', async () => {
    const bad = await errorsOf(UpdateCommerceInfoDto, {
      name: ' ',
      phone: 'llámame',
      email: 'no-es-correo',
      address: 'x'.repeat(201),
      schedule: 'x'.repeat(501),
    });
    expect(bad).toEqual(
      expect.arrayContaining(['name', 'phone', 'email', 'address', 'schedule'])
    );
  });

  it('rechaza nombre de negocio de 1 carácter', async () => {
    expect(await errorsOf(UpdateBusinessNameDto, { name: 'a' })).toEqual([
      'name',
    ]);
  });

  it('acota tiempos, tarifas y métodos de pago', async () => {
    expect(
      await errorsOf(UpdateOperationSettingsDto, {
        avgPrepTime: 100000,
        deliveryFee: 1e9,
      })
    ).toEqual(expect.arrayContaining(['avgPrepTime', 'deliveryFee']));
    expect(
      await errorsOf(UpdatePaymentSettingsDto, {
        paymentMethods: Array.from({ length: 13 }, (_, i) => `m${i}`),
      })
    ).toEqual(['paymentMethods']);
  });
});
