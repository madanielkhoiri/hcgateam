// ==================================================
// FILE: backend/src/mcu/common/mcu-peran.controller.ts
// FUNGSI: Info role MCU akun sendiri & upload dokumen MCU
// Referensi: Bagian 2 alur-workflow-mcu-periodik-v3.md
// Satu akun = satu role; pengaturan role dilakukan Administrator
// lewat halaman Manajemen Akun (kolom Role), bukan di sini.
// ==================================================

import {
  BadRequestException,
  ForbiddenException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Body,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { IsBoolean, IsOptional } from 'class-validator';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import {
  LABEL_PERAN,
  McuAksesService,
  MCU_HAK_JADWALKAN_INDUKSI,
  MCU_HAK_UNGGAH_BERKAS_INDUKSI,
} from './mcu-akses.service';
import { Aktor } from './mcu-aktor';
import type { AktorMcu } from './mcu-aktor';
import { McuFileService } from './mcu-file.service';
import { PrismaService } from '../../prisma/prisma.service';

class AturHakPetugasInduksiDto {
  @IsOptional() @IsBoolean() bisaUnggahBerkas?: boolean;
}

@Controller('mcu')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('HC_MCU')
export class McuPeranController {
  constructor(
    private readonly akses: McuAksesService,
    private readonly berkas: McuFileService,
    private readonly prisma: PrismaService,
  ) {}

  /** Role MCU akun yang sedang login - dipakai UI untuk gating tombol. */
  @Get('peran/saya')
  async peranSaya(@Aktor() aktor: AktorMcu) {
    const peran = this.akses.peranAktor(aktor);
    const [karyawan, klinik, departemen] = await Promise.all([
      this.akses.karyawanDariAkun(aktor),
      this.akses.klinikDariAkun(aktor),
      this.akses.departemenDariAkun(aktor),
    ]);

    return {
      akunId: aktor.id,
      peran,
      labelPeran: peran.map((item) => LABEL_PERAN[item] ?? item),
      karyawan,
      klinik,
      departemen,
      hakInduksi: {
        bisaJadwalkan: this.akses.punyaPeran(aktor, UserRole.ADMIN_DEPT, UserRole.HC),
        bisaUnggahBerkas: this.akses.punyaPeran(aktor, UserRole.ADMIN_DEPT, UserRole.HC) || this.akses.punyaHakInduksi(aktor, MCU_HAK_UNGGAH_BERKAS_INDUKSI),
      },
    };
  }

  /** Daftar akun Admin OPD pada departemen PRODUKSI, memakai profil akun atau data karyawan. */
  @Get('petugas-induksi')
  async daftarPetugasInduksi(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        AND: [
          { OR: [
            { departemen: { contains: 'PRODUKSI', mode: 'insensitive' } },
            { departemen: { equals: 'PRO', mode: 'insensitive' } },
            { departemen: { equals: 'OPD', mode: 'insensitive' } },
            { profilKaryawan: { is: { departemen: { namaDepartemen: { contains: 'PRODUKSI', mode: 'insensitive' } } } } },
          ] },
          { OR: [
            { jabatan: { contains: 'ADMIN OPD', mode: 'insensitive' } },
            { profilKaryawan: { is: { jabatan: { contains: 'ADMIN OPD', mode: 'insensitive' } } } },
          ] },
        ],
      },
      select: {
        id: true, name: true, nrp: true, departemen: true, jabatan: true, role: true, accessKeys: true,
        profilKaryawan: { select: { nik: true, jabatan: true, departemen: { select: { namaDepartemen: true } } } },
      },
      orderBy: [{ departemen: 'asc' }, { name: 'asc' }],
    }).then((rows) => rows.map((user) => ({
      id: user.id,
      name: user.name,
      nrp: user.profilKaryawan?.nik ?? user.nrp,
      departemen: user.profilKaryawan?.departemen.namaDepartemen ?? user.departemen,
      jabatan: user.profilKaryawan?.jabatan ?? user.jabatan,
      role: user.role,
      hakInduksi: {
        bisaJadwalkan: false,
        bisaUnggahBerkas: user.accessKeys.includes(MCU_HAK_UNGGAH_BERKAS_INDUKSI),
      },
    })));
  }

  /** Admin HC hanya dapat menunjuk akun dengan jabatan Admin OPD di PRODUKSI. */
  @Put('petugas-induksi/:id')
  async aturPetugasInduksi(
    @Aktor() aktor: AktorMcu,
    @Param('id') id: string,
    @Body() dto: AturHakPetugasInduksiDto,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    const userId = Number(id);
    if (!Number.isSafeInteger(userId) || userId < 1) throw new BadRequestException('ID akun tidak valid');
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, departemen: true, jabatan: true, accessKeys: true,
        profilKaryawan: { select: { jabatan: true, departemen: { select: { namaDepartemen: true } } } },
      },
    });
    if (!user) throw new NotFoundException('Akun tidak ditemukan');
    const dept = (user.profilKaryawan?.departemen.namaDepartemen ?? user.departemen)?.toLocaleUpperCase('id-ID') ?? '';
    const jabatan = (user.profilKaryawan?.jabatan ?? user.jabatan)?.toLocaleUpperCase('id-ID') ?? '';
    const produksi = dept.includes('PRODUKSI') || dept === 'OPD' || dept === 'PRO';
    if (!produksi || !jabatan.includes('ADMIN OPD')) {
      throw new BadRequestException('Hak unggah lampiran induksi hanya dapat diberikan kepada jabatan Admin OPD di departemen PRODUKSI');
    }
    const keys = user.accessKeys.filter((key) => key !== MCU_HAK_JADWALKAN_INDUKSI && key !== MCU_HAK_UNGGAH_BERKAS_INDUKSI);
    if (dto.bisaUnggahBerkas) keys.push(MCU_HAK_UNGGAH_BERKAS_INDUKSI);
    if (dto.bisaUnggahBerkas && !keys.includes('HC_MCU')) keys.push('HC_MCU');
    await this.prisma.user.update({ where: { id: user.id }, data: { accessKeys: keys } });
    return { id: user.id, hakInduksi: { bisaJadwalkan: false, bisaUnggahBerkas: Boolean(dto.bisaUnggahBerkas) } };
  }

  /**
   * Upload dokumen pendukung (PDF rekomendasi, surat rujukan Dokter).
   * Mengembalikan path relatif untuk disimpan pada record terkait.
   */
  @Post('dokumen/:kategori')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  unggahDokumen(
    @Aktor() aktor: AktorMcu,
    @Param('kategori') kategoriValue: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const kategori = this.berkas.parseKategori(kategoriValue);
    if (kategori === 'induksi-ulang') {
      if (
        !this.akses.punyaPeran(aktor, UserRole.HC, UserRole.ADMIN_DEPT) &&
        !this.akses.punyaHakInduksi(aktor, MCU_HAK_UNGGAH_BERKAS_INDUKSI)
      ) throw new ForbiddenException('Akun ini belum diberi hak untuk mengunggah berkas induksi');
    } else {
      this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER, UserRole.KLINIK, UserRole.ADMIN_DEPT);
    }
    const path = this.berkas.simpan(file, kategori);

    return { path, namaFileAsli: file.originalname ?? null };
  }

  @Get('dokumen-saya/sim')
  async daftarSim(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.KARYAWAN);
    const karyawan = await this.akses.karyawanDariAkun(aktor);
    if (!karyawan) throw new NotFoundException('Akun belum tertaut ke data karyawan');
    return this.prisma.mcuDokumenKaryawan.findMany({
      where: { karyawanId: karyawan.id, jenis: 'SIM' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, namaFileAsli: true, createdAt: true },
    });
  }

  @Post('dokumen-saya/sim')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  async unggahSim(@Aktor() aktor: AktorMcu, @UploadedFile() file: Express.Multer.File) {
    this.akses.wajibPeran(aktor, UserRole.KARYAWAN);
    const karyawan = await this.akses.karyawanDariAkun(aktor);
    if (!karyawan) throw new NotFoundException('Akun belum tertaut ke data karyawan');
    const path = this.berkas.simpan(file, 'sim');
    return this.prisma.mcuDokumenKaryawan.create({
      data: { karyawanId: karyawan.id, jenis: 'SIM', path, namaFileAsli: file.originalname ?? null, diunggahOlehId: aktor.id },
      select: { id: true, namaFileAsli: true, createdAt: true },
    });
  }

  @Get('dokumen-saya/sim/:id/berkas')
  async bukaSim(@Aktor() aktor: AktorMcu, @Param('id') idValue: string, @Res() response: Response) {
    this.akses.wajibPeran(aktor, UserRole.KARYAWAN, UserRole.HC, UserRole.SHE);
    const id = Number(idValue);
    const file = await this.prisma.mcuDokumenKaryawan.findUnique({ where: { id } });
    if (!file) throw new NotFoundException('Dokumen SIM tidak ditemukan');
    if (!this.akses.punyaPeran(aktor, UserRole.HC, UserRole.SHE)) {
      const karyawan = await this.akses.karyawanDariAkun(aktor);
      if (karyawan?.id !== file.karyawanId) throw new NotFoundException('Dokumen SIM tidak ditemukan');
    }
    return response.sendFile(this.berkas.resolveAbsolut(file.path));
  }
}
