import { StatusFollowUp, StatusRekomendasi, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuAksesService } from '../common/mcu-akses.service';
import { McuLogAksesService } from '../common/mcu-log-akses.service';
import { McuJadwalService } from '../jadwal/mcu-jadwal.service';
import { hariIni, tambahBulan, tambahHari } from '../mcu-date.util';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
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
  function prismaDengan(rows: unknown[], rekom: unknown[] = []) {
    const findMany = jest.fn().mockResolvedValue(rows);
    const rekomFindMany = jest.fn().mockResolvedValue(rekom);
    return {
      prisma: { karyawan: { findMany }, rekomendasiMcu: { findMany: rekomFindMany } } as unknown as PrismaService,
      findMany,
    };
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

  it('UNFIT hanya berlaku bila rekomendasi terakhir UNFIT; FIT yang lebih baru mencabutnya', async () => {
    const dasar = {
      jabatan: null,
      tanggalMcuExpired: tambahBulan(hariIni(), 6),
      departemen: { id: 3, namaDepartemen: 'GA' },
      followUp: [],
      jadwalMcu: [],
    };
    const { prisma } = prismaDengan(
      [
        { ...dasar, id: 1, nik: '1', nama: 'Unfit' },
        { ...dasar, id: 2, nik: '2', nama: 'Sudah FIT lagi' },
      ],
      [
        // urut tanggalSubmit desc (sesuai query)
        { status: StatusRekomendasi.FIT, tanggalSubmit: new Date('2026-12-05'), hasilMcu: { jadwalMcu: { karyawanId: 2 } } },
        { status: StatusRekomendasi.UNFIT, tanggalSubmit: new Date('2026-12-01'), hasilMcu: { jadwalMcu: { karyawanId: 1 } } },
        { status: StatusRekomendasi.UNFIT, tanggalSubmit: new Date('2026-06-01'), hasilMcu: { jadwalMcu: { karyawanId: 2 } } },
      ],
    );

    const hasil = await new McuDashboardService(prisma).tidakBolehBekerja();

    expect(hasil).toHaveLength(1);
    expect(hasil[0].karyawan.id).toBe(1);
    expect(hasil[0].alasan).toEqual(['UNFIT']);
    expect(hasil[0].unfitSejak).toEqual(new Date('2026-12-01'));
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

describe('McuDashboardService.leadTimeMcu', () => {
  const tgl = (s: string) => new Date(`${s}T00:00:00.000Z`);
  function jadwal(id: number, tanggalMcu: string, expired: string | null) {
    return {
      id,
      kodeMcu: `K-${id}`,
      tanggalMcu: tgl(tanggalMcu),
      tanggalExpiredAcuan: expired ? tgl(expired) : null,
      statusPendaftaran: 'SELESAI',
      karyawan: { id, nik: String(id), nama: `K${id}` },
      departemen: { namaDepartemen: 'HCGA' },
    };
  }

  it('mengelompokkan per bulan: biru <= H-7, kuning H-6 s/d H, merah >= H+1', async () => {
    const findMany = jest.fn().mockResolvedValue([
      jadwal(1, '2026-11-01', '2026-11-08'), // H-7 -> biru
      jadwal(2, '2026-11-05', '2026-11-08'), // H-3 -> kuning
      jadwal(3, '2026-11-08', '2026-11-08'), // H   -> kuning
      jadwal(4, '2026-11-20', '2026-11-08'), // H+12 -> merah
      jadwal(5, '2026-12-02', null), // tanpa acuan
    ]);
    const service = new McuDashboardService({ jadwalMcu: { findMany } } as any);
    const hasil = await service.leadTimeMcu(tgl('2026-10-01'), tgl('2026-12-31'));

    expect(hasil.bulan).toEqual([
      { bulan: '2026-10', biru: 0, kuning: 0, merah: 0, tanpaAcuan: 0 },
      { bulan: '2026-11', biru: 1, kuning: 2, merah: 1, tanpaAcuan: 0 },
      { bulan: '2026-12', biru: 0, kuning: 0, merah: 0, tanpaAcuan: 1 },
    ]);
    expect(hasil.daftar.map((d) => [d.jadwalId, d.selisihHari, d.kategori])).toEqual([
      [1, -7, 'biru'],
      [2, -3, 'kuning'],
      [3, 0, 'kuning'],
      [4, 12, 'merah'],
    ]);
    expect(findMany.mock.calls[0][0].where).toEqual({
      jenisMcu: 'BERKALA',
      statusPendaftaran: { not: 'DIBATALKAN' },
      tanggalMcu: { gte: tgl('2026-10-01'), lte: tgl('2026-12-31') },
    });
  });
});
