// ==================================================
// FILE: backend/src/mcu/common/mcu-log-akses.service.ts
// FUNGSI: Catat & tampilkan siapa membuka file medis MCU (hasil MCU,
// hasil Follow Up, surat rujukan) milik karyawan siapa dan kapan.
// Log hanya bisa dilihat HC, Admin, dan Dokter.
// ==================================================

import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AktorMcu } from './mcu-aktor';

export type JenisFileMedis =
  | 'HASIL_MCU'
  | 'HASIL_FU'
  | 'SURAT_RUJUKAN'
  | 'PDF_REKOMENDASI'
  | 'COF'
  | 'SUK'
  | 'INDUKSI_LAMPIRAN'
  | 'INDUKSI_BUKTI';

/** Role yang boleh melihat log akses (Admin Utama/Admin ikut lewat role portal). */
const ROLE_LIHAT_LOG: UserRole[] = [
  UserRole.HC,
  UserRole.DOKTER,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
];

@Injectable()
export class McuLogAksesService {
  private readonly logger = new Logger(McuLogAksesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Catat 1 akses file. Gagal mencatat tidak boleh menggagalkan unduhan
   * (cukup dicatat di log server).
   */
  async catat(
    aktor: AktorMcu,
    jenisFile: JenisFileMedis,
    refId: number,
    karyawan: { id: number; nama: string; nik: string } | null,
  ): Promise<void> {
    try {
      const akun = await this.prisma.user.findUnique({
        where: { id: aktor.id },
        select: { name: true, role: true },
      });

      await this.prisma.logAksesFileMcu.create({
        data: {
          userId: aktor.id,
          namaUser: akun?.name ?? aktor.username ?? `Akun #${aktor.id}`,
          roleUser: akun?.role ?? aktor.role,
          jenisFile,
          refId,
          karyawanId: karyawan?.id ?? null,
          namaKaryawan: karyawan?.nama ?? null,
          nikKaryawan: karyawan?.nik ?? null,
        },
      });
    } catch (error) {
      this.logger.error(`Gagal mencatat akses file ${jenisFile} #${refId}`, error as Error);
    }
  }

  /** Daftar log terbaru (maks 500), bisa difilter nama/NIK karyawan atau pembuka. */
  async daftar(
    aktor: AktorMcu,
    filter: { cari?: string; jenisFile?: string; dari?: string; sampai?: string },
  ) {
    // Role asli akun (bukan peran turunan MCU) — Grup Leader Comben yang
    // dipetakan ke HC di modul MCU tetap boleh karena perannya HC.
    if (!ROLE_LIHAT_LOG.includes(aktor.role)) {
      throw new ForbiddenException('Log akses file medis hanya dapat dilihat HC, Admin, dan Dokter');
    }

    const cari = filter.cari?.trim();
    const where: Prisma.LogAksesFileMcuWhereInput = {
      ...(filter.jenisFile ? { jenisFile: filter.jenisFile } : {}),
      ...(cari
        ? {
            OR: [
              { namaKaryawan: { contains: cari, mode: 'insensitive' } },
              { nikKaryawan: { contains: cari, mode: 'insensitive' } },
              { namaUser: { contains: cari, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(filter.dari || filter.sampai
        ? {
            createdAt: {
              ...(filter.dari ? { gte: new Date(`${filter.dari}T00:00:00`) } : {}),
              ...(filter.sampai ? { lte: new Date(`${filter.sampai}T23:59:59.999`) } : {}),
            },
          }
        : {}),
    };

    return this.prisma.logAksesFileMcu.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }
}
