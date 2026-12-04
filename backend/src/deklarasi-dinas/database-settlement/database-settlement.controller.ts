import { UseInterceptors, Controller, Get, Param, ParseIntPipe, Req, UseGuards } from '@nestjs/common';

import { DatabaseSettlementService } from './database-settlement.service';
import { DeklarasiAksesService } from '../bantuan/deklarasi-akses.service';
import { SnakeCaseInterceptor } from '../bantuan/snake-case.interceptor';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';


// <--- fitur controller database settlement uang operasional --->
@UseInterceptors(SnakeCaseInterceptor)
@Controller('database-settlement')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('HC_DEKLARASI')
export class DatabaseSettlementController {
  constructor(
    private readonly databaseSettlementService: DatabaseSettlementService,
    private readonly akses: DeklarasiAksesService,
  ) {}

  @Get()
  ambilSemua(@Req() req: any) {
    this.akses.wajibPenyetuju(req.user);
    return this.databaseSettlementService.ambilSemua();
  }

  @Get('pengguna/:idPengguna')
  ambilBerdasarkanPengguna(
    @Param('idPengguna', ParseIntPipe) idPengguna: number,
    @Req() req: any,
  ) {
    this.akses.wajibAksesPengguna(req.user, idPengguna);
    return this.databaseSettlementService.ambilBerdasarkanPengguna(idPengguna);
  }

  @Get('deklarasi/:idDeklarasi')
  async ambilBerdasarkanDeklarasi(
    @Param('idDeklarasi', ParseIntPipe) idDeklarasi: number,
    @Req() req: any,
  ) {
    await this.akses.wajibAksesDeklarasi(req.user, idDeklarasi);
    return this.databaseSettlementService.ambilBerdasarkanDeklarasi(idDeklarasi);
  }
}
// <--- end --->