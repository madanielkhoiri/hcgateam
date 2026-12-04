// ==================================================
// FILE: backend/src/eprom/kontrak/eprom-kontrak.service.ts
// FUNGSI: Pembuatan Kontrak dari Pemenang Tender + membuka Project
// Referensi: alur-workflow-tender-kontrak-project-area.md bagian 4.2.1
// ==================================================

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { JenisTender, StatusTender } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EpromFileService } from '../common/eprom-file.service';
import { EpromProgressService } from '../progress/eprom-progress.service';
import { hitungWaktuKontrak, keTanggal, tanggalHariIniWita } from './kontrak-denda';

export class BuatKontrakDto {
  @Type(() => Number)
  @IsInt()
  tenderId: number;

  @IsString()
  @IsNotEmpty()
  nomorKontrak: string;

  @IsDateString()
  tanggalMulai: string;

  @IsDateString()
  tanggalSelesai: string;
}

export class UbahKontrakDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  nomorKontrak?: string;

  @IsOptional()
  @IsDateString()
  tanggalMulai?: string;

  @IsOptional()
  @IsDateString()
  tanggalSelesai?: string;
}

export class BuatPerpanjanganDto {
  @IsDateString()
  tanggalSelesaiBaru: string;

  @IsOptional()
  @IsString()
  keterangan?: string;
}

export class BukaProjectDto {
  @IsString()
  @IsNotEmpty()
  namaProject: string;
}

