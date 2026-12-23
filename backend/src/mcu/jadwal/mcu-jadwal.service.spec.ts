import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { JenisMcu, StatusKerja, StatusPendaftaran, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import { WhatsappService } from '../../whatsapp/whatsapp.service';
import { hariIni, tambahHari } from '../mcu-date.util';
import { McuJadwalService } from './mcu-jadwal.service';

function aktor(role: UserRole, id = 1): AktorMcu {
  return { id, role, username: 'test' };
}

function karyawanFixture(overrides: Partial<{ statusKerja: StatusKerja; departemenId: number; tanggalMcuExpired: Date | null }> = {}) {
  return {
    id: 7,
    nama: 'Budi',
    nik: '12345',
    email: 'budi@x.com',
    akunId: 70,
    departemenId: overrides.departemenId ?? 3,
    statusKerja: overrides.statusKerja ?? StatusKerja.AKTIF,
    tanggalMcuExpired: overrides.tanggalMcuExpired ?? null,
  };
}

function jadwalFixture(overrides: Partial<{
  statusPendaftaran: StatusPendaftaran;
  tanggalLock: Date;
  tanggalMcu: Date;
  departemenId: number;
}> = {}) {
  return {
    id: 1,
    karyawanId: 7,
    departemenId: overrides.departemenId ?? 3,
    tanggalMcu: overrides.tanggalMcu ?? tambahHari(hariIni(), 10),
    tanggalLock: overrides.tanggalLock ?? tambahHari(hariIni(), 7),
    statusPendaftaran: overrides.statusPendaftaran ?? StatusPendaftaran.DRAFT,
    jenisMcu: JenisMcu.BERKALA,
    klinik: null,
    karyawan: karyawanFixture(),
  };
}

function isoTanggal(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buatService(overrides: {
  karyawan?: unknown;
  jadwalBerjalan?: unknown;
  jadwalFindUnique?: unknown;
  jadwalFindMany?: jest.Mock;
  jadwalCount?: jest.Mock;
  klinik?: unknown;
  create?: jest.Mock;
  update?: jest.Mock;
  updateMany?: jest.Mock;
  departemenFindMany?: jest.Mock;
  whatsappAktif?: boolean;
  whatsappKirim?: jest.Mock;
} = {}) {
  const create = overrides.create ?? jest.fn(({ data }) => Promise.resolve({ id: 1, ...data, karyawan: karyawanFixture(), klinik: null }));
  const update = overrides.update ?? jest.fn(({ data }) => Promise.resolve({ ...(jadwalFixture() as object), ...data }));
  const updateMany = overrides.updateMany ?? jest.fn().mockResolvedValue({ count: 0 });
  const findMany = overrides.jadwalFindMany ?? jest.fn().mockResolvedValue([]);
  const count = overrides.jadwalCount ?? jest.fn().mockResolvedValue(0);

  const prisma = {
    karyawan: {
      findUnique: jest.fn().mockResolvedValue('karyawan' in overrides ? overrides.karyawan : karyawanFixture()),
    },
    jadwalMcu: {
      findFirst: jest.fn().mockResolvedValue(overrides.jadwalBerjalan ?? null),
      findUnique: jest.fn().mockResolvedValue('jadwalFindUnique' in overrides ? overrides.jadwalFindUnique : jadwalFixture()),
      findMany,
      count,
      create,
      update,
      updateMany,
    },
    klinik: {
      findUnique: jest.fn().mockResolvedValue('klinik' in overrides ? overrides.klinik : { id: 1, statusAktif: true }),
      findFirst: jest.fn().mockResolvedValue({ id: 5 }),
    },
    user: { findUnique: jest.fn().mockResolvedValue({ departemen: "GA" }) },
    departemen: { findMany: overrides.departemenFindMany ?? jest.fn().mockResolvedValue([{ id: 3 }]) },
  } as unknown as PrismaService;

  const akses = new McuAksesService(prisma);
  const notifikasi = {
    penerimaPeran: jest.fn().mockResolvedValue([]),
    penerimaAdminDept: jest.fn().mockResolvedValue([]),
    kirimBanyak: jest.fn().mockResolvedValue(undefined),
    duaKanal: jest.fn().mockReturnValue([]),
  } as unknown as McuNotifikasiService;

  const whatsapp = {
    aktif: overrides.whatsappAktif ?? true,
    kirim: overrides.whatsappKirim ?? jest.fn().mockResolvedValue(true),
  } as unknown as WhatsappService;

  const service = new McuJadwalService(prisma, akses, notifikasi, whatsapp);

  return { service, prisma, create, update, updateMany, findMany, count, whatsapp, notifikasi };
}

const DTO_DASAR = { karyawanId: 7, tanggalMcu: isoTanggal(tambahHari(hariIni(), 10)) };

describe('McuJadwalService.buat', () => {
  it('menolak role selain Admin Dept/HC', async () => {
    const { service } = buatService();

    await expect(service.buat(DTO_DASAR as any, aktor(UserRole.KARYAWAN))).rejects.toThrow(ForbiddenException);
  });

  it('melempar NotFoundException kalau karyawan tidak ada', async () => {
    const { service } = buatService({ karyawan: null });

    await expect(service.buat(DTO_DASAR as any, aktor(UserRole.HC))).rejects.toThrow(NotFoundException);
  });

  it('Admin Dept ditolak menjadwalkan karyawan di luar departemennya', async () => {
    const { service } = buatService({
      karyawan: karyawanFixture({ departemenId: 99 }),
      departemenFindMany: jest.fn().mockResolvedValue([{ id: 3 }]),
    });

    await expect(service.buat(DTO_DASAR as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('menolak karyawan berstatus RESIGN', async () => {
    const { service } = buatService({ karyawan: karyawanFixture({ statusKerja: StatusKerja.RESIGN }) });

    await expect(service.buat(DTO_DASAR as any, aktor(UserRole.HC))).rejects.toThrow(
      'Karyawan berstatus resign tidak dapat dijadwalkan MCU',
    );
  });

  it('menolak penjadwalan untuk hari ini (batas paling lambat H-1)', async () => {
    const { service } = buatService();

    await expect(
      service.buat({ ...DTO_DASAR, tanggalMcu: isoTanggal(hariIni()) } as any, aktor(UserRole.HC)),
    ).rejects.toThrow(/paling lambat H-1/);
  });

  it('Admin Dept boleh mendaftarkan H-1, jadwal langsung terkunci', async () => {
    const { service, create } = buatService();
    const besok = tambahHari(hariIni(), 1);

    await service.buat({ ...DTO_DASAR, tanggalMcu: isoTanggal(besok) } as any, aktor(UserRole.ADMIN_DEPT));

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ statusPendaftaran: StatusPendaftaran.TERKUNCI }),
      }),
    );
  });

  it('ADMIN boleh mendaftarkan karyawan kurang dari H-3 hari', async () => {
    const { service, create } = buatService();
    const besok = tambahHari(hariIni(), 1);

    await expect(
      service.buat(
        { ...DTO_DASAR, tanggalMcu: isoTanggal(besok) } as any,
        aktor(UserRole.ADMIN),
      ),
    ).resolves.toBeDefined();

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statusPendaftaran: StatusPendaftaran.TERKUNCI,
          tanggalLock: tambahHari(besok, -3),
        }),
      }),
    );
  });

  it.each([UserRole.SUPER_ADMIN, UserRole.SECTION_HEAD])(
    '%s tetap mengikuti batas pendaftaran H-1',
    async (role) => {
      const { service } = buatService();
      const kemarin = isoTanggal(tambahHari(hariIni(), -1));

      await expect(
        service.buat(
          { ...DTO_DASAR, tanggalMcu: kemarin } as any,
          aktor(role),
        ),
      ).rejects.toThrow(/paling lambat H-1/);
    },
  );

  it('menolak kalau karyawan masih punya jadwal berjalan (DRAFT/TERKUNCI)', async () => {
    const { service } = buatService({ jadwalBerjalan: jadwalFixture() });

    await expect(service.buat(DTO_DASAR as any, aktor(UserRole.HC))).rejects.toThrow(/masih memiliki jadwal MCU berjalan/);
  });

  it('menolak klinik yang tidak aktif', async () => {
    const { service } = buatService({ klinik: { id: 1, statusAktif: false } });

    await expect(service.buat({ ...DTO_DASAR, klinikId: 1 } as any, aktor(UserRole.HC))).rejects.toThrow(
      'Klinik sedang tidak aktif',
    );
  });

  it('berhasil membuat jadwal berstatus DRAFT dengan tanggalLock H-3 dari tanggalMcu', async () => {
    const { service, create } = buatService();
    const tanggalMcu = tambahHari(hariIni(), 10);

    await service.buat({ ...DTO_DASAR, tanggalMcu: isoTanggal(tanggalMcu) } as any, aktor(UserRole.HC, 9));

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statusPendaftaran: StatusPendaftaran.DRAFT,
          dibuatOlehId: 9,
          tanggalLock: tambahHari(tanggalMcu, -3),
        }),
      }),
    );
  });

  it('notifikasi jadwal menampilkan sisa masa berlaku MCU dalam hari', async () => {
    const karyawan = karyawanFixture({ tanggalMcuExpired: tambahHari(hariIni(), 4) });
    const create = jest.fn(({ data }) => Promise.resolve({
      id: 1,
      ...data,
      karyawan,
      departemen: { id: 3, namaDepartemen: 'ENGINEERING', adminAkunId: 30, adminAkun: null },
      klinik: null,
      suratPengantar: null,
      hasilMcu: null,
      dibuatOleh: { id: 1, name: 'Admin Dept' },
      diubahOlehHc: null,
    }));
    const { service, notifikasi } = buatService({ karyawan, create });

    await service.buat(DTO_DASAR as any, aktor(UserRole.ADMIN_DEPT));

    expect(notifikasi.duaKanal).toHaveBeenCalledWith(
      expect.objectContaining({ pesan: expect.stringContaining('Sisa masa berlaku MCU sebelumnya 4 hari') }),
    );
  });
});

