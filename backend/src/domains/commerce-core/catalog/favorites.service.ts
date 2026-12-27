import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CatalogService } from './catalog.service';

/** Tope por persona: una lista para volver a comprar, no un archivo. */
export const MAX_FAVORITES = 200;

/**
 * Favoritos del cliente guardados en su cuenta (antes solo en el navegador).
 * Solo se pueden guardar productos que hoy son públicos, y la lista solo
 * muestra los que lo siguen siendo: un producto de una tienda suspendida u
 * oculta no se filtra por haberlo guardado antes.
 */
@Injectable()
export class FavoritesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService
  ) {}

  /** Ids guardados (más recientes primero), sin importar si siguen visibles. */
  async listIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.productFavorite.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_FAVORITES,
      select: { productId: true },
    });
    return rows.map((r) => r.productId);
  }

  /** Productos favoritos tal como los muestra el catálogo (precio y oferta de hoy). */
  async list(userId: string) {
    const ids = await this.listIds(userId);
    const data = ids.length
      ? await this.catalog.findPublicByIds(ids, userId)
      : [];
    return { data, ids, unavailable: ids.length - data.length };
  }

  async add(userId: string, productId: string) {
    const [visible] = await this.catalog.findPublicByIds([productId], userId);
    if (!visible) {
      throw new BadRequestException('Ese producto ya no está disponible');
    }
    const existing = await this.prisma.productFavorite.findUnique({
      where: { userId_productId: { userId, productId } },
      select: { id: true },
    });
    if (existing) return { ok: true, added: false };

    const count = await this.prisma.productFavorite.count({
      where: { userId },
    });
    if (count >= MAX_FAVORITES) {
      throw new BadRequestException(
        `Puedes guardar hasta ${MAX_FAVORITES} favoritos: quita alguno para agregar otro`
      );
    }
    // upsert: dos toques a la vez no chocan con la clave única.
    await this.prisma.productFavorite.upsert({
      where: { userId_productId: { userId, productId } },
      create: { userId, productId },
      update: {},
    });
    return { ok: true, added: true };
  }

  async remove(userId: string, productId: string) {
    await this.prisma.productFavorite.deleteMany({
      where: { userId, productId },
    });
    return { ok: true };
  }

  /**
   * Junta los favoritos que la persona tenía en el navegador con los de su
   * cuenta (al iniciar sesión). Ignora ids que ya no existen o no son
   * públicos, respeta el tope y no duplica; devuelve la lista final de ids.
   */
  async sync(userId: string, productIds: string[]) {
    const wanted = [...new Set(productIds)].slice(0, MAX_FAVORITES);
    const current = new Set(await this.listIds(userId));
    const fresh = wanted.filter((id) => !current.has(id));
    const room = Math.max(0, MAX_FAVORITES - current.size);
    if (fresh.length && room > 0) {
      const visible = await this.catalog.findPublicByIds(fresh, userId);
      const toAdd = visible.slice(0, room).map((p: { id: string }) => p.id);
      if (toAdd.length) {
        await this.prisma.productFavorite.createMany({
          data: toAdd.map((productId) => ({ userId, productId })),
          skipDuplicates: true,
        });
      }
    }
    return { ids: await this.listIds(userId) };
  }
}
