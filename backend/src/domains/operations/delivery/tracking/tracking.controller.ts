import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { PROOF_DIR, isSafeProofName } from '../delivery-proof.util';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { TrackingService } from './tracking.service';
import { TrackingGateway } from './tracking.gateway';
import { UpdateLocationDto } from './dto/update-location.dto';

// Sin @RequireModule/@RequireCapability a propósito: a diferencia de
// DeliveryController (exige Commerce), este endpoint también lo consume el cliente final y el
// repartidor — la autorización real es por-entrega, vía
// TrackingService.assertCanView/publishLocation, no por tipo de cuenta.
@Controller('delivery')
@UseGuards(JwtAuthGuard)
export class TrackingController {
  constructor(
    private readonly trackingService: TrackingService,
    private readonly trackingGateway: TrackingGateway
  ) {}

  // Entregas activas asignadas al driver vinculado al usuario logueado — la
  // "app del repartidor". Prefijo /driver/ (no /:id) a propósito: evita que
  // Nest la confunda con GET /delivery/:id de DeliveryController, registrado
  // antes en el árbol de módulos.
  @Get('driver/my-deliveries')
  async myDeliveries(@CurrentUser() user: { id: string }) {
    return this.trackingService.findMyActiveDeliveries(user.id);
  }

  // Fetch inicial (posición actual + ruta + ETA) antes de conectar el WS.
  @Get(':id/tracking')
  async getSnapshot(
    @CurrentUser() user: { id: string },
    @Param('id') id: string
  ) {
    const delivery = await this.trackingService.assertCanView(id, user.id);
    const snapshot = await this.trackingService.getSnapshot(id);
    // El código de entrega lo ven el cliente (para dárselo al repartidor) y
    // el comercio; nunca el repartidor.
    const viewerRole =
      delivery.customerUserId === user.id
        ? 'CUSTOMER'
        : delivery.commerce.userId === user.id
          ? 'COMMERCE'
          : 'DRIVER';
    // El chat de la entrega solo existe si el cliente tiene cuenta.
    const chatAvailable = !!delivery.customerUserId;
    const hasProof = isSafeProofName(delivery.proofPhoto);
    return viewerRole === 'DRIVER'
      ? { ...snapshot, viewerRole, chatAvailable, hasProof }
      : {
          ...snapshot,
          viewerRole,
          chatAvailable,
          hasProof,
          deliveryCode: delivery.deliveryCode,
        };
  }

  // Foto de prueba de entrega: privada, la ve quien puede ver la entrega.
  @Get(':id/proof-image')
  async proofImage(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Res() res: Response
  ) {
    const delivery = await this.trackingService.assertCanView(id, user.id);
    if (!isSafeProofName(delivery.proofPhoto)) {
      throw new NotFoundException('Esta entrega no tiene foto de prueba');
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(delivery.proofPhoto, { root: PROOF_DIR });
  }

  // Alternativa HTTP a el evento WS driver:location — mismo throttling y
  // misma autorización (solo el driver asignado, y solo si trackingActive).
  @Post(':id/location')
  async publishLocation(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() dto: UpdateLocationDto
  ) {
    const { accepted, snapshot } = await this.trackingService.publishLocation(
      id,
      user.id,
      dto
    );
    if (accepted) {
      this.trackingGateway.emitLocationUpdate(id, snapshot);
    }
    return { accepted, snapshot };
  }
}