describe('McuJadwalService.buatBatch', () => {
  it('tetap memproses item lain walau satu item gagal (tidak fail-fast)', async () => {
    let panggilanKe = 0;
    const prisma = {
      karyawan: {
        findUnique: jest.fn().mockImplementation(() => {
          panggilanKe += 1;
          return Promise.resolve(panggilanKe === 1 ? null : karyawanFixture());
        }),
      },
      jadwalMcu: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(({ data }) => Promise.resolve({ id: 2, ...data, karyawan: karyawanFixture(), klinik: null })),
      },
      klinik: { findUnique: jest.fn() },
      user: { findUnique: jest.fn().mockResolvedValue({ departemen: "GA" }) },
      departemen: { findMany: jest.fn().mockResolvedValue([{ id: 3 }]) },
    } as unknown as PrismaService;
    const akses = new McuAksesService(prisma);
    const notifikasi = {
      penerimaPeran: jest.fn().mockResolvedValue([]),
      penerimaAdminDept: jest.fn().mockResolvedValue([]),
      kirimBanyak: jest.fn().mockResolvedValue(undefined),
      duaKanal: jest.fn().mockReturnValue([]),
    } as unknown as McuNotifikasiService;
    const whatsapp = { aktif: false, kirim: jest.fn() } as unknown as WhatsappService;
    const service = new McuJadwalService(prisma, akses, notifikasi, whatsapp);

    const hasil = await service.buatBatch(
      { jadwal: [{ ...DTO_DASAR, karyawanId: 1 }, { ...DTO_DASAR, karyawanId: 2 }] } as any,
      aktor(UserRole.HC),
    );

    expect(hasil.totalBerhasil).toBe(1);
    expect(hasil.gagal).toHaveLength(1);
    expect(hasil.gagal[0].karyawanId).toBe(1);
  });
});

