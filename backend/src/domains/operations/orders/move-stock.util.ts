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
    const product = await tx.product.findUnique({
      where: { id: productId },
      select: { name: true, stock: true, minStock: true, status: true },
    });
    // UNAVAILABLE lo decide el comercio; solo se recalculan estados de stock.
    if (!product || product.status === ProductStatus.UNAVAILABLE) continue;
    const status =
      product.stock === 0
        ? ProductStatus.OUT_OF_STOCK
        : product.stock <= product.minStock
          ? ProductStatus.LOW_STOCK
          : ProductStatus.AVAILABLE;
    if (status !== product.status) {
      await tx.product.update({ where: { id: productId }, data: { status } });
    }
    if (direction === -1 && status !== ProductStatus.AVAILABLE) {
      low.push({ name: product.name, stock: product.stock });
    }
  }
  return low;
}
