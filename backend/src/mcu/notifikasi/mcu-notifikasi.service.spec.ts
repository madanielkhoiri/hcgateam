import { KanalNotifikasi, StatusKirimNotifikasi, TipeNotifikasiMcu, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuNotifikasiService } from './mcu-notifikasi.service';

const ISI_DASAR = {
  tipe: TipeNotifikasiMcu.JADWAL_MCU,
  refTabel: 'jadwal_mcu',
  refId: 1,
  judul: 'Judul',
  pesan: 'Pesan',
};

describe('McuNotifikasiService.duaKanal', () => {
  const service = new McuNotifikasiService({} as unknown as PrismaService);

  it('menghasilkan IN_APP saja agar notifikasi operasional dikirim lewat WA', () => {
    const hasil = service.duaKanal({ ...ISI_DASAR, penerimaId: 1, penerimaEmail: 'a@x.com' });

    expect(hasil).toHaveLength(1);
    expect(hasil.map((h) => h.kanal)).toEqual([KanalNotifikasi.IN_APP]);
  });

  it('menghasilkan 1 entri (IN_APP saja) kalau penerimaEmail kosong', () => {
    const hasil = service.duaKanal({ ...ISI_DASAR, penerimaId: 1, penerimaEmail: null });

    expect(hasil).toHaveLength(1);
    expect(hasil[0].kanal).toBe(KanalNotifikasi.IN_APP);
  });
});

describe('McuNotifikasiService.kirim', () => {
  it('kanal IN_APP (default) langsung berstatus TERKIRIM dengan waktuKirim terisi', async () => {
    const create = jest.fn().mockResolvedValue({});
    const prisma = { logNotifikasiMcu: { create } } as unknown as PrismaService;
    const service = new McuNotifikasiService(prisma);

    await service.kirim({ ...ISI_DASAR, penerimaId: 1 });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statusKirim: StatusKirimNotifikasi.TERKIRIM,
          waktuKirim: expect.any(Date),
        }),
      }),
    );
  });

  it('kanal EMAIL_OUTLOOK berstatus MENUNGGU tanpa waktuKirim (menunggu worker SMTP)', async () => {
    const create = jest.fn().mockResolvedValue({});
    const prisma = { logNotifikasiMcu: { create } } as unknown as PrismaService;
    const service = new McuNotifikasiService(prisma);

    await service.kirim({ ...ISI_DASAR, penerimaId: 1, kanal: KanalNotifikasi.EMAIL_OUTLOOK });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ statusKirim: StatusKirimNotifikasi.MENUNGGU, waktuKirim: null }),
      }),
    );
  });
});

describe('McuNotifikasiService.penerimaPeran', () => {
  it('memetakan akun aktif dengan role tertentu jadi target notifikasi', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 1, email: 'a@x.com' }, { id: 2, email: null }]);
    const prisma = { user: { findMany } } as unknown as PrismaService;
    const service = new McuNotifikasiService(prisma);

    const hasil = await service.penerimaPeran(UserRole.HC);

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { role: UserRole.HC, isActive: true } }));
    expect(hasil).toEqual([
      { penerimaId: 1, penerimaEmail: 'a@x.com' },
      { penerimaId: 2, penerimaEmail: null },
    ]);
  });
});

describe('McuNotifikasiService.penerimaAdminDept', () => {
  it('menggabungkan Admin Dept dan PIC MCU departemen tanpa duplikasi', async () => {
    const findMany = jest.fn()
      .mockResolvedValueOnce([{ id: 1, email: 'admin@x.test' }])
      .mockResolvedValueOnce([{ id: 2, email: 'pic@x.test' }, { id: 1, email: 'admin@x.test' }]);
    const prisma = { user: { findMany }, departemen: { findFirst: jest.fn().mockResolvedValue({ id: 8 }) } } as unknown as PrismaService;
    const service = new McuNotifikasiService(prisma);

    await expect(service.penerimaAdminDept('PRODUKSI')).resolves.toEqual([
      { penerimaId: 1, penerimaEmail: 'admin@x.test' },
      { penerimaId: 2, penerimaEmail: 'pic@x.test' },
    ]);
    expect(findMany).toHaveBeenLastCalledWith({ where: { isActive: true, accessKeys: { has: 'MCU_PIC_DEPT:8' } }, select: { id: true, email: true } });
  });
});

describe('McuNotifikasiService.tandaiDibaca', () => {
  it('hanya menandai notifikasi milik penerima yang benar', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = { logNotifikasiMcu: { updateMany } } as unknown as PrismaService;
    const service = new McuNotifikasiService(prisma);

    const hasil = await service.tandaiDibaca(10, 5);

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 10, penerimaId: 5 } }),
    );
    expect(hasil).toEqual({ diperbarui: 1 });
  });
});

describe('McuNotifikasiService.kirimBanyak - WA ke nomor HP akun', () => {
  function siapkan(karyawan: unknown, akun: unknown) {
    const prisma = {
      logNotifikasiMcu: { create: jest.fn().mockResolvedValue({}) },
      karyawan: { findFirst: jest.fn().mockResolvedValue(karyawan) },
      user: { findUnique: jest.fn().mockResolvedValue(akun) },
    } as unknown as PrismaService;
    const whatsapp = { aktif: true, kirim: jest.fn().mockResolvedValue(undefined) };
    const service = new McuNotifikasiService(prisma, undefined, whatsapp as never);
    return { service, whatsapp };
  }

  it('waKeAkun: akun tanpa data karyawan (Dokter/Klinik/Admin Dept) dikirimi WA ke nomor akun', async () => {
    const { service, whatsapp } = siapkan(null, { name: 'Dokter A', phoneNumber: '0812', isActive: true });
    await service.kirimBanyak([{ ...ISI_DASAR, penerimaId: 5, waKeAkun: true, waAktif: true }]);
    expect(whatsapp.kirim).toHaveBeenCalledWith('0812', expect.stringContaining('Dokter A'), undefined, 'HC');
  });

  it('tanpa waKeAkun, akun tanpa data karyawan tidak dikirimi WA', async () => {
    const { service, whatsapp } = siapkan(null, { name: 'Dokter A', phoneNumber: '0812', isActive: true });
    await service.kirimBanyak([{ ...ISI_DASAR, penerimaId: 5 }]);
    expect(whatsapp.kirim).not.toHaveBeenCalled();
  });

  it('tidak mengirim WA tanpa opt-in pemicu meskipun penerima memiliki nomor', async () => {
    const { service, whatsapp } = siapkan({ nama: 'Budi', noTelepon: '0812' }, null);
    await service.kirimBanyak([{ ...ISI_DASAR, penerimaId: 5, waKeAkun: true }]);
    expect(whatsapp.kirim).not.toHaveBeenCalled();
  });

  it('nomor WA karyawan tetap diutamakan', async () => {
    const { service, whatsapp } = siapkan({ nama: 'Budi', noTelepon: '0899' }, { name: 'x', phoneNumber: '0812', isActive: true });
    await service.kirimBanyak([{ ...ISI_DASAR, penerimaId: 5, waKeAkun: true, waAktif: true }]);
    expect(whatsapp.kirim).toHaveBeenCalledWith('0899', expect.any(String), undefined, 'HC');
  });
});