describe('McuJadwalService.ubah', () => {
  it('melempar NotFoundException kalau jadwal tidak ada', async () => {
    const { service } = buatService({ jadwalFindUnique: null });

    await expect(service.ubah(1, {} as any, aktor(UserRole.HC))).rejects.toThrow(NotFoundException);
  });

  it('menolak ubah jadwal yang sudah SELESAI', async () => {
    const { service } = buatService({
      jadwalFindUnique: jadwalFixture({ statusPendaftaran: StatusPendaftaran.SELESAI }),
    });

    await expect(service.ubah(1, {} as any, aktor(UserRole.HC))).rejects.toThrow(
      'Jadwal yang sudah selesai tidak dapat diubah',
    );
  });

  it('jadwal yang sudah terkunci hanya bisa diubah HC, bukan Admin Dept', async () => {
    const { service } = buatService({
      jadwalFindUnique: jadwalFixture({ statusPendaftaran: StatusPendaftaran.TERKUNCI }),
    });

    await expect(service.ubah(1, {} as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('jadwal yang suratnya sudah dikirim ke klinik: Admin Dept ditolak, HC tidak boleh ganti klinik', async () => {
    const jadwal = { ...jadwalFixture({ statusPendaftaran: StatusPendaftaran.DRAFT, departemenId: 3 }), suratPengantarId: 9, klinikId: 5 };
    const admin = buatService({ jadwalFindUnique: jadwal, departemenFindMany: jest.fn().mockResolvedValue([{ id: 3 }]) });
    await expect(admin.service.ubah(1, { catatan: 'x' } as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow('sudah dikirim ke klinik');

    const hc = buatService({ jadwalFindUnique: jadwal });
    await expect(hc.service.ubah(1, { klinikId: 6 } as any, aktor(UserRole.HC))).rejects.toThrow('Hapus surat pengantarnya dulu');
  });

  it('jadwal belum terkunci: Admin Dept di luar departemennya ditolak', async () => {
    const { service } = buatService({
      jadwalFindUnique: jadwalFixture({ statusPendaftaran: StatusPendaftaran.DRAFT, departemenId: 3 }),
      departemenFindMany: jest.fn().mockResolvedValue([{ id: 99 }]),
    });

    await expect(service.ubah(1, {} as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('HC mengubah jadwal terkunci -> tercatat diubahOlehHcId & alasan', async () => {
    const { service, update } = buatService({
      jadwalFindUnique: jadwalFixture({ statusPendaftaran: StatusPendaftaran.TERKUNCI }),
    });

    await service.ubah(1, { alasanPerubahanHc: 'Klinik penuh' } as any, aktor(UserRole.HC, 5));

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ diubahOlehHcId: 5, alasanPerubahanHc: 'Klinik penuh' }),
      }),
    );
  });

  it('HC boleh mengubah tanggal ke kurang dari H-3 hari (override lock)', async () => {
    const { service, update } = buatService({
      jadwalFindUnique: jadwalFixture({ statusPendaftaran: StatusPendaftaran.TERKUNCI }),
    });
    const besok = isoTanggal(tambahHari(hariIni(), 1));

    await expect(
      service.ubah(1, { tanggalMcu: besok } as any, aktor(UserRole.HC)),
    ).resolves.toBeDefined();
    expect(update).toHaveBeenCalled();
  });

  it('Admin Dept (belum terkunci) tidak bisa mengganti tanggal ke hari ini (batas H-1)', async () => {
    const { service } = buatService({
      jadwalFindUnique: jadwalFixture({ statusPendaftaran: StatusPendaftaran.DRAFT, departemenId: 3 }),
    });

    await expect(service.ubah(1, { tanggalMcu: isoTanggal(hariIni()) } as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(
      /paling lambat H-1/,
    );
  });
});

describe('McuJadwalService.batalkan', () => {
  it('menolak role selain HC', async () => {
    const { service } = buatService();

    await expect(
      service.batalkan(1, { alasanPerubahanHc: 'x' } as any, aktor(UserRole.ADMIN_DEPT)),
    ).rejects.toThrow(ForbiddenException);
  });

  it('menolak membatalkan jadwal yang sudah SELESAI', async () => {
    const { service } = buatService({
      jadwalFindUnique: jadwalFixture({ statusPendaftaran: StatusPendaftaran.SELESAI }),
    });

    await expect(service.batalkan(1, { alasanPerubahanHc: 'x' } as any, aktor(UserRole.HC))).rejects.toThrow(
      'Jadwal yang sudah selesai tidak dapat dibatalkan',
    );
  });

  it('HC berhasil membatalkan jadwal -> status DIBATALKAN', async () => {
    const { service, update } = buatService();

    await service.batalkan(1, { alasanPerubahanHc: 'Karyawan cuti' } as any, aktor(UserRole.HC));

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ statusPendaftaran: StatusPendaftaran.DIBATALKAN }),
      }),
    );
  });
});

describe('McuJadwalService.kunciJadwalJatuhTempo', () => {
  const jadwalAkanTerkunci = [
    { id: 1, tanggalMcu: tambahHari(hariIni(), 3), tanggalLock: hariIni(), karyawan: { nama: 'Budi', gender: null, noTelepon: '0812' } },
    { id: 2, tanggalMcu: tambahHari(hariIni(), 3), tanggalLock: hariIni(), karyawan: { nama: 'Ani', gender: null, noTelepon: null } },
  ];

  it('mengunci semua jadwal DRAFT yang tanggalLock-nya sudah lewat', async () => {
    const jadwalFindMany = jest.fn().mockResolvedValue(jadwalAkanTerkunci);
    const updateMany = jest.fn().mockResolvedValue({ count: 2 });
    const { service } = buatService({ jadwalFindMany, updateMany });

    const hasil = await service.kunciJadwalJatuhTempo();

    expect(jadwalFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ statusPendaftaran: StatusPendaftaran.DRAFT }),
      }),
    );
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: [1, 2] } },
      data: { statusPendaftaran: StatusPendaftaran.TERKUNCI },
    });
    expect(hasil).toEqual({ terkunci: 2 });
  });

  it('tidak memanggil updateMany kalau tidak ada jadwal yang jatuh tempo', async () => {
    const jadwalFindMany = jest.fn().mockResolvedValue([]);
    const updateMany = jest.fn();
    const { service } = buatService({ jadwalFindMany, updateMany });

    const hasil = await service.kunciJadwalJatuhTempo();

    expect(updateMany).not.toHaveBeenCalled();
    expect(hasil).toEqual({ terkunci: 0 });
  });

  it('kirim WA reminder H-3 hari ke karyawan yang punya nomor telepon saja', async () => {
    const jadwalFindMany = jest.fn().mockResolvedValue(jadwalAkanTerkunci);
    const whatsappKirim = jest.fn().mockResolvedValue(true);
    const { service } = buatService({ jadwalFindMany, whatsappKirim });

    await service.kunciJadwalJatuhTempo();

    expect(whatsappKirim).toHaveBeenCalledTimes(1);
    expect(whatsappKirim).toHaveBeenCalledWith('0812', expect.stringContaining('Reminder MCU'), undefined, 'HC');
  });

  it('tidak kirim WA sama sekali kalau whatsapp tidak aktif', async () => {
    const jadwalFindMany = jest.fn().mockResolvedValue(jadwalAkanTerkunci);
    const whatsappKirim = jest.fn();
    const { service } = buatService({ jadwalFindMany, whatsappKirim, whatsappAktif: false });

    await service.kunciJadwalJatuhTempo();

    expect(whatsappKirim).not.toHaveBeenCalled();
  });
});

