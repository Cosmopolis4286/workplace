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
  Req,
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
  ReportUsefulPlaceDto,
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

  // Público, sin cuenta: «este dato está mal». Tope bajo por IP contra abuso.
  @Post(':id/report')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  report(
    @Param('id') id: string,
    @Body() dto: ReportUsefulPlaceDto,
    @Req() req: { ip?: string }
  ) {
    return this.directory.report(id, dto, req.ip ?? 'unknown');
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

  // El equipo confirma que el dato sigue vigente (cierra los avisos abiertos).
  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('directory:manage')
  verify(@Param('id') id: string) {
    return this.directory.verify(id);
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
