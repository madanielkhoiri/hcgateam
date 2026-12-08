import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DatabaseSettlementService } from '../database-settlement/database-settlement.service';
import { DeklarasiService } from './deklarasi.service';

describe('DeklarasiService.ubahStatusDeklarasi — akses', () => {
  it('menolak role yang bukan Admin/Admin HC/Section Head SEBELUM menyentuh database', async () => {
    const findUnique = jest.fn();
    const prisma = { deklarasi: { findUnique } } as unknown as PrismaService;
    const databaseSettlementService = {} as unknown as DatabaseSettlementService;
    const service = new DeklarasiService(prisma, databaseSettlementService);

    await expect(
      service.ubahStatusDeklarasi(1, { status: 'DISETUJUI' } as any, { role: UserRole.KARYAWAN }),
    ).rejects.toThrow(ForbiddenException);
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe('DeklarasiService.hapusDeklarasi', () => {
  it('menghapus data terkait dan mereset penggunaan saldo menjadi nol', async () => {
    const tx = {
      databaseSettlement: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      nota: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      deklarasi: { delete: jest.fn().mockResolvedValue({}) },
      saldo: {
        findUnique: jest.fn().mockResolvedValue({
          id: 9,
          nominalTransfer: 1_000_000,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      deklarasi: {
        findUnique: jest.fn().mockResolvedValue({ id: 5, idSaldo: 9 }),
      },
      nota: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new DeklarasiService(
      prisma,
      {} as DatabaseSettlementService,
    );

    await service.hapusDeklarasi(5, { role: UserRole.FA });

    expect(tx.databaseSettlement.deleteMany).toHaveBeenCalledWith({
      where: { idDeklarasi: 5 },
    });
    expect(tx.nota.deleteMany).toHaveBeenCalledWith({
      where: { idDeklarasi: 5 },
    });
    expect(tx.deklarasi.delete).toHaveBeenCalledWith({ where: { id: 5 } });
    expect(tx.saldo.update).toHaveBeenCalledWith({
      where: { id: 9 },
      data: expect.objectContaining({
        totalPenggunaan: 0,
        sisaSaldo: 0,
        statusSaldo: 'SELESAI',
      }),
    });
  });

  it('menolak penghapusan oleh karyawan', async () => {
    const prisma = {
      deklarasi: { findUnique: jest.fn() },
    } as unknown as PrismaService;
    const service = new DeklarasiService(
      prisma,
      {} as DatabaseSettlementService,
    );

    await expect(
      service.hapusDeklarasi(5, { role: UserRole.KARYAWAN }),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe('DeklarasiService — jejak persetujuan untuk cap APPROVED', () => {
  const buat = (statusAwal: string) => {
    const update = jest.fn(async ({ data }: any) => ({ id: 1, idSaldo: 3, ...data }));
    const prisma = {
      deklarasi: {
        findUnique: jest.fn().mockResolvedValue({ id: 1, idSaldo: 3, status: statusAwal }),
        update,
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ name: 'Rina GL', jabatan: 'Group Leader HCGA' }),
      },
      saldo: {
        findUnique: jest.fn().mockResolvedValue({ id: 3, nominalTransfer: 0 }),
        update: jest.fn().mockResolvedValue({}),
      },
    } as any;
    const settlement = { sinkronkanDariDeklarasi: jest.fn() } as any;
    return { service: new DeklarasiService(prisma, settlement), update };
  };

  it('verifikasi HC menyimpan nama, jabatan, peran & tanggal verifikator', async () => {
    const { service, update } = buat('DIAJUKAN');
    await service.ubahStatusDeklarasi(1, { status: 'DIVERIFIKASI' } as any, {
      id: 7,
      role: UserRole.ADMIN,
    });
    expect(update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        status: 'MENUNGGU_FA',
        diverifikasiOlehId: 7,
        diverifikasiNama: 'Rina GL',
        diverifikasiJabatan: 'Group Leader HCGA',
        diverifikasiPeran: UserRole.ADMIN,
        tanggalDiverifikasi: expect.any(Date),
      }),
    );
  });

  it('penolakan mengosongkan jejak persetujuan lama', async () => {
    const { service, update } = buat('MENUNGGU_FA');
    (service as any).updateStatusSaldoSaatDeklarasiDitolak = jest.fn();
    await service.ubahStatusDeklarasi(
      1,
      { status: 'DITOLAK', alasan_ditolak: 'Nota kurang' } as any,
      { id: 9, role: UserRole.FA },
    );
    expect(update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        status: 'DITOLAK',
        diverifikasiNama: null,
        disetujuiNama: null,
      }),
    );
  });
});