describe('McuJadwalService.detail — status lock terhitung benar', () => {
  it('terkunci true kalau sisa hari sampai tanggalLock <= 0', async () => {
    const { service } = buatService({
      jadwalFindUnique: jadwalFixture({
        statusPendaftaran: StatusPendaftaran.DRAFT,
        tanggalLock: tambahHari(hariIni(), -1),
      }),
    });

    const hasil = await service.detail(1, aktor(UserRole.HC));

    expect(hasil.terkunci).toBe(true);
  });

  it('terkunci false kalau masih ada sisa hari sebelum tanggalLock', async () => {
    const { service } = buatService({
      jadwalFindUnique: jadwalFixture({
        statusPendaftaran: StatusPendaftaran.DRAFT,
        tanggalLock: tambahHari(hariIni(), 5),
      }),
    });

    const hasil = await service.detail(1, aktor(UserRole.HC));

    expect(hasil.terkunci).toBe(false);
  });
});

describe('McuJadwalService.daftar — scoping Karyawan wajib sisi server', () => {
  it('Karyawan dipaksa lihat jadwal miliknya sendiri, mengabaikan karyawanId dari client', async () => {
    const { service, findMany } = buatService({ karyawan: karyawanFixture() });

    await service.daftar({ karyawanId: 999 }, aktor(UserRole.KARYAWAN, 70));

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ karyawanId: 7 }) }),
    );
  });

  it('Karyawan yang belum tertaut ke data Karyawan dapat hasil kosong (karyawanId mustahil), bukan error atau data semua orang', async () => {
    const { service, findMany } = buatService({ karyawan: null });

    await service.daftar({}, aktor(UserRole.KARYAWAN, 999));

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ karyawanId: -1 }) }),
    );
  });

  it('HC tetap bebas filter karyawanId manapun (tidak dipaksa scoping)', async () => {
    const { service, findMany } = buatService();

    await service.daftar({ karyawanId: 42 }, aktor(UserRole.HC));

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ karyawanId: 42 }) }),
    );
  });

  it('HC tanpa filter karyawanId melihat semua jadwal (tidak ikut dipaksa)', async () => {
    const { service, findMany } = buatService();

    await service.daftar({}, aktor(UserRole.HC));

    const panggilan = findMany.mock.calls[0][0];
    expect(panggilan.where.karyawanId).toBeUndefined();
  });
});

