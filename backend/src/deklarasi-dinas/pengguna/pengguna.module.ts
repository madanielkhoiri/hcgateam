import { DeklarasiAksesService } from '../bantuan/deklarasi-akses.service';
import { Module } from '@nestjs/common';
import { PenggunaController } from './pengguna.controller';
import { PenggunaService } from './pengguna.service';

@Module({
  controllers: [PenggunaController],
  providers: [DeklarasiAksesService, PenggunaService],
  exports: [PenggunaService],
})
export class PenggunaModule {}
