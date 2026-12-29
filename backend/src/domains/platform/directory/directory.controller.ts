import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { DirectoryService } from './directory.service';
import {
  CreateUsefulPlaceDto,
  ImportPlacesDto,
  QueryDirectoryDto,
  UpdateUsefulPlaceDto,
} from './dto/directory.dto';

@Controller('directory')
export class DirectoryController {
  constructor(private readonly directory: DirectoryService) {}

  // Público: teléfonos y horarios de la zona, sin cuenta.
  @Get()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  list(@Query() query: QueryDirectoryDto) {
    return this.directory.list(query);
  }

  // ─── Equipo de la plataforma ───────────────────────────────────────────────

  @Get('admin/all')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('directory:manage')
  listAll() {
    return this.directory.listAll();
  }

  // Carga masiva desde una hoja de cálculo (el navegador manda las filas ya leídas).
  @Post('admin/import')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('directory:manage')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  importPlaces(@Body() dto: ImportPlacesDto) {
    return this.directory.importPlaces(dto.rows);
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('directory:manage')
  create(@Body() dto: CreateUsefulPlaceDto) {
    return this.directory.create(dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('directory:manage')
  update(@Param('id') id: string, @Body() dto: UpdateUsefulPlaceDto) {
    return this.directory.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('directory:manage')
  remove(@Param('id') id: string) {
    return this.directory.remove(id);
  }
}
