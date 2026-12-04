import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DeklarasiAksesService } from './deklarasi-akses.service';

function buat(pemilik: { deklarasi?: number | null; nota?: number | null; saldo?: number | null; pengajuan?: number | null } = {}) {
  const prisma = {
    deklarasi: { findUnique: jest.fn().mockResolvedValue(pemilik.deklarasi === null ? null : { idPengguna: pemilik.deklarasi ?? 10 }) },
    nota: { findUnique: jest.fn().mockResolvedValue(pemilik.nota === null ? null : { idDeklarasi: 5 }) },
    saldo: { findUnique: jest.fn().mockResolvedValue(pemilik.saldo === null ? null : { idPengguna: pemilik.saldo ?? 10 }) },
    pengajuan: { findUnique: jest.fn().mockResolvedValue(pemilik.pengajuan === null ? null : { idPengguna: pemilik.pengajuan ?? 10 }) },
  } as unknown as PrismaService;
  return { akses: new DeklarasiAksesService(prisma), prisma };
}

const KARYAWAN = { id: 10, role: UserRole.KARYAWAN };
const KARYAWAN_LAIN = { id: 99, role: UserRole.KARYAWAN };
const FA = { id: 3, role: UserRole.FA };

describe('DeklarasiAksesService', () => {
  it('penyetuju boleh semua, tanpa query kepemilikan', async () => {
    const { akses, prisma } = buat();
    await expect(akses.wajibAksesDeklarasi(FA, 1)).resolves.toBeUndefined();
    expect(prisma.deklarasi.findUnique).not.toHaveBeenCalled();
    expect(() => akses.wajibPenyetuju(FA)).not.toThrow();
  });

  it('karyawan boleh data miliknya sendiri', async () => {
    const { akses } = buat();
    await expect(akses.wajibAksesDeklarasi(KARYAWAN, 1)).resolves.toBeUndefined();
    await expect(akses.wajibAksesNota(KARYAWAN, 1)).resolves.toBeUndefined();
    await expect(akses.wajibAksesSaldo(KARYAWAN, 1)).resolves.toBeUndefined();
    await expect(akses.wajibAksesPengajuan(KARYAWAN, 1)).resolves.toBeUndefined();
    expect(() => akses.wajibAksesPengguna(KARYAWAN, 10)).not.toThrow();
  });

  it('data karyawan lain dijawab 404 (tidak membocorkan keberadaan data)', async () => {
    const { akses } = buat();
    await expect(akses.wajibAksesDeklarasi(KARYAWAN_LAIN, 1)).rejects.toThrow(NotFoundException);
    await expect(akses.wajibAksesNota(KARYAWAN_LAIN, 1)).rejects.toThrow(NotFoundException);
    await expect(akses.wajibAksesSaldo(KARYAWAN_LAIN, 1)).rejects.toThrow(NotFoundException);
    await expect(akses.wajibAksesPengajuan(KARYAWAN_LAIN, 1)).rejects.toThrow(NotFoundException);
    expect(() => akses.wajibAksesPengguna(KARYAWAN_LAIN, 10)).toThrow(NotFoundException);
  });

  it('data yang tidak ada juga 404 untuk karyawan', async () => {
    const { akses } = buat({ deklarasi: null, nota: null });
    await expect(akses.wajibAksesDeklarasi(KARYAWAN, 1)).rejects.toThrow(NotFoundException);
    await expect(akses.wajibAksesNota(KARYAWAN, 1)).rejects.toThrow(NotFoundException);
  });

  it('endpoint pengelola menolak karyawan dengan 403', () => {
    const { akses } = buat();
    expect(() => akses.wajibPenyetuju(KARYAWAN)).toThrow(ForbiddenException);
  });

  it('denganBuangFile meneruskan error dan tidak gagal walau file tidak ada', async () => {
    const { akses } = buat();
    await expect(
      akses.denganBuangFile({ path: 'Z:/tidak/ada.png' }, () => {
        throw new NotFoundException('x');
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
