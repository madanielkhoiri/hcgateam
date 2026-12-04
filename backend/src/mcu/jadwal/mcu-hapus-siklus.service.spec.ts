import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StatusInduksiUlang, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuFileService } from '../common/mcu-file.service';
import { McuKaryawanService } from '../karyawan/mcu-karyawan.service';
import { McuHapusSiklusService } from './mcu-hapus-siklus.service';

const aktor = (role: UserRole): AktorMcu => ({ id: 1, username: 'x', role });
const TGL = new Date('2026-12-04T12:00:00.000Z');

function jadwalFixture(over: { induksi?: StatusInduksiUlang | null; mcuTerakhir?: Date | null; isiSurat?: number } = {}) {
  return {
    id: 10,
    karyawanId: 7,
    tanggalMcu: TGL,
    karyawan: { id: 7, nama: 'Shaffa', tanggalMcuTerakhir: over.mcuTerakhir === undefined ? TGL : over.mcuTerakhir },
    suratPengantar: { id: 5, filePdf: null, _count: { jadwalMcu: over.isiSurat ?? 1 } },
    hasilMcu: {
      fileHasilMcu: 'mcu/hasil/a.pdf',
      rekomendasi: [
        {
          filePdfRekomendasi: 'mcu/rekomendasi/b.pdf',
          suratRujukanFu: null,
          induksiUlang: over.induksi === null ? null : { id: 3, status: over.induksi ?? StatusInduksiUlang.SELESAI },
          followUp: null,
        },
      ],
    },
  };
}

function buat(over: { jadwal?: unknown; sebelumnya?: unknown } = {}) {
  const tx = {
    jadwalMcu: { delete: jest.fn().mockResolvedValue({}) },
    suratPengantar: { delete: jest.fn().mockResolvedValue({}) },
    induksiUlang: { findFirst: jest.fn().mockResolvedValue(over.sebelumnya ?? null) },
    karyawan: { update: jest.fn().mockResolvedValue({ tanggalMcuExpired: null }) },
  };
  const prisma = {
    jadwalMcu: { findUnique: jest.fn().mockResolvedValue('jadwal' in over ? over.jadwal : jadwalFixture()) },
    $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(tx)),
  } as unknown as PrismaService;
  const berkas = { hapusBanyak: jest.fn().mockReturnValue(2) } as unknown as McuFileService;
  const karyawanService = {
    perbaruiMasaBerlaku: jest.fn().mockResolvedValue({ tanggalMcuExpired: new Date('2026-06-01T12:00:00.000Z') }),
  } as unknown as McuKaryawanService;
  return { service: new McuHapusSiklusService(prisma, berkas, karyawanService), tx, berkas, karyawanService };
}

describe('McuHapusSiklusService', () => {
  it('hanya Admin Utama (ADMIN / SUPER_ADMIN)', async () => {
    const { service, tx } = buat();
    for (const role of [UserRole.HC, UserRole.SHE, UserRole.DOKTER, UserRole.ADMIN_DEPT, UserRole.GRUP_LEADER_COMBEN]) {
      await expect(service.hapusSiklus(10, aktor(role))).rejects.toThrow(ForbiddenException);
    }
    expect(tx.jadwalMcu.delete).not.toHaveBeenCalled();
  });

  it('jadwal tidak ada -> 404', async () => {
    const { service } = buat({ jadwal: null });
    await expect(service.hapusSiklus(10, aktor(UserRole.SUPER_ADMIN))).rejects.toThrow(NotFoundException);
  });

  it('menghapus jadwal (cascade), surat yang hanya berisi jadwal ini, dan file medis', async () => {
    const { service, tx, berkas } = buat();
    await service.hapusSiklus(10, aktor(UserRole.SUPER_ADMIN));
    expect(tx.jadwalMcu.delete).toHaveBeenCalledWith({ where: { id: 10 } });
    expect(tx.suratPengantar.delete).toHaveBeenCalledWith({ where: { id: 5 } });
    expect(berkas.hapusBanyak).toHaveBeenCalledWith(expect.arrayContaining(['mcu/hasil/a.pdf', 'mcu/rekomendasi/b.pdf']));
  });

  it('surat yang masih berisi jadwal lain tidak ikut dihapus', async () => {
    const { service, tx } = buat({ jadwal: jadwalFixture({ isiSurat: 3 }) });
    await service.hapusSiklus(10, aktor(UserRole.ADMIN));
    expect(tx.suratPengantar.delete).not.toHaveBeenCalled();
  });

  it('masa berlaku dikembalikan ke siklus selesai sebelumnya', async () => {
    const tglLama = new Date('2025-06-01T12:00:00.000Z');
    const { service, karyawanService } = buat({
      sebelumnya: { rekomendasiPemic: { hasilMcu: { jadwalMcu: { tanggalMcu: tglLama } } } },
    });
    const hasil = await service.hapusSiklus(10, aktor(UserRole.SUPER_ADMIN));
    expect(karyawanService.perbaruiMasaBerlaku).toHaveBeenCalledWith(7, tglLama, expect.anything());
    expect(hasil.message).toContain('dikembalikan ke siklus sebelumnya');
  });

  it('tanpa siklus lain -> masa berlaku dikosongkan', async () => {
    const { service, tx } = buat();
    const hasil = await service.hapusSiklus(10, aktor(UserRole.SUPER_ADMIN));
    expect(tx.karyawan.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { tanggalMcuTerakhir: null, tanggalMcuExpired: null, tanggalMcuBerikutnya: null } }),
    );
    expect(hasil.message).toContain('dikosongkan');
  });

  it('masa berlaku tidak disentuh bila induksi belum selesai atau berasal dari siklus lain', async () => {
    for (const jadwal of [jadwalFixture({ induksi: StatusInduksiUlang.TERJADWAL }), jadwalFixture({ mcuTerakhir: new Date('2027-01-01T12:00:00.000Z') })]) {
      const { service, tx, karyawanService } = buat({ jadwal });
      const hasil = await service.hapusSiklus(10, aktor(UserRole.SUPER_ADMIN));
      expect(tx.karyawan.update).not.toHaveBeenCalled();
      expect(karyawanService.perbaruiMasaBerlaku).not.toHaveBeenCalled();
      expect(hasil.message).toContain('tidak berubah');
    }
  });
});
