// ==================================================
// FILE: backend/src/mcu/common/mcu-peran.controller.ts
// FUNGSI: Info role MCU akun sendiri & upload dokumen MCU
// Referensi: Bagian 2 alur-workflow-mcu-periodik-v3.md
// Satu akun = satu role; pengaturan role dilakukan Administrator
// lewat halaman Manajemen Akun (kolom Role), bukan di sini.
// ==================================================

import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import {
  LABEL_PERAN,
  McuAksesService,
} from './mcu-akses.service';
import { Aktor } from './mcu-aktor';
import type { AktorMcu } from './mcu-aktor';
import { McuFileService } from './mcu-file.service';
import { PrismaService } from '../../prisma/prisma.service';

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
        bisaJadwalkan: await this.akses.bolehJadwalkanInduksi(aktor),
        bisaUnggahBerkas: await this.akses.bolehUnggahBerkasInduksi(aktor),
      },
    };
  }

  /** Daftar Admin OPD/Admin Plant yang bertugas mengunggah lampiran induksi. */
  @Get('petugas-induksi')
  async daftarPetugasInduksi(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    const rows = await this.prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { jabatan: { contains: 'ADMIN OPD', mode: 'insensitive' } },
          { jabatan: { contains: 'OPD ADMIN', mode: 'insensitive' } },
          { jabatan: { contains: 'ADMIN PLANT', mode: 'insensitive' } },
          { jabatan: { contains: 'PLANT ADMIN', mode: 'insensitive' } },
          { profilKaryawan: { is: { OR: [
            { jabatan: { contains: 'ADMIN OPD', mode: 'insensitive' } },
            { jabatan: { contains: 'OPD ADMIN', mode: 'insensitive' } },
            { jabatan: { contains: 'ADMIN PLANT', mode: 'insensitive' } },
            { jabatan: { contains: 'PLANT ADMIN', mode: 'insensitive' } },
          ] } } },
        ],
      },
      select: {
        id: true, name: true, nrp: true, departemen: true, jabatan: true, role: true, isActive: true,
        profilKaryawan: { select: { nik: true, jabatan: true, departemen: { select: { namaDepartemen: true } } } },
      },
      orderBy: [{ departemen: 'asc' }, { name: 'asc' }],
    });
    return rows.map((user) => {
      const departemen = user.departemen?.trim() || user.profilKaryawan?.departemen.namaDepartemen;
      const kode = departemen?.trim().toLocaleUpperCase('id-ID');
      const namaDepartemen = ['OPD', 'PRO'].includes(kode ?? '') ? 'PRODUKSI' : kode === 'PLT' ? 'PLANT' : departemen;
      const jabatan = user.jabatan?.trim() || user.profilKaryawan?.jabatan;
      const jabatanNormal = (jabatan ?? '').toLocaleUpperCase('id-ID').replace(/[._-]+/g, ' ');
      const deptProduksi = namaDepartemen?.toLocaleUpperCase('id-ID') === 'PRODUKSI';
      const deptPlant = namaDepartemen?.toLocaleUpperCase('id-ID') === 'PLANT';
      const petugasBerkas = (deptProduksi && /\bADMIN\s+OPD\b|\bOPD\s+ADMIN\b/.test(jabatanNormal)) ||
        (deptPlant && /\bADMIN\s+PLANT\b|\bPLANT\s+ADMIN\b/.test(jabatanNormal));
      return {
        id: user.id,
        name: user.name,
        nrp: user.profilKaryawan?.nik ?? user.nrp,
        departemen: namaDepartemen,
        jabatan,
        role: user.role,
        hakInduksi: { bisaJadwalkan: false, bisaUnggahBerkas: petugasBerkas },
      };
    }).filter((user) => user.hakInduksi.bisaUnggahBerkas);
  }

  /**
   * Upload dokumen pendukung (PDF rekomendasi, surat rujukan Dokter).
   * Mengembalikan path relatif untuk disimpan pada record terkait.
   */
  @Post('dokumen/:kategori')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  async unggahDokumen(
    @Aktor() aktor: AktorMcu,
    @Param('kategori') kategoriValue: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const kategori = this.berkas.parseKategori(kategoriValue);
    if (kategori === 'induksi-ulang') {
      if (!(await this.akses.bolehUnggahBerkasInduksi(aktor)) && !(await this.akses.bolehJadwalkanInduksi(aktor))) {
        await this.akses.wajibBolehUnggahBerkasInduksi(aktor);
      }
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
