import { UseInterceptors, Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';

import { BuatDeklarasiDto } from './dto/buat-deklarasi.dto';
import { DeklarasiService } from './deklarasi.service';
import { DeklarasiAksesService } from '../bantuan/deklarasi-akses.service';
import { EditDeklarasiDto } from './dto/edit-deklarasi.dto';
import { UbahStatusDeklarasiDto } from './dto/ubah-status-deklarasi.dto';
import { SnakeCaseInterceptor } from '../bantuan/snake-case.interceptor';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';


// <--- fitur controller deklarasi perjalanan dinas --->
@UseInterceptors(SnakeCaseInterceptor)
@Controller('deklarasi')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('HC_DEKLARASI')
export class DeklarasiController {
  constructor(
    private readonly deklarasiService: DeklarasiService,
    private readonly akses: DeklarasiAksesService,
  ) {}

  @Post()
  buatDeklarasi(@Body() data: BuatDeklarasiDto, @Req() req: any) {
    // Karyawan hanya boleh membuat deklarasi untuk dirinya sendiri.
    this.akses.wajibAksesPengguna(req.user, Number(data.id_pengguna));
    return this.deklarasiService.buatDeklarasi(data);
  }

  @Get()
  ambilSemuaDeklarasi(@Req() req: any) {
    this.akses.wajibPenyetuju(req.user);
    return this.deklarasiService.ambilSemuaDeklarasi();
  }

  @Get('admin/ringkasan')
  ambilRingkasanAdmin(@Req() req: any) {
    this.akses.wajibPenyetuju(req.user);
    return this.deklarasiService.ambilRingkasanAdmin();
  }

  @Get('pengguna/:idPengguna')
  ambilDeklarasiBerdasarkanPengguna(@Param('idPengguna') idPengguna: string, @Req() req: any) {
    this.akses.wajibAksesPengguna(req.user, Number(idPengguna));
    return this.deklarasiService.ambilDeklarasiBerdasarkanPengguna(
      Number(idPengguna),
    );
  }

  @Get(':id')
  async ambilDetailDeklarasi(@Param('id') id: string, @Req() req: any) {
    await this.akses.wajibAksesDeklarasi(req.user, Number(id));
    return this.deklarasiService.ambilDetailDeklarasi(Number(id));
  }

  @Patch(':idDeklarasi/edit')
  async editDeklarasi(
    @Param('idDeklarasi') idDeklarasi: string,
    @Body() data: EditDeklarasiDto,
    @Req() req: any,
  ) {
    await this.akses.wajibAksesDeklarasi(req.user, Number(idDeklarasi));
    return this.deklarasiService.editDeklarasi(Number(idDeklarasi), data, req.user);
  }

  @Delete(':idDeklarasi')
  hapusDeklarasi(
    @Param('idDeklarasi') idDeklarasi: string,
    @Req() req: any,
  ) {
    return this.deklarasiService.hapusDeklarasi(Number(idDeklarasi), req.user);
  }

  @Patch(':idDeklarasi/ajukan')
  async ajukanDeklarasi(@Param('idDeklarasi') idDeklarasi: string, @Req() req: any) {
    await this.akses.wajibAksesDeklarasi(req.user, Number(idDeklarasi));
    return this.deklarasiService.ajukanDeklarasi(Number(idDeklarasi));
  }

  @Patch(':idDeklarasi/status')
  ubahStatusDeklarasi(
    @Param('idDeklarasi') idDeklarasi: string,
    @Body() data: UbahStatusDeklarasiDto,
    @Req() req: any,
  ) {
    return this.deklarasiService.ubahStatusDeklarasi(
      Number(idDeklarasi),
      data,
      req.user,
    );
  }
}
// <--- end --->
