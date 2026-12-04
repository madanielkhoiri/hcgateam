import { Controller, Get, Param, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { DeklarasiAksesService } from '../bantuan/deklarasi-akses.service';

import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { PenggunaService } from './pengguna.service';
import { SnakeCaseInterceptor } from '../bantuan/snake-case.interceptor';

// <--- fitur controller manajemen pengguna --->
// Read-only: dipakai Laporan & Pengajuan Deklarasi Dinas untuk resolve
// nama/nrp karyawan. Pembuatan/ubah akun lewat Manajemen Akun (HC).
@UseInterceptors(SnakeCaseInterceptor)
@Controller('pengguna')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('HC_DEKLARASI')
export class PenggunaController {
  constructor(
    private readonly penggunaService: PenggunaService,
    private readonly akses: DeklarasiAksesService,
  ) {}

  @Get()
  ambilSemuaPengguna(@Req() req: any) {
    this.akses.wajibPenyetuju(req.user);
    return this.penggunaService.ambilSemuaPengguna();
  }

  @Get(':id')
  ambilPenggunaBerdasarkanId(@Param('id') id: string, @Req() req: any) {
    this.akses.wajibAksesPengguna(req.user, Number(id));
    return this.penggunaService.ambilPenggunaBerdasarkanId(Number(id));
  }
}
// <--- end --->
