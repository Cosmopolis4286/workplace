import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../common/guards/rate-limit.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { CreateCategoryDto } from '../menu/dto/create-category.dto';
import { CreateProductDto } from '../menu/dto/create-product.dto';
import { UpdateProductDto } from '../menu/dto/update-product.dto';
import { UpdateStockDto } from '../menu/dto/update-stock.dto';
import { QueryProductsDto } from '../menu/dto/query-products.dto';
import { PromoterCatalogService } from './promoter-catalog.service';

const meta = (req: any) => ({
  ip: req.ip,
  userAgent: req.headers?.['user-agent'],
});

/**
 * Catálogo de un comercio operado por un promotor. No usa los guards de módulo
 * del dueño: la autorización es el vínculo activo (ver assertActiveLink), que
 * se comprueba en cada llamada.
 */
@UseGuards(JwtAuthGuard, RateLimitGuard)
@RateLimit({
  windowMs: 60_000,
  maxRequests: 120,
  keyGenerator: (req) => `promoter:catalog:${(req as any).user?.id}`,
})
@Controller('promoters/commerces/:commerceId/catalog')
export class PromoterCatalogController {
  constructor(private readonly catalog: PromoterCatalogService) {}

  @Get()
  overview(
    @CurrentUser() user: any,
    @Param('commerceId', ParseUUIDPipe) commerceId: string,
    @Query() query: QueryProductsDto
  ) {
    return this.catalog.overview(user.id, commerceId, query);
  }

  @Post('categories')
  createCategory(
    @CurrentUser() user: any,
    @Param('commerceId', ParseUUIDPipe) commerceId: string,
    @Body() dto: CreateCategoryDto,
    @Req() req: any
  ) {
    return this.catalog.createCategory(user.id, commerceId, dto, meta(req));
  }

  @Post('products')
  createProduct(
    @CurrentUser() user: any,
    @Param('commerceId', ParseUUIDPipe) commerceId: string,
    @Body() dto: CreateProductDto,
    @Req() req: any
  ) {
    return this.catalog.createProduct(user.id, commerceId, dto, meta(req));
  }

  @Put('products/:productId')
  updateProduct(
    @CurrentUser() user: any,
    @Param('commerceId', ParseUUIDPipe) commerceId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateProductDto,
    @Req() req: any
  ) {
    return this.catalog.updateProduct(
      user.id,
      commerceId,
      productId,
      dto,
      meta(req)
    );
  }

  @Patch('products/:productId/stock')
  updateStock(
    @CurrentUser() user: any,
    @Param('commerceId', ParseUUIDPipe) commerceId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateStockDto,
    @Req() req: any
  ) {
    return this.catalog.updateStock(
      user.id,
      commerceId,
      productId,
      dto,
      meta(req)
    );
  }

  @Patch('products/:productId/toggle-status')
  toggleStatus(
    @CurrentUser() user: any,
    @Param('commerceId', ParseUUIDPipe) commerceId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Req() req: any
  ) {
    return this.catalog.toggleStatus(user.id, commerceId, productId, meta(req));
  }
}
