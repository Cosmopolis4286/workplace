import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { VerifyUploadContentInterceptor } from '../../../common/interceptors/verify-upload-content.interceptor';
import { PROOF_EXTENSIONS, PROOF_MAX_BYTES } from './delivery-proof.util';
import { DriverSettlementsService } from './driver-settlements.service';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../common/guards/rate-limit.guard';
import { DeliveryService } from './delivery.service';
import { DriverUpdateStatusDto } from './dto/driver-update-status.dto';

// La "app del repartidor": sin el módulo/permisos de delivery del comercio
// (el repartidor es un usuario aparte). La autorización es ser el repartidor
// asignado a la entrega (DeliveryService.driverUpdateStatus).
@Controller('delivery')
@UseGuards(JwtAuthGuard, RateLimitGuard)
export class DriverDeliveriesController {
  constructor(
    private readonly deliveries: DeliveryService,
    private readonly settlements: DriverSettlementsService
  ) {}

  // Efectivo que el repartidor lleva encima sin rendir.
  @Get('driver/cash-summary')
  cashSummary(@CurrentUser() user: { id: string }) {
    return this.settlements.driverSummary(user.id);
  }

  // Foto de prueba de entrega (opcional): solo el repartidor asignado.
  @Post('driver/:id/proof')
  @RateLimit({
    windowMs: 10 * 60_000,
    maxRequests: 10,
    keyGenerator: (req) => `delivery:driver:proof:${(req as any).user?.id}`,
  })
  @UseInterceptors(
    FileInterceptor('photo', {
      // En memoria: solo se escribe a disco tras comprobar que la entrega es suya.
      storage: memoryStorage(),
      fileFilter: (_req, file, cb) => {
        if (!PROOF_EXTENSIONS[file.mimetype]) {
          return cb(
            new BadRequestException(
              'Solo se permiten imágenes (jpeg, png, webp)'
            ),
            false
          );
        }
        cb(null, true);
      },
      limits: { fileSize: PROOF_MAX_BYTES },
    }),
    VerifyUploadContentInterceptor
  )
  uploadProof(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File
  ) {
    if (!file) throw new BadRequestException('No se recibió ninguna foto');
    return this.deliveries.uploadProof(user.id, id, file);
  }

  // Entregas de mi comercio que nadie ha tomado.
  @Get('driver/available')
  available(@CurrentUser() user: { id: string }) {
    return this.deliveries.listClaimable(user.id);
  }

  @Post('driver/:id/claim')
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) => `delivery:driver:claim:${(req as any).user?.id}`,
  })
  claim(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.deliveries.claimDelivery(user.id, id);
  }

  @Post('driver/:id/status')
  @RateLimit({
    // El código de entrega es de 4 dígitos: sin tope por entrega un repartidor
    // podía probarlos todos. Un uso legítimo son ~4 llamadas por entrega.
    windowMs: 10 * 60_000,
    maxRequests: 12,
    keyGenerator: (req) =>
      `delivery:driver:status:${(req as any).user?.id}:${(req as any).params?.id}`,
  })
  updateStatus(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() dto: DriverUpdateStatusDto
  ) {
    return this.deliveries.driverUpdateStatus(user.id, id, dto);
  }
}
