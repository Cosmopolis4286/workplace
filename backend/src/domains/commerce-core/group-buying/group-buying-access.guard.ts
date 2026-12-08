import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GroupBuyingAccessLevel } from '@prisma/client';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { GroupBuyingAccessService } from './group-buying-access.service';

export const GROUP_BUYING_LEVEL = 'groupBuyingLevel';
/** Exige módulo encendido y que el comercio tenga al menos este nivel. */
export const RequireGroupBuyingLevel = (level: GroupBuyingAccessLevel) =>
  SetMetadata(GROUP_BUYING_LEVEL, level);
/** Solo exige que el módulo esté encendido (p. ej. retirar un compromiso). */
export const RequireGroupBuyingEnabled = () =>
  SetMetadata(GROUP_BUYING_LEVEL, 'ENABLED');

@Injectable()
export class GroupBuyingAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: GroupBuyingAccessService,
    private readonly commerceResolver: CommerceResolverService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const needed = this.reflector.getAllAndOverride<
      GroupBuyingAccessLevel | 'ENABLED' | undefined
    >(GROUP_BUYING_LEVEL, [context.getHandler(), context.getClass()]);
    if (!needed) return true;

    if (needed === 'ENABLED') {
      await this.access.assertEnabled();
      return true;
    }
    const user = context.switchToHttp().getRequest().user;
    const commerceId = await this.commerceResolver
      .resolve(user.id)
      .catch(() => undefined);
    if (!commerceId) {
      throw new ForbiddenException(
        'Necesitas un comercio para usar este módulo'
      );
    }
    await this.access.assertAccess(commerceId, needed);
    return true;
  }
}
