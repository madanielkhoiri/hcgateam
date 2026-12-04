import { DeklarasiAksesService } from '../bantuan/deklarasi-akses.service';
import { Module } from '@nestjs/common';
import { DatabaseSettlementController } from './database-settlement.controller';
import { DatabaseSettlementService } from './database-settlement.service';

@Module({
  controllers: [DatabaseSettlementController],
  providers: [DeklarasiAksesService, DatabaseSettlementService],
  exports: [DatabaseSettlementService],
})
export class DatabaseSettlementModule {}
