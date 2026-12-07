import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StatusPendaftaran, StatusSuratPengantar, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import { McuSuratService } from './mcu-surat.service';

function aktor(role: UserRole, id = 1): AktorMcu {
  return { id, role, username: 'test' };
}

function jadwalFixture(id: number, overrides: Partial<{ suratPengantarId: number | null; statusPendaftaran: StatusPendaftaran }> = {}) {
  return {
    id,
    suratPengantarId: 'suratPengantarId' in overrides ? overrides.suratPengantarId : null,
    statusPendaftaran: overrides.statusPendaftaran ?? StatusPendaftaran.DRAFT,
  };
}

function suratFixture(overrides: Partial<{ status: StatusSuratPengantar }> = {}) {
  return {
    id: 1,
    nomorSurat: '01/S-Out/HCGA/PPA-Adw/I/2026',
    status: overrides.status ?? StatusSuratPengantar.DRAFT,
    klinik: { id: 5, namaKlinik: 'Klinik A', terkoneksi: false, akunId: null },
    jadwalMcu: [{ karyawan: { nik: '1', nama: 'Budi', akunId: 70, email: 'b@x.com' }, departemen: { namaDepartemen: 'GA' }, jenisPemeriksaan: 'Berkala', tanggalMcu: new Date() }],
    tanggalTerbit: new Date(),
    catatan: null,
  };
}

function buatService(overrides: {
  klinik?: unknown;
  jadwalList?: unknown[];
  suratTerakhir?: unknown;
  suratCreate?: jest.Mock;
  jadwalUpdateDalamTx?: jest.Mock;
  suratDetail?: unknown;
  suratUpdate?: jest.Mock;
} = {}) {
  const suratCreate = overrides.suratCreate ?? jest.fn(({ data }) => Promise.resolve({ id: 1, ...data }));
  const jadwalUpdateDalamTx = overrides.jadwalUpdateDalamTx ?? jest.fn().mockResolvedValue({});
  const suratUpdate = overrides.suratUpdate ?? jest.fn(({ data }) => Promise.resolve({ ...(suratFixture() as object), ...data }));
  const suratFindFirst = jest.fn().mockResolvedValue(overrides.suratTerakhir ?? null);

  const prisma = {
    klinik: { findUnique: jest.fn().mockResolvedValue('klinik' in overrides ? overrides.klinik : { id: 5 }) },
    jadwalMcu: {
      findMany: jest.fn().mockResolvedValue(overrides.jadwalList ?? [jadwalFixture(1), jadwalFixture(2)]),
    },
    suratPengantar: {
      findFirst: suratFindFirst,
      findUnique: jest.fn().mockResolvedValue('suratDetail' in overrides ? overrides.suratDetail : suratFixture()),
      update: suratUpdate,
    },
    $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
      callback({
        suratPengantar: { findFirst: suratFindFirst, create: suratCreate },
        jadwalMcu: { update: jadwalUpdateDalamTx },
      }),
    ),
  } as unknown as PrismaService;

  const akses = new McuAksesService(prisma);
  const notifikasi = {
    kirimBanyak: jest.fn().mockResolvedValue(undefined),
    duaKanal: jest.fn().mockReturnValue([]),
  } as unknown as McuNotifikasiService;

  const service = new McuSuratService(prisma, akses, notifikasi);

  return { service, suratCreate, jadwalUpdateDalamTx, suratUpdate };
}

const DTO_DASAR = {
  klinikId: 5,
  jadwal: [{ jadwalMcuId: 1, jenisPemeriksaan: 'Berkala', tanggalMcu: '2026-01-10' }],
};

