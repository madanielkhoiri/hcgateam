// ==================================================
// FILE: backend/src/deklarasi-dinas/bantuan/deklarasi-akses.service.ts
// FUNGSI: Penjaga kepemilikan data Deklarasi Dinas.
//
// Sebelumnya endpoint baca/ubah (deklarasi, nota, saldo, pengajuan,
// database settlement) hanya dicek accessKey HC_DEKLARASI - dimiliki
// semua karyawan - sehingga karyawan bisa membaca bahkan mengubah data
// karyawan lain (mis. nominal nota orang lain).
//
// Aturan:
// - Penyetuju (ROLE_PENYETUJU_DEKLARASI) boleh semua data.
// - Akun lain hanya data miliknya sendiri. Data orang lain dijawab
//   404 "tidak ditemukan" agar keberadaannya tidak bocor.
// ==================================================

import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { unlink } from 'fs/promises';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLE_PENYETUJU_DEKLARASI } from './deklarasi-akses.bantuan';

export type AktorDeklarasi = { id: number; role: UserRole };

export function apakahPenyetujuDeklarasi(aktor: AktorDeklarasi | undefined | null) {
  return !!aktor && ROLE_PENYETUJU_DEKLARASI.includes(aktor.role);
}

@Injectable()
export class DeklarasiAksesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Endpoint khusus pengelola (daftar semua data, buat pengajuan/saldo). */
  wajibPenyetuju(aktor: AktorDeklarasi) {
    if (!apakahPenyetujuDeklarasi(aktor)) {
      throw new ForbiddenException(
        'Aksi ini hanya dapat dilakukan oleh Admin/Admin HC/GL R&D/Section Head/PJO/FA',
      );
    }
  }

  private wajibMilik(aktor: AktorDeklarasi, idPemilik: number | null | undefined, pesan: string) {
    if (apakahPenyetujuDeklarasi(aktor)) return;
    if (!idPemilik || Number(idPemilik) !== Number(aktor?.id)) {
      throw new NotFoundException(pesan);
    }
  }

  /** Data per pengguna (/x/pengguna/:id): diri sendiri atau penyetuju. */
  wajibAksesPengguna(aktor: AktorDeklarasi, idPengguna: number) {
    this.wajibMilik(aktor, idPengguna, 'Data tidak ditemukan.');
  }

  async wajibAksesDeklarasi(aktor: AktorDeklarasi, idDeklarasi: number) {
    if (apakahPenyetujuDeklarasi(aktor)) return;
    const data = Number.isInteger(idDeklarasi)
      ? await this.prisma.deklarasi.findUnique({ where: { id: idDeklarasi }, select: { idPengguna: true } })
      : null;
    this.wajibMilik(aktor, data?.idPengguna, 'Deklarasi tidak ditemukan.');
  }

  async wajibAksesNota(aktor: AktorDeklarasi, idNota: number) {
    if (apakahPenyetujuDeklarasi(aktor)) return;
    const nota = Number.isInteger(idNota)
      ? await this.prisma.nota.findUnique({ where: { id: idNota }, select: { idDeklarasi: true } })
      : null;
    const deklarasi = nota
      ? await this.prisma.deklarasi.findUnique({ where: { id: nota.idDeklarasi }, select: { idPengguna: true } })
      : null;
    this.wajibMilik(aktor, deklarasi?.idPengguna, 'Nota tidak ditemukan.');
  }

  async wajibAksesSaldo(aktor: AktorDeklarasi, idSaldo: number) {
    if (apakahPenyetujuDeklarasi(aktor)) return;
    const data = Number.isInteger(idSaldo)
      ? await this.prisma.saldo.findUnique({ where: { id: idSaldo }, select: { idPengguna: true } })
      : null;
    this.wajibMilik(aktor, data?.idPengguna, 'Saldo tidak ditemukan.');
  }

  async wajibAksesPengajuan(aktor: AktorDeklarasi, idPengajuan: number) {
    if (apakahPenyetujuDeklarasi(aktor)) return;
    const data = Number.isInteger(idPengajuan)
      ? await this.prisma.pengajuan.findUnique({ where: { id: idPengajuan }, select: { idPengguna: true } })
      : null;
    this.wajibMilik(aktor, data?.idPengguna, 'Pengajuan tidak ditemukan.');
  }

  /**
   * Untuk endpoint upload: multer sudah menyimpan file sebelum controller
   * jalan, jadi file dibuang lagi bila akses ditolak.
   */
  async denganBuangFile<T>(file: { path?: string } | undefined, cek: () => Promise<T> | T): Promise<T> {
    try {
      return await cek();
    } catch (error) {
      if (file?.path) await unlink(file.path).catch(() => undefined);
      throw error;
    }
  }
}
