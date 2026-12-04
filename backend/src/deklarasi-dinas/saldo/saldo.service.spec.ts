import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SaldoService } from './saldo.service';

describe('SaldoService.ubahStatusBuktiPengembalian — akses', () => {
  it('menolak role yang bukan Admin/Admin HC/Section Head SEBELUM menyentuh database', async () => {
    const findUnique = jest.fn();
    const prisma = { saldo: { findUnique } } as unknown as PrismaService;
    const service = new SaldoService(prisma);

    await expect(
      service.ubahStatusBuktiPengembalian(1, 'DISETUJUI', undefined, { role: UserRole.KARYAWAN }),
    ).rejects.toThrow(ForbiddenException);
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe('SaldoService.buatSaldo - mencegah saldo aktif ganda', () => {
  it('menolak saldo baru jika saldo aktif belum selesai dideklarasikan', async () => {
    const prisma = {
      saldo: { findFirst: jest.fn().mockResolvedValue({ id: 8 }) },
      deklarasi: { findFirst: jest.fn().mockResolvedValue({ id: 9, status: 'DRAFT' }) },
    } as unknown as PrismaService;
    const service = new SaldoService(prisma);

    await expect(service.buatSaldo({
      id_pengguna: 10,
      nominal_transfer: 100000,
      jenis_saldo: 'PERJALANAN_DINAS',
      tanggal_transfer: '2026-10-18',
    } as any)).rejects.toThrow(BadRequestException);
  });
});

describe('SaldoService - saldo dari deklarasi yang sudah dihapus tidak ditampilkan', () => {
  const daftar = [
    { id: 1, statusSaldo: 'AKTIF', totalPenggunaan: 0 }, // baru ditransfer, belum dideklarasikan
    { id: 2, statusSaldo: 'SELESAI', totalPenggunaan: 0 }, // deklarasinya dihapus
    { id: 3, statusSaldo: 'SELESAI', totalPenggunaan: 500000 }, // selesai normal
    { id: 4, statusSaldo: 'SELESAI', totalPenggunaan: 0 }, // selesai, deklarasi masih ada
  ];

  function buat() {
    const prisma = {
      saldo: { findMany: jest.fn().mockResolvedValue(daftar) },
      deklarasi: { findMany: jest.fn().mockResolvedValue([{ idSaldo: 4 }]) },
    } as unknown as PrismaService;
    return new SaldoService(prisma);
  }

  it('laporan (semua saldo) membuang saldo SELESAI tanpa deklarasi & pemakaian 0', async () => {
    const hasil = await buat().ambilSemuaSaldo();
    expect(hasil.map((s) => s.id)).toEqual([1, 3, 4]);
  });

  it('riwayat saldo karyawan juga membuangnya', async () => {
    const hasil = await buat().ambilSaldoBerdasarkanPengguna(10);
    expect(hasil.map((s) => s.id)).toEqual([1, 3, 4]);
  });
});