describe('McuSuratService.terbitkan — validasi', () => {
  it('menolak role selain HC', async () => {
    const { service } = buatService();

    await expect(service.terbitkan(DTO_DASAR as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('melempar NotFoundException kalau klinik tidak ada', async () => {
    const { service } = buatService({ klinik: null, jadwalList: [jadwalFixture(1)] });

    await expect(service.terbitkan(DTO_DASAR as any, aktor(UserRole.HC))).rejects.toThrow(NotFoundException);
  });

  it('klinik tujuan otomatis dari klinik di Jadwal MCU (tanpa memilih klinik)', async () => {
    const { service } = buatService({ jadwalList: [{ ...jadwalFixture(1), klinikId: 5, karyawan: { nama: 'Budi' }, klinik: { namaKlinik: 'A' } }] });
    const prisma = (service as any).prisma;
    jest.spyOn(service, 'cetakUlang').mockResolvedValue({} as never);
    jest.spyOn(service, 'kirim').mockResolvedValue({} as never);
    await service.terbitkan({ jadwal: DTO_DASAR.jadwal } as any, aktor(UserRole.HC));
    expect(prisma.klinik.findUnique).toHaveBeenCalledWith({ where: { id: 5 } });
  });

  it('menolak jadwal dari klinik berbeda dalam satu surat', async () => {
    const { service } = buatService({
      jadwalList: [
        { ...jadwalFixture(1), klinikId: 5, karyawan: { nama: 'Budi' }, klinik: { namaKlinik: 'A' } },
        { ...jadwalFixture(2), klinikId: 7, karyawan: { nama: 'Sari' }, klinik: { namaKlinik: 'B' } },
      ],
    });
    await expect(
      service.terbitkan(
        { jadwal: [...DTO_DASAR.jadwal, { jadwalMcuId: 2, jenisPemeriksaan: 'Berkala', tanggalMcu: '2026-01-10' }] } as any,
        aktor(UserRole.HC),
      ),
    ).rejects.toThrow('klinik berbeda');
  });

  it('menolak bila klinik yang dipilih HC beda dengan klinik di jadwal (tidak dipindah diam-diam)', async () => {
    const { service } = buatService({ jadwalList: [{ ...jadwalFixture(1), klinikId: 7, karyawan: { nama: 'Sari' }, klinik: { namaKlinik: 'Klinik B' } }] });
    await expect(service.terbitkan(DTO_DASAR as any, aktor(UserRole.HC))).rejects.toThrow('Sari dijadwalkan di Klinik B');
  });

  it('jadwal tanpa klinik wajib memilih klinik tujuan', async () => {
    const { service } = buatService({ jadwalList: [jadwalFixture(1)] });
    await expect(service.terbitkan({ jadwal: DTO_DASAR.jadwal } as any, aktor(UserRole.HC))).rejects.toThrow('belum punya klinik');
  });

  it('menolak kalau sebagian jadwal MCU yang dipilih tidak ditemukan', async () => {
    const { service } = buatService({ jadwalList: [jadwalFixture(1)] });

    await expect(
      service.terbitkan(
        { ...DTO_DASAR, jadwal: [...DTO_DASAR.jadwal, { jadwalMcuId: 2, jenisPemeriksaan: 'Berkala', tanggalMcu: '2026-01-10' }] } as any,
        aktor(UserRole.HC),
      ),
    ).rejects.toThrow('Sebagian Jadwal MCU yang dipilih tidak ditemukan');
  });

  it('menolak jadwal yang sudah punya surat pengantar', async () => {
    const { service } = buatService({ jadwalList: [jadwalFixture(1, { suratPengantarId: 99 })] });

    await expect(service.terbitkan(DTO_DASAR as any, aktor(UserRole.HC))).rejects.toThrow(
      /sudah memiliki surat pengantar/,
    );
  });

  it('menolak jadwal yang sudah dibatalkan', async () => {
    const { service } = buatService({
      jadwalList: [jadwalFixture(1, { statusPendaftaran: StatusPendaftaran.DIBATALKAN })],
    });

    await expect(service.terbitkan(DTO_DASAR as any, aktor(UserRole.HC))).rejects.toThrow(/sudah dibatalkan/);
  });
});

describe('McuSuratService.terbitkan — nomor surat otomatis', () => {
  let cwdAwal: string;
  let direktoriUji: string;

  beforeEach(() => {
    cwdAwal = process.cwd();
    direktoriUji = mkdtempSync(join(tmpdir(), 'mcu-surat-'));
    process.chdir(direktoriUji);
  });

  afterEach(() => {
    process.chdir(cwdAwal);
    rmSync(direktoriUji, { recursive: true, force: true });
  });

  it('nomorUrut mulai dari 1 kalau belum ada surat tahun ini', async () => {
    const { service, suratCreate } = buatService({ jadwalList: [jadwalFixture(1)], suratTerakhir: null });

    await service.terbitkan(DTO_DASAR as any, aktor(UserRole.HC, 3));

    expect(suratCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ nomorUrut: 1, diterbitkanId: 3 }) }),
    );
  });

  it('nomorUrut lanjut dari surat terakhir tahun yang sama (mis. 5 -> 6)', async () => {
    const { service, suratCreate } = buatService({
      jadwalList: [jadwalFixture(1)],
      suratTerakhir: { nomorUrut: 5 },
    });

    await service.terbitkan(DTO_DASAR as any, aktor(UserRole.HC));

    expect(suratCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ nomorUrut: 6 }) }));
  });
});

