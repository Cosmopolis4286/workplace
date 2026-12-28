import {
  profanityIn,
  politicsOrReligionIn,
  publicTextProblem,
} from '../../common/utils/content-screen.util';

describe('profanityIn', () => {
  it('detecta groserías con tildes, mayúsculas y letras repetidas', () => {
    expect(profanityIn('ESTÚPIDO')).toBe('estupido');
    expect(profanityIn('eres una puuuuta')).toBe('puta');
    expect(profanityIn('qué MIERDA')).toBe('mierda');
    expect(profanityIn('gilipollas')).not.toBeNull();
  });

  it('solo palabras completas: no marca palabras que las contienen', () => {
    expect(profanityIn('computadora con disputa')).toBeNull();
    expect(profanityIn('culotte de baño')).toBeNull();
    expect(profanityIn('Cono de helado')).toBeNull();
    expect(profanityIn('perra cachorro')).toBeNull();
  });
});

describe('politicsOrReligionIn', () => {
  it('marca política y religión, no el resto', () => {
    expect(politicsOrReligionIn('el candidato del partido politico')).toBe(
      'posible tema político'
    );
    expect(politicsOrReligionIn('una Biblia nueva')).toBe(
      'posible tema religioso'
    );
    expect(politicsOrReligionIn('cilindro de gas')).toBeNull();
  });
});

describe('publicTextProblem', () => {
  it('null si el texto está bien; mensaje si no', () => {
    expect(publicTextProblem('Cilindro de gas de 10 kg')).toBeNull();
    expect(publicTextProblem('hijueputa')).toContain('no se permiten');
    expect(publicTextProblem('el dictador')).toContain('políticos');
    expect(publicTextProblem('mira www.algo.com')).toContain('enlaces');
    expect(publicTextProblem('llama al 0414 123 4567')).toContain('teléfonos');
  });
});
