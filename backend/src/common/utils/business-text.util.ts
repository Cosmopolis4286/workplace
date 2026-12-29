import { BadRequestException } from '@nestjs/common';
import { profanityIn } from './content-screen.util';

/**
 * Texto que escribe un negocio y ve el público (nombres, descripciones,
 * publicaciones, vacantes): solo se rechazan las groserías y el contenido
 * sexual explícito. A propósito NO se filtra política ni religión como en
 * comentarios y reseñas: en un negocio serían falsos positivos («tacos al
 * pastor», «Ferretería Machado», «frente a la iglesia»).
 */
export function assertBusinessText(
  ...texts: Array<string | null | undefined>
): void {
  for (const t of texts) {
    if (t && profanityIn(t)) {
      throw new BadRequestException(
        'El texto tiene palabras que no se permiten en WorkPlace. Reescríbelo de forma respetuosa.'
      );
    }
  }
}