describe('McuSuratService.kirim', () => {
  it('menolak role selain HC', async () => {
    const { service } = buatService();

    await expect(service.kirim(1, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('menolak kirim surat yang sudah TERKIRIM', async () => {
    const { service } = buatService({ suratDetail: suratFixture({ status: StatusSuratPengantar.TERKIRIM }) });

    await expect(service.kirim(1, aktor(UserRole.HC))).rejects.toThrow('Surat pengantar sudah terkirim');
  });

  it('berhasil mengirim surat DRAFT -> status TERKIRIM', async () => {
    const { service, suratUpdate } = buatService({ suratDetail: suratFixture({ status: StatusSuratPengantar.DRAFT }) });

    await service.kirim(1, aktor(UserRole.HC));

    expect(suratUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: StatusSuratPengantar.TERKIRIM }) }),
    );
  });
});

describe('McuSuratService — menu Surat Pengantar akun Klinik', () => {
  function buat(o: { klinikAkun?: { id: number } | null; surat?: unknown } = {}) {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      klinik: { findFirst: jest.fn().mockResolvedValue('klinikAkun' in o ? o.klinikAkun : { id: 5 }) },
      suratPengantar: {
        findMany,
        findUnique: jest.fn().mockResolvedValue(o.surat ?? null),
      },
    } as unknown as PrismaService;
    const akses = new McuAksesService(prisma);
    const service = new McuSuratService(prisma, akses, {} as McuNotifikasiService);
    return { service, findMany };
  }

  it('akun Klinik hanya melihat surat terkirim untuk kliniknya, tanpa email karyawan', async () => {
    const { service, findMany } = buat();
    await service.daftarUntukKlinik(aktor(UserRole.KLINIK));
    const arg = findMany.mock.calls[0][0];
    expect(arg.where).toEqual({ status: StatusSuratPengantar.TERKIRIM, klinikId: 5 });
    expect(arg.select.jadwalMcu.select.karyawan.select).toEqual({ nik: true, nama: true, jabatan: true });
  });

  it('akun Klinik yang belum tertaut ke klinik tidak melihat surat siapa pun', async () => {
    const { service, findMany } = buat({ klinikAkun: null });
    await service.daftarUntukKlinik(aktor(UserRole.KLINIK));
    expect(findMany.mock.calls[0][0].where.klinikId).toBe(-1);
  });

  it('role lain (Karyawan, Admin Dept, Dokter) ditolak', async () => {
    const { service } = buat();
    for (const role of [UserRole.KARYAWAN, UserRole.ADMIN_DEPT, UserRole.DOKTER, UserRole.SHE]) {
      await expect(service.daftarUntukKlinik(aktor(role))).rejects.toThrow(ForbiddenException);
    }
  });

  it('PDF surat klinik lain atau yang belum terkirim -> 404', async () => {
    for (const surat of [
      { klinikId: 9, status: StatusSuratPengantar.TERKIRIM, filePdf: 'x.pdf' },
      { klinikId: 5, status: StatusSuratPengantar.DRAFT, filePdf: 'x.pdf' },
      null,
    ]) {
      const { service } = buat({ surat });
      await expect(service.pathPdfUntukKlinik(1, aktor(UserRole.KLINIK))).rejects.toThrow(NotFoundException);
    }
  });
});
