import { Prisma, ProductStatus } from '@prisma/client';

/**
 * Mueve el inventario por una venta (POS o mostrador): direction -1 al vender, +1 al
 * cancelar o borrar el pedido. Un pack mueve sus componentes (igual que el
 * catálogo). A diferencia del catálogo, vender por mostrador nunca se
 * bloquea por falta de stock (el producto existe; lo desalineado es el
 * registro): el stock baja hasta 0 como mínimo. Solo cuenta productos de
 * este comercio. Devuelve los que quedaron en stock bajo o agotados.
 */
export async function moveStock(
  tx: Prisma.TransactionClient,
  commerceId: string,
  items: { productId: string | null; quantity: number }[],
  direction: 1 | -1
) {
  const ids = [
    ...new Set(
      items.map((i) => i.productId).filter((id): id is string => !!id)
    ),
  ];
  if (ids.length === 0) return [];
  const products = await tx.product.findMany({
    where: { id: { in: ids }, commerceId },
    select: {
      id: true,
      isBundle: true,
      bundleItems: { select: { componentProductId: true, quantity: true } },
      recipeItems: {
        select: { ingredientProductId: true, quantity: true },
      },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const deltas = new Map<string, number>();
  const add = (id: string, qty: number) =>
    deltas.set(id, (deltas.get(id) ?? 0) + qty);
  for (const item of items) {
    const product = item.productId ? byId.get(item.productId) : undefined;
    if (!product) continue;
    if (product.isBundle) {
      for (const c of product.bundleItems)
        add(c.componentProductId, c.quantity * item.quantity);
    } else if (product.recipeItems.length) {
      // Plato con receta: mueve sus insumos, no su propio stock.
      for (const r of product.recipeItems)
        add(r.ingredientProductId, r.quantity * item.quantity);
    } else {
      add(product.id, item.quantity);
    }
  }

  const low: { name: string; stock: number }[] = [];
  for (const [productId, qty] of deltas) {
    if (direction === 1) {
      await tx.product.updateMany({
        where: { id: productId, commerceId },
        data: { stock: { increment: qty } },
      });
    } else {
      const taken = await tx.product.updateMany({
        where: { id: productId, commerceId, stock: { gte: qty } },
        data: { stock: { decrement: qty } },
      });
      if (taken.count === 0) {
        await tx.product.updateMany({
          where: { id: productId, commerceId },
          data: { stock: 0 },
        });
      }
    }
    const refreshed = await refreshStockStatus(tx, productId);
    if (direction === -1 && refreshed && refreshed.status !== 'AVAILABLE') {
      low.push({ name: refreshed.name, stock: refreshed.stock });
    }
  }
  return low;
}

/**
 * Recalcula AVAILABLE / LOW_STOCK / OUT_OF_STOCK según el stock actual.
 * UNAVAILABLE lo decide el comercio y no se toca. Devuelve null si no aplica.
 */
async function refreshStockStatus(
  tx: Prisma.TransactionClient,
  productId: string
) {
  const product = await tx.product.findUnique({
    where: { id: productId },
    select: {
      name: true,
      stock: true,
      stockFraction: true,
      minStock: true,
      status: true,
    },
  });
  if (!product) return null;
  // Sin unidades enteras no queda «parte vendida de la unidad en curso»: si
  // una venta entera dejó el stock en 0, la fracción vieja se descarta (si no,
  // al reponer quedaría restando de más).
  if (product.stock === 0 && Number(product.stockFraction) > 0) {
    await tx.product.update({
      where: { id: productId },
      data: { stockFraction: 0 },
    });
  }
  if (product.status === ProductStatus.UNAVAILABLE) return null;
  const status =
    product.stock === 0
      ? ProductStatus.OUT_OF_STOCK
      : product.stock <= product.minStock
        ? ProductStatus.LOW_STOCK
        : ProductStatus.AVAILABLE;
  if (status !== product.status) {
    await tx.product.update({ where: { id: productId }, data: { status } });
  }
  return { name: product.name, stock: product.stock, status };
}

/**
 * Venta por fracción (0,5 kg, 1,25 L): el stock es entero, así que lo vendido
 * se acumula en `stockFraction` y solo baja una unidad entera cuando la
 * fracción llega a 1. Un solo UPDATE atómico (dos ventas a la vez no se
 * pisan), sin bajar de 0. Packs y platos con receta no se venden por fracción:
 * esos se ignoran. Devuelve cuántas líneas descontó.
 */
export async function moveFractionalStock(
  tx: Prisma.TransactionClient,
  commerceId: string,
  items: { productId: string; quantity: number }[]
) {
  let moved = 0;
  for (const item of items) {
    if (!(item.quantity > 0)) continue;
    const rows = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "products" p
      SET "stock" = CASE
            WHEN p."stock" - FLOOR(p."stockFraction" + ${item.quantity}::numeric) <= 0 THEN 0
            ELSE p."stock" - FLOOR(p."stockFraction" + ${item.quantity}::numeric)::int
          END,
          "stockFraction" = CASE
            WHEN p."stock" - FLOOR(p."stockFraction" + ${item.quantity}::numeric) <= 0 THEN 0
            ELSE (p."stockFraction" + ${item.quantity}::numeric)
                 - FLOOR(p."stockFraction" + ${item.quantity}::numeric)
          END
      WHERE p."id" = ${item.productId}
        AND p."commerceId" = ${commerceId}
        AND p."isBundle" = false
        AND NOT EXISTS (
          SELECT 1 FROM "product_recipe_items" r WHERE r."dishProductId" = p."id"
        )
      RETURNING p."id"`;
    if (rows.length === 0) continue;
    await refreshStockStatus(tx, item.productId);
    moved++;
  }
  return moved;
}