@Injectable()
export class EpromKontrakService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly file: EpromFileService,
    private readonly progress: EpromProgressService,
  ) {}

  async daftar() {
    const daftar = await this.prisma.kontrak.findMany({
      where: { vendor: { internal: false } },
      include: {
        tender: { select: { id: true, namaTender: true } },
        vendor: { select: { id: true, namaVendor: true } },
        project: { select: { id: true, namaProject: true } },
        perpanjangan: { orderBy: { urutan: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const hariIni = tanggalHariIniWita();
    return Promise.all(
      daftar.map(async (kontrak) => ({
        ...kontrak,
        waktu: await this.ringkasanWaktu(kontrak, hariIni),
      })),
    );
  }

  /** Nilai project = harga penawaran SPH pemenang (round terakhir). */
  private async nilaiProject(tenderId: number) {
    const sph = await this.prisma.tenderSPH.findFirst({
      where: { tenderId, statusPemenang: true },
      orderBy: { roundKe: 'desc' },
      select: { hargaPenawaran: true },
    });
    return sph?.hargaPenawaran ? Number(sph.hargaPenawaran) : null;
  }

  /** Progres fisik project kontrak + tanggal laporan pertama yang mencapai 100%. */
  private async progresProject(projectId: number | undefined) {
    if (!projectId) return { progressPersen: null, tanggalSelesai100: null };
    const [progressPersen, trend] = await Promise.all([
      this.progress.progresFisikProject(projectId),
      this.progress.trendMingguan(projectId),
    ]);
    const capai100 = trend.find((titik) => Number(titik.actual) >= 100);
    return { progressPersen, tanggalSelesai100: capai100?.bulan ?? null };
  }

  private async ringkasanWaktu(
    kontrak: {
      tenderId: number;
      tanggalSelesai: Date;
      perpanjangan: { tanggalSelesaiBaru: Date }[];
      project: { id: number }[];
    },
    hariIni = tanggalHariIniWita(),
  ) {
    const [nilaiProject, progres] = await Promise.all([
      this.nilaiProject(kontrak.tenderId),
      this.progresProject(kontrak.project[0]?.id),
    ]);
    return hitungWaktuKontrak({
      tanggalSelesaiKontrak: kontrak.tanggalSelesai,
      perpanjangan: kontrak.perpanjangan,
      nilaiProject,
      progressPersen: progres.progressPersen,
      tanggalSelesai100: progres.tanggalSelesai100,
      hariIni,
    });
  }

  /**
   * Perpanjangan waktu: wajib dokumen pendukung dan tanggal baru harus
   * setelah batas selesai yang berlaku sekarang.
   */
  async tambahPerpanjangan(
    kontrakId: number,
    dto: BuatPerpanjanganDto,
    inputFiles: Express.Multer.File[] | Express.Multer.File = [],
    aktorId?: number,
  ) {
    const kontrak = await this.prisma.kontrak.findUnique({
      where: { id: kontrakId },
      include: { perpanjangan: { orderBy: { urutan: 'asc' } } },
    });
    if (!kontrak) {
      throw new NotFoundException('Kontrak tidak ditemukan');
    }

    const files = (Array.isArray(inputFiles) ? inputFiles : [inputFiles]).filter(Boolean);
    if (files.length === 0) {
      throw new BadRequestException('Dokumen perpanjangan wajib diupload');
    }

    const terakhir = kontrak.perpanjangan.at(-1);
    const batasSekarang = keTanggal(terakhir?.tanggalSelesaiBaru ?? kontrak.tanggalSelesai);
    const tanggalBaru = dto.tanggalSelesaiBaru.slice(0, 10);
    if (tanggalBaru <= batasSekarang) {
      throw new BadRequestException(
        `Tanggal perpanjangan harus setelah batas selesai saat ini (${batasSekarang})`,
      );
    }

    const urutan = (terakhir?.urutan ?? 0) + 1;
    const simpanan = files.map((file) =>
      this.file.simpanDokumen(file, `tender/${kontrak.tenderId}/kontrak/perpanjangan-${urutan}`),
    );

    return this.prisma.kontrakPerpanjangan.create({
      data: {
        kontrakId,
        urutan,
        tanggalSelesaiLama: new Date(batasSekarang),
        tanggalSelesaiBaru: new Date(tanggalBaru),
        keterangan: dto.keterangan?.trim() || null,
        files: simpanan,
        dibuatOlehId: aktorId ?? null,
      },
    });
  }

  /** Hanya perpanjangan terakhir yang boleh dihapus (agar urutan tetap rapi). */
  async hapusPerpanjangan(kontrakId: number, perpanjanganId: number) {
    const terakhir = await this.prisma.kontrakPerpanjangan.findFirst({
      where: { kontrakId },
      orderBy: { urutan: 'desc' },
    });
    if (!terakhir || terakhir.id !== perpanjanganId) {
      throw new BadRequestException('Hanya perpanjangan terakhir yang dapat dihapus');
    }
    await this.prisma.kontrakPerpanjangan.delete({ where: { id: perpanjanganId } });
    return { message: 'Perpanjangan berhasil dihapus' };
  }

  async detail(id: number) {
    const kontrak = await this.prisma.kontrak.findUnique({
      where: { id },
      include: {
        tender: true,
        vendor: true,
        project: true,
      },
    });

    if (!kontrak) {
      throw new NotFoundException('Kontrak tidak ditemukan');
    }

    return kontrak;
  }

  async buat(
    dto: BuatKontrakDto,
    inputFiles: Express.Multer.File[] | Express.Multer.File = [],
  ) {
    const tender = await this.prisma.tenderProcess.findUnique({
      where: { id: dto.tenderId },
      include: { sph: { where: { statusPemenang: true } }, kontrak: true },
    });

    if (!tender) {
      throw new NotFoundException('Tender tidak ditemukan');
    }

    if (tender.jenisTender === JenisTender.INTERNAL) {
      throw new BadRequestException('Tender Internal tidak memiliki proses Kontrak');
    }

    if (tender.status !== StatusTender.SELESAI || tender.sph.length === 0) {
      throw new BadRequestException(
        'Tender belum memiliki pemenang, Kontrak belum dapat dibuat',
      );
    }

    if (tender.kontrak) {
      throw new BadRequestException('Kontrak untuk tender ini sudah dibuat');
    }

    if (new Date(dto.tanggalSelesai) < new Date(dto.tanggalMulai)) {
      throw new BadRequestException('Tanggal Selesai tidak boleh sebelum Tanggal Mulai');
    }

    const vendorId = tender.sph[0].vendorId;
    const files = Array.isArray(inputFiles) ? inputFiles : [inputFiles];
    const fileKontrakFiles = files.map((file) =>
      this.file.simpanDokumen(file, `tender/${dto.tenderId}/kontrak`),
    );
    const fileKontrak = fileKontrakFiles[0] ?? null;

    return this.prisma.kontrak.create({
      data: {
        tenderId: dto.tenderId,
        vendorId,
        nomorKontrak: dto.nomorKontrak.trim(),
        fileKontrak,
        fileKontrakFiles,
        tanggalMulai: new Date(dto.tanggalMulai),
        tanggalSelesai: new Date(dto.tanggalSelesai),
      },
    });
  }

  async ubah(
    id: number,
    dto: UbahKontrakDto,
    inputFiles: Express.Multer.File[] | Express.Multer.File = [],
  ) {
    const kontrak = await this.detail(id);

    const tanggalMulaiBaru = dto.tanggalMulai !== undefined ? new Date(dto.tanggalMulai) : kontrak.tanggalMulai;
    const tanggalSelesaiBaru =
      dto.tanggalSelesai !== undefined ? new Date(dto.tanggalSelesai) : kontrak.tanggalSelesai;

    if (tanggalSelesaiBaru < tanggalMulaiBaru) {
      throw new BadRequestException('Tanggal Selesai tidak boleh sebelum Tanggal Mulai');
    }

    const files = Array.isArray(inputFiles) ? inputFiles : [inputFiles];
    const fileKontrakFiles = files.length
      ? files.map((file) => this.file.simpanDokumen(file, `tender/${kontrak.tenderId}/kontrak`))
      : undefined;
    const fileKontrak = fileKontrakFiles?.[0];

    return this.prisma.kontrak.update({
      where: { id },
      data: {
        ...(dto.nomorKontrak !== undefined ? { nomorKontrak: dto.nomorKontrak.trim() } : {}),
        ...(dto.tanggalMulai !== undefined ? { tanggalMulai: tanggalMulaiBaru } : {}),
        ...(dto.tanggalSelesai !== undefined ? { tanggalSelesai: tanggalSelesaiBaru } : {}),
        ...(fileKontrakFiles !== undefined ? { fileKontrak, fileKontrakFiles } : {}),
      },
    });
  }

  async hapus(id: number) {
    const kontrak = await this.prisma.kontrak.findUnique({
      where: { id },
      include: { _count: { select: { project: true } } },
    });

    if (!kontrak) {
      throw new NotFoundException('Kontrak tidak ditemukan');
    }

    if (kontrak._count.project > 0) {
      throw new BadRequestException(
        'Kontrak ini sudah membuka Project, tidak dapat dihapus',
      );
    }

    await this.prisma.kontrak.delete({ where: { id } });

    return { message: 'Kontrak berhasil dihapus' };
  }

  async bukaProject(kontrakId: number, dto: BukaProjectDto) {
    await this.detail(kontrakId);

    return this.prisma.project.create({
      data: {
        kontrakId,
        namaProject: dto.namaProject.trim(),
      },
    });
  }
}
