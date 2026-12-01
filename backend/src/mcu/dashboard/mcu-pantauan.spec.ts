import { StatusFollowUp, StatusPendaftaran, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuAksesService } from '../common/mcu-akses.service';
import { McuLogAksesService } from '../common/mcu-log-akses.service';
import { McuJadwalService } from '../jadwal/mcu-jadwal.service';
import { hariIni, tambahBulan, tambahHari } from '../mcu-date.util';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import { McuSuratService } from '../surat/mcu-surat.service';
import { WhatsappService } from '../../whatsapp/whatsapp.service';
import { McuDashboardService } from './mcu-dashboard.service';

const HARI = 86_400_000;

describe('McuDashboardService.prosesMacet', () => {
  it('mengumpulkan proses yang lewat batas dari semua tahap, urut dari paling lama', async () => {
    const sekarang = Date.now();
    const karyawan = { id: 1, nik: '100', nama: 'Budi' };
    const departemen = { namaDepartemen: 'GA' };
    const prisma = {
      hasilMcu: { findMany: jest.fn().mockResolvedValue([{ tanggalUpload: new Date(sekarang - 5 * HARI), jadwalMcu: { karyawan, departemen } }]) },
      hasilFollowUp: { findMany: jest.fn().mockResolvedValue([]) },
      rekomendasiMcu: { findMany: jest.fn().mockResolvedValue([{ tanggalSubmit: new Date(sekarang - 9 * HARI), hasilMcu: { jadwalMcu: { karyawan, departemen } } }]) },
      induksiUlang: { findMany: jest.fn().mockResolvedValue([]) },
      jadwalMcu: { findMany: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    const hasil = await new McuDashboardService(prisma).prosesMacet();

    expect(hasil.daftar.map((item) => [item.jenis, item.pihak, item.lamaHari])).toEqual([
      ['TERUSKAN_REKOMENDASI', 'Admin Dept', 9],
      ['REVIEW_HASIL_MCU', 'Dokter', 5],
    ]);
  });
});

describe('McuDashboardService.tidakBolehBekerja', () => {
  function prismaDengan(rows: unknown[]) {
    const findMany = jest.fn().mockResolvedValue(rows);
    return { prisma: { karyawan: { findMany } } as unknown as PrismaService, findMany };
  }

  it('memberi alasan MCU_EXPIRED dan/atau FOLLOW_UP', async () => {
    const { prisma } = prismaDengan([
      {
        id: 1, nik: '1', nama: 'A', jabatan: null,
        tanggalMcuExpired: tambahHari(hariIni(), -10),
        departemen: { id: 3, namaDepartemen: 'GA' },
        followUp: [], jadwalMcu: [],
      },
      {
        id: 2, nik: '2', nama: 'B', jabatan: null,
        tanggalMcuExpired: tambahBulan(hariIni(), 6),
        departemen: { id: 3, namaDepartemen: 'GA' },
        followUp: [{ status: StatusFollowUp.TERJADWAL, batasWaktuFu: null, tanggalPilihanKaryawan: null, createdAt: new Date() }],
        jadwalMcu: [],
      },
    ]);

    const hasil = await new McuDashboardService(prisma).tidakBolehBekerja();

    expect(hasil[0].alasan).toEqual(['MCU_EXPIRED']);
    expect(hasil[0].hariExpired).toBe(10);
    expect(hasil[1].alasan).toEqual(['FOLLOW_UP']);
  });

  it('Admin Dept dibatasi departemennya', async () => {
    const { prisma, findMany } = prismaDengan([]);

    await new McuDashboardService(prisma).tidakBolehBekerja([3]);

    expect(findMany.mock.calls[0][0].where.departemenId).toEqual({ in: [3] });
  });
});

describe('McuDashboardService.kepatuhanDepartemen', () => {
  it('menghitung berlaku / akan expired / expired / belum ada data / FU dan persen patuh', async () => {
    const hari = hariIni();
    const prisma = {
      departemen: { findMany: jest.fn().mockResolvedValue([{ id: 1, namaDepartemen: 'GA' }, { id: 2, namaDepartemen: 'HC' }]) },
      karyawan: {
        findMany: jest.fn().mockResolvedValue([
          { departemenId: 1, tanggalMcuExpired: tambahBulan(hari, 8), followUp: [] },
          { departemenId: 1, tanggalMcuExpired: tambahBulan(hari, 1), followUp: [{ id: 1 }] },
          { departemenId: 1, tanggalMcuExpired: tambahHari(hari, -1), followUp: [] },
          { departemenId: 1, tanggalMcuExpired: null, followUp: [] },
        ]),
      },
    } as unknown as PrismaService;

    const hasil = await new McuDashboardService(prisma).kepatuhanDepartemen();

    expect(hasil.daftar).toHaveLength(1); // HC tanpa karyawan tidak ditampilkan
    expect(hasil.daftar[0]).toMatchObject({ total: 4, berlaku: 1, akanExpired: 1, expired: 1, belumAdaData: 1, sedangFu: 1, persenPatuh: 50 });
    expect(hasil.total.persenPatuh).toBe(50);
  });
});

describe('McuJadwalService.kirimReminderPuasaH1', () => {
  it('kirim WA puasa ke jadwal besok lalu menandai reminderPuasaAt; tanpa pesan bawa KTP', async () => {
    const update = jest.fn().mockResolvedValue({});
    const prisma = {
      jadwalMcu: {
        findMany: jest.fn().mockResolvedValue([
          { id: 5, tanggalMcu: tambahHari(hariIni(), 1), karyawan: { nama: 'Budi', gender: 'LAKI_LAKI', noTelepon: '0812' }, klinik: { namaKlinik: 'Klinik A', alamat: 'Jl. X' } },
          { id: 6, tanggalMcu: tambahHari(hariIni(), 1), karyawan: { nama: 'Tanpa HP', gender: null, noTelepon: null }, klinik: null },
        ]),
        update,
      },
    } as unknown as PrismaService;
    const kirim = jest.fn().mockResolvedValue(true);
    const whatsapp = { aktif: true, kirim } as unknown as WhatsappService;

    const service = new McuJadwalService(prisma, {} as McuAksesService, {} as McuNotifikasiService, whatsapp);
    const hasil = await service.kirimReminderPuasaH1();

    expect(hasil).toEqual({ jadwal: 2, terkirim: 1 });
    expect(kirim).toHaveBeenCalledTimes(1);
    const pesan = kirim.mock.calls[0][1] as string;
    expect(pesan).toMatch(/puasa 10–12 jam/);
    expect(pesan).toMatch(/Klinik A/);
    expect(pesan).not.toMatch(/KTP/i);
    expect(update).toHaveBeenCalledWith({ where: { id: 5 }, data: { reminderPuasaAt: expect.any(Date) } });
  });
});

describe('McuJadwalService.buatBatch — surat pengantar otomatis', () => {
  it('memanggil terbit otomatis sekali untuk semua jadwal batch', async () => {
    const terbitkanOtomatis = jest.fn().mockResolvedValue(1);
    const surat = { terbitkanOtomatis } as unknown as McuSuratService;
    const service = new McuJadwalService({} as PrismaService, {} as McuAksesService, {} as McuNotifikasiService, {} as WhatsappService, surat);
    jest.spyOn(service, 'buat').mockImplementation(async (dto: { karyawanId: number }) => ({ id: dto.karyawanId * 10 }) as never);

    await service.buatBatch({ jadwal: [{ karyawanId: 1 }, { karyawanId: 2 }] } as never, { id: 9, role: UserRole.ADMIN_DEPT, username: 'x' });

    expect(service.buat).toHaveBeenCalledWith(expect.anything(), expect.anything(), { suratOtomatis: false });
    expect(terbitkanOtomatis).toHaveBeenCalledWith([10, 20], 9);
  });
});

describe('McuSuratService.terbitkanOtomatis', () => {
  it('hanya jadwal lengkap (klinik + jenis pemeriksaan), dikelompokkan 1 surat per klinik', async () => {
    const prisma = {
      jadwalMcu: {
        findMany: jest.fn().mockResolvedValue([
          { id: 1, klinikId: 5, jenisPemeriksaan: 'L1B', tanggalMcu: new Date('2026-12-10T12:00:00Z') },
          { id: 2, klinikId: 5, jenisPemeriksaan: 'L1B', tanggalMcu: new Date('2026-12-10T12:00:00Z') },
          { id: 3, klinikId: 8, jenisPemeriksaan: 'L2', tanggalMcu: new Date('2026-12-11T12:00:00Z') },
        ]),
      },
    } as unknown as PrismaService;
    const service = new McuSuratService(prisma, {} as McuAksesService, {} as McuNotifikasiService);
    const terbit = jest.spyOn(service as any, 'terbitkanTanpaCekPeran').mockResolvedValue({});

    const jumlah = await service.terbitkanOtomatis([1, 2, 3], 9);

    expect(jumlah).toBe(2);
    expect(terbit).toHaveBeenCalledTimes(2);
    expect(terbit.mock.calls[0][0]).toMatchObject({ klinikId: 5, jadwal: [{ jadwalMcuId: 1 }, { jadwalMcuId: 2 }] });
    expect(terbit.mock.calls[0][1]).toBe(9);
    const where = (prisma.jadwalMcu.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where).toMatchObject({ suratPengantarId: null, klinikId: { not: null }, jenisPemeriksaan: { not: null }, statusPendaftaran: { not: StatusPendaftaran.DIBATALKAN } });
  });

  it('gagal menerbitkan tidak melempar error (pendaftaran jadwal tetap sukses)', async () => {
    const prisma = { jadwalMcu: { findMany: jest.fn().mockResolvedValue([{ id: 1, klinikId: 5, jenisPemeriksaan: 'L1B', tanggalMcu: new Date() }]) } } as unknown as PrismaService;
    const service = new McuSuratService(prisma, {} as McuAksesService, {} as McuNotifikasiService);
    jest.spyOn(service as any, 'terbitkanTanpaCekPeran').mockRejectedValue(new Error('PDF gagal'));
    jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);

    await expect(service.terbitkanOtomatis([1], 9)).resolves.toBe(0);
  });
});

describe('McuLogAksesService', () => {
  it('mencatat akses file dengan nama & role akun', async () => {
    const create = jest.fn().mockResolvedValue({});
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ name: 'dr. Sari', role: UserRole.DOKTER }) },
      logAksesFileMcu: { create },
    } as unknown as PrismaService;

    await new McuLogAksesService(prisma).catat({ id: 4, role: UserRole.DOKTER, username: 'sari' }, 'HASIL_MCU', 11, { id: 1, nama: 'Budi', nik: '100' });

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 4, namaUser: 'dr. Sari', roleUser: 'DOKTER', jenisFile: 'HASIL_MCU', refId: 11, karyawanId: 1, namaKaryawan: 'Budi', nikKaryawan: '100' }),
    });
  });

  it.each([UserRole.ADMIN_DEPT, UserRole.SHE, UserRole.KARYAWAN, UserRole.KLINIK])('menolak role %s melihat log', async (role) => {
    const service = new McuLogAksesService({} as PrismaService);
    await expect(service.daftar({ id: 1, role, username: 'x' }, {})).rejects.toThrow(/hanya dapat dilihat/);
  });

  it.each([UserRole.HC, UserRole.DOKTER, UserRole.ADMIN, UserRole.SUPER_ADMIN])('mengizinkan role %s melihat log', async (role) => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new McuLogAksesService({ logAksesFileMcu: { findMany } } as unknown as PrismaService);
    await expect(service.daftar({ id: 1, role, username: 'x' }, { cari: 'budi' })).resolves.toEqual([]);
  });
});
