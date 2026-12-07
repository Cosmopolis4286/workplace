import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';
import { RegisterDeviceTokenDto } from './dto/register-device-token.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';

// Un dueño de negocio recibe avisos del negocio (commerceId) y avisos
// personales (userId: plan, depósitos, KYC, escrow...). Antes solo veía los
// primeros y los personales nunca aparecían en su campana.
function notifScope(user: any) {
  return {
    commerceId: user?.commerce?.id as string | undefined,
    userId: (user?.sub ?? user?.id) as string | undefined,
  };
}

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  findAll(
    @CurrentUser() user: any,
    @Query() query: { unread?: string; page?: string; limit?: string }
  ) {
    return this.notificationsService.findAll(notifScope(user), query);
  }

  // Cómo recibir avisos fuera de la app (push, correo, Telegram). Rutas fijas
  // antes de ':id'.
  @Get('preferences')
  getPreferences(@CurrentUser() user: any) {
    return this.notificationsService.getPreferencesView(user.id);
  }

  @Patch('preferences')
  updatePreferences(
    @CurrentUser() user: any,
    @Body() dto: UpdateNotificationPreferencesDto
  ) {
    return this.notificationsService.updatePreferences(user.id, dto);
  }

  @Get('unread-count')
  getUnreadCount(@CurrentUser() user: any) {
    return this.notificationsService.getUnreadCount(notifScope(user));
  }

  @Patch('read-all')
  markAllAsRead(@CurrentUser() user: any) {
    return this.notificationsService.markAllAsRead(notifScope(user));
  }

  @Patch(':id/read')
  markAsRead(@Param('id') id: string, @CurrentUser() user: any) {
    return this.notificationsService.markAsRead(id, notifScope(user));
  }

  @Delete('clear-all')
  clearAll(@CurrentUser() user: any) {
    return this.notificationsService.clearAll(notifScope(user));
  }

  @Post('device-token')
  registerDeviceToken(
    @CurrentUser() user: any,
    @Body() dto: RegisterDeviceTokenDto
  ) {
    return this.notificationsService.registerDeviceToken(user.id, dto);
  }

  @Delete('device-token')
  removeDeviceToken(@CurrentUser() user: any, @Body() dto: { token: string }) {
    return this.notificationsService.removeDeviceToken(user.id, dto.token);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.notificationsService.remove(id, notifScope(user));
  }
}
