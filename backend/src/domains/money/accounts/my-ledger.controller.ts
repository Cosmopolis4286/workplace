import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { MyLedgerService } from './my-ledger.service';

// Cualquier persona con cuenta: ve lo suyo, sin permisos de comercio.
@UseGuards(JwtAuthGuard)
@Controller('accounts/my-ledger')
export class MyLedgerController {
  constructor(private readonly ledger: MyLedgerService) {}

  @Get()
  getMine(@CurrentUser() user: any) {
    return this.ledger.getMyLedger(user.id);
  }
}
