import { Injectable } from '@nestjs/common';
import { AuditAction } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { MenuService } from '../menu/menu.service';
import { CreateCategoryDto } from '../menu/dto/create-category.dto';
import { CreateProductDto } from '../menu/dto/create-product.dto';
import { UpdateProductDto } from '../menu/dto/update-product.dto';
import { UpdateStockDto } from '../menu/dto/update-stock.dto';
import { QueryProductsDto } from '../menu/dto/query-products.dto';
import { PromotersService, type PromoterActionKind } from './promoters.service';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

// Campos que se guardan en la auditoría: lo que el dueño necesita para
// entender qué cambió, sin volcar el producto entero.
const SNAPSHOT = {
  id: true,
  name: true,
  price: true,
  stock: true,
  status: true,
  categoryId: true,
} as const;

/**
 * Acciones de catálogo del promotor en nombre del dueño. Reutiliza MenuService
 * con el userId del dueño (mismos límites de plan y validaciones que si él
 * mismo operara) y deja constancia de cada cambio, con antes y después.
 * Alcance cerrado a propósito: categorías, productos, stock y disponibilidad.
 * Nada de dinero, pedidos, empleados ni ajustes de la cuenta.
 */
@Injectable()
export class PromoterCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly menu: MenuService,
    private readonly promoters: PromotersService
  ) {}

  async overview(
    promoterUserId: string,
    commerceId: string,
    query: QueryProductsDto
  ) {
    const ctx = await this.promoters.assertActiveLink(
      promoterUserId,
      commerceId
    );
    const [categories, products] = await Promise.all([
      this.menu.getCategories(ctx.ownerId),
      this.menu.getProducts(ctx.ownerId, query),
    ]);
    return { categories, products };
  }

  async createCategory(
    promoterUserId: string,
    commerceId: string,
    dto: CreateCategoryDto,
    meta: RequestMeta
  ) {
    const ctx = await this.promoters.assertActiveLink(
      promoterUserId,
      commerceId
    );
    const created = await this.menu.createCategory(ctx.ownerId, dto);
    this.log(
      promoterUserId,
      ctx,
      commerceId,
      AuditAction.CREATE,
      'category_created',
      `Categoría "${dto.name}" creada`,
      meta,
      {
        after: { id: (created as any).id, name: dto.name },
      }
    );
    return created;
  }

  async createProduct(
    promoterUserId: string,
    commerceId: string,
    dto: CreateProductDto,
    meta: RequestMeta
  ) {
    const ctx = await this.promoters.assertActiveLink(
      promoterUserId,
      commerceId
    );
    const created = await this.menu.createProduct(ctx.ownerId, dto);
    this.log(
      promoterUserId,
      ctx,
      commerceId,
      AuditAction.CREATE,
      'product_created',
      `Producto "${created.name}" creado`,
      meta,
      {
        after: this.pick(created),
      }
    );
    return created;
  }

  async updateProduct(
    promoterUserId: string,
    commerceId: string,
    productId: string,
    dto: UpdateProductDto,
    meta: RequestMeta
  ) {
    const ctx = await this.promoters.assertActiveLink(
      promoterUserId,
      commerceId
    );
    const before = await this.snapshot(commerceId, productId);
    const updated = await this.menu.updateProduct(ctx.ownerId, productId, dto);
    this.log(
      promoterUserId,
      ctx,
      commerceId,
      AuditAction.UPDATE,
      'product_updated',
      `Producto "${updated.name}" editado`,
      meta,
      {
        before,
        after: this.pick(updated),
      }
    );
    return updated;
  }

  async updateStock(
    promoterUserId: string,
    commerceId: string,
    productId: string,
    dto: UpdateStockDto,
    meta: RequestMeta
  ) {
    const ctx = await this.promoters.assertActiveLink(
      promoterUserId,
      commerceId
    );
    const before = await this.snapshot(commerceId, productId);
    const updated = await this.menu.updateStock(ctx.ownerId, productId, dto);
    this.log(
      promoterUserId,
      ctx,
      commerceId,
      AuditAction.UPDATE,
      'stock_updated',
      `Stock de "${updated.name}" ajustado`,
      meta,
      {
        before,
        after: this.pick(updated),
      }
    );
    return updated;
  }

  async toggleStatus(
    promoterUserId: string,
    commerceId: string,
    productId: string,
    meta: RequestMeta
  ) {
    const ctx = await this.promoters.assertActiveLink(
      promoterUserId,
      commerceId
    );
    const before = await this.snapshot(commerceId, productId);
    const updated = await this.menu.toggleProductStatus(ctx.ownerId, productId);
    this.log(
      promoterUserId,
      ctx,
      commerceId,
      AuditAction.UPDATE,
      'status_toggled',
      `Disponibilidad de "${updated.name}" cambiada`,
      meta,
      {
        before,
        after: this.pick(updated),
      }
    );
    return updated;
  }

  private snapshot(commerceId: string, productId: string) {
    return this.prisma.product.findFirst({
      where: { id: productId, commerceId },
      select: SNAPSHOT,
    });
  }

  private pick(p: Record<string, any>) {
    return {
      id: p.id,
      name: p.name,
      price: p.price,
      stock: p.stock,
      status: p.status,
      categoryId: p.categoryId,
    };
  }

  private log(
    promoterUserId: string,
    ctx: { promoterId: string; linkId: string; ownerId: string },
    commerceId: string,
    action: AuditAction,
    kind: PromoterActionKind,
    summary: string,
    meta: RequestMeta,
    change: { before?: unknown; after?: unknown }
  ) {
    return this.promoters.recordAction({
      promoterUserId,
      promoterId: ctx.promoterId,
      linkId: ctx.linkId,
      commerceId,
      ownerId: ctx.ownerId,
      action,
      kind,
      summary,
      ...change,
      ...meta,
    });
  }
}