describe('McuJadwalService.daftar — pencarian nama/NIK karyawan', () => {
  it('tanpa filter cari, where tidak menyertakan kunci karyawan', async () => {
    const { service, findMany } = buatService();

    await service.daftar({}, aktor(UserRole.HC));

    const panggilan = findMany.mock.calls[0][0];
    expect(panggilan.where.karyawan).toBeUndefined();
  });

  it('menerapkan pencarian nama/NIK karyawan (case-insensitive)', async () => {
    const { service, findMany } = buatService();

    await service.daftar({ cari: 'budi' }, aktor(UserRole.HC));

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            {
              karyawan: {
                OR: [
                  { nama: { contains: 'budi', mode: 'insensitive' } },
                  { nik: { contains: 'budi', mode: 'insensitive' } },
                ],
              },
            },
            { kodeMcu: { contains: 'budi', mode: 'insensitive' } },
          ],
        }),
      }),
    );
  });

  it('menggabungkan filter status dan cari sekaligus', async () => {
    const { service, findMany } = buatService();

    await service.daftar({ status: StatusPendaftaran.DRAFT, cari: 'budi' }, aktor(UserRole.HC));

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          statusPendaftaran: StatusPendaftaran.DRAFT,
          OR: expect.any(Array),
        }),
      }),
    );
  });
});

describe('McuJadwalService — akun Klinik hanya melihat jadwal di kliniknya', () => {
  it('daftar() difilter ke klinik milik akun', async () => {
    const { service, findMany } = buatService();

    await service.daftar({}, aktor(UserRole.KLINIK, 50));

    expect(findMany.mock.calls[0][0].where).toEqual(expect.objectContaining({ klinikId: 5 }));
  });

  it('detail() jadwal klinik lain -> tidak ditemukan', async () => {
    const { service } = buatService({ jadwalFindUnique: { ...jadwalFixture(), klinikId: 9 } });

    await expect(service.detail(1, aktor(UserRole.KLINIK, 50))).rejects.toThrow(NotFoundException);
  });

  it('HC tidak dibatasi per klinik', async () => {
    const { service, findMany } = buatService();

    await service.daftar({}, aktor(UserRole.HC));

    expect(findMany.mock.calls[0][0].where.klinikId).toBeUndefined();
  });
});
