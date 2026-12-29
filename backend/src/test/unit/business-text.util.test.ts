import { BadRequestException } from '@nestjs/common';
import { assertBusinessText } from '../../common/utils/business-text.util';

describe('assertBusinessText', () => {
  it('rechaza groserías en cualquiera de los textos', () => {
    expect(() => assertBusinessText('Pollo', 'la mejor mierda')).toThrow(
      BadRequestException
    );
    expect(() => assertBusinessText('contenido xxx')).toThrow(
      BadRequestException
    );
  });

  it('no rechaza nombres y frases legítimas de un negocio', () => {
    expect(() =>
      assertBusinessText(
        'Tacos al pastor',
        'Ferretería Machado, frente a la iglesia',
        'Llámanos al 0414 123 4567 o escribe a ventas@tienda.com',
        'Pack 2 x 1 en harina, talla X',
        undefined,
        null
      )
    ).not.toThrow();
  });
});
