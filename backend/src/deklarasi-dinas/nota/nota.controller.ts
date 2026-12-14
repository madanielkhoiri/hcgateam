import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  apakahFotoDiizinkan,
  galatTipeFoto,
} from '../bantuan/tipe-foto.bantuan';
import { FileInterceptor } from '@nestjs/platform-express';
import * as fs from 'fs';
import { diskStorage } from 'multer';
import { extname } from 'path';

import { NotaService } from './nota.service';
import { DeklarasiAksesService } from '../bantuan/deklarasi-akses.service';
import { SnakeCaseInterceptor } from '../bantuan/snake-case.interceptor';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';


function pastikanFolderNotaAda() {
  const folder = './uploads/nota';

  if (!fs.existsSync(folder)) {
    fs.mkdirSync(folder, {
      recursive: true,
    });
  }

  return folder;
}

// <--- opsi upload foto nota (upload baru dan ganti foto): hanya gambar dan disimpan dalam kualitas asli --->
const opsiUploadNota = {
  storage: diskStorage({
    destination: (
      req: unknown,
      file: unknown,
      callback: (error: Error | null, destination: string) => void,
    ) => {
      callback(null, pastikanFolderNotaAda());
    },

    filename: (
      req: unknown,
      file: { originalname: string },
      callback: (error: Error | null, filename: string) => void,
    ) => {
      const ekstensiAman = extname(file.originalname).toLowerCase() || '.jpg';

      callback(
        null,
        `${Date.now()}-${Math.round(Math.random() * 1_000_000)}${ekstensiAman}`,
      );
    },
  }),

  fileFilter: (
    req: unknown,
    file: { mimetype: string; originalname?: string },
    callback: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    if (!apakahFotoDiizinkan(file)) {
      return callback(galatTipeFoto('File nota', file), false);
    }

    callback(null, true);
  },
};
// <--- end --->

// <--- fitur controller upload nota deklarasi + koreksi per nota --->
@UseInterceptors(SnakeCaseInterceptor)
@Controller('nota')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('HC_DEKLARASI')
export class NotaController {
  constructor(
    private readonly notaService: NotaService,
    private readonly akses: DeklarasiAksesService,
  ) {}

  // <--- menyimpan nominal OCR sementara / koreksi manual --->
  @Post('ocr-sementara/:idNota')
  async isiNominalOcrSementara(
    @Param('idNota') idNota: string,
    @Body('nominal') nominal: number,
    @Req() req: any,
  ) {
    await this.akses.wajibAksesNota(req.user, Number(idNota));
    if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Hanya Admin HC yang dapat mengoreksi nominal nota.');
    }
    return this.notaService.isiNominalOcrSementara(
      Number(idNota),
      Number(nominal),
    );
  }
  // <--- end --->

  // <--- update status nota per gambar: setujui / tolak --->
  @Patch(':idNota/status')
  ubahStatusNota(
    @Param('idNota') idNota: string,
    @Body('status_verifikasi') statusVerifikasi: string,
    @Body('alasan_koreksi') alasanKoreksi: string | undefined,
    @Req() req: any,
  ) {
    return this.notaService.ubahStatusNota(
      Number(idNota),
      statusVerifikasi,
      alasanKoreksi,
      req.user,
    );
  }
  // <--- end --->

  // <--- karyawan mengubah nota: ganti foto (otomatis OCR ulang) dan/atau data settlement --->
  @Patch(':idNota')
  @UseInterceptors(FileInterceptor('file_nota', opsiUploadNota))
  async ubahNota(
    @Req() req: any,
    @Param('idNota') idNota: string,
    @Body('kategori_nota') kategoriNota: string | undefined,
    @Body('barang_jasa') barangJasa: string | undefined,
    @Body('pic_settlement') picSettlement: string | undefined,
    @Body('keterangan_settlement') keteranganSettlement: string | undefined,
    @Body('jumlah_item_settlement') jumlahItemSettlement: string | undefined,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    await this.akses.denganBuangFile(file, async () => {
      if (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN') {
        throw new ForbiddenException('Admin tidak dapat mengganti foto nota.');
      }
      await this.notaService.pastikanPemilikNota(Number(idNota), Number(req.user.id));
    });
    return this.notaService.ubahNota(Number(idNota), file, {
      kategoriNota,
      barangJasa,
      picSettlement,
      keteranganSettlement,
      jumlahItemSettlement:
        jumlahItemSettlement !== undefined && jumlahItemSettlement !== ''
          ? Number(jumlahItemSettlement)
          : undefined,
    });
  }
  // <--- end --->

  // <--- upload gambar nota satu per satu + kategori nota, tanpa batas MB dari kode aplikasi --->
  @Post('upload/:idDeklarasi')
  @UseInterceptors(FileInterceptor('file_nota', opsiUploadNota))
  async uploadNota(
    @Req() req: any,
    @Param('idDeklarasi') idDeklarasi: string,
    @Body('kategori_nota') kategoriNota: string,
    @Body('id_nota_revisi') idNotaRevisi: string,
    @Body('barang_jasa') barangJasa: string,
    @Body('pic_settlement') picSettlement: string,
    @Body('keterangan_settlement') keteranganSettlement: string,
    @Body('jumlah_item_settlement') jumlahItemSettlement: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.akses.denganBuangFile(file, async () => {
      if (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN') {
        throw new ForbiddenException('Admin tidak dapat mengunggah foto nota.');
      }
      await this.notaService.pastikanPemilikDeklarasi(Number(idDeklarasi), Number(req.user.id));
    });
    return this.notaService.simpanNotaUpload(
      Number(idDeklarasi),
      file,
      kategoriNota,
      Number(idNotaRevisi || 0),
      barangJasa,
      picSettlement,
      keteranganSettlement,
      Number(jumlahItemSettlement || 1),
    );
  }
  // <--- end --->

  // <--- mengambil nota deklarasi --->
  @Get('deklarasi/:idDeklarasi')
  async ambilNotaBerdasarkanDeklarasi(@Param('idDeklarasi') idDeklarasi: string, @Req() req: any) {
    await this.akses.wajibAksesDeklarasi(req.user, Number(idDeklarasi));
    return this.notaService.ambilNotaBerdasarkanDeklarasi(Number(idDeklarasi));
  }
  // <--- end --->

  // <--- menghapus nota --->
  @Delete(':idNota')
  async hapusNota(@Param('idNota') idNota: string, @Req() req: any) {
    await this.akses.wajibAksesNota(req.user, Number(idNota));
    await this.notaService.pastikanPemilikNota(Number(idNota), Number(req.user.id));
    return this.notaService.hapusNota(Number(idNota));
  }
  // <--- end --->
}
// <--- end --->
