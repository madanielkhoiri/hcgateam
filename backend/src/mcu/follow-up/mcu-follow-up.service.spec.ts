import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { StatusFollowUp, StatusReview, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuFileService } from '../common/mcu-file.service';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import { hariIni, tambahBulan, tambahHari } from '../mcu-date.util';
import { McuFollowUpService } from './mcu-follow-up.service';

function aktor(role: UserRole, id = 1): AktorMcu {
  return { id, role, username: 'test' };
}

function followUpFixture(overrides: Partial<{
  status: StatusFollowUp;
  batasWaktuFu: Date | null;
  karyawanId: number;
  tanggalMcu: Date;
  tanggalPilihanKaryawan: Date | null;
}> = {}) {
  return {
    id: 1,
    karyawanId: overrides.karyawanId ?? 7,
    status: overrides.status ?? StatusFollowUp.MENUNGGU_TANGGAL,
    batasWaktuFu: overrides.batasWaktuFu ?? null,
    tanggalPilihanKaryawan: overrides.tanggalPilihanKaryawan ?? null,
    jumlahReminderHc: 0,
    karyawan: {
      id: 7,
      nama: 'Budi',
      email: 'budi@x.com',
      akunId: 70,
      departemenId: 3,
      departemen: { id: 3, adminAkunId: 30, adminAkun: { id: 30, email: 'a@x.com' } },
    },
    rekomendasi: {
      hasilMcu: { jadwalMcu: { tanggalMcu: overrides.tanggalMcu ?? hariIni() } },
    },
  };
}

function buatService(overrides: {
  followUp?: unknown;
  update?: jest.Mock;
  karyawanDariAkun?: unknown;
  klinikDariAkun?: unknown;
  hasilFollowUpCreate?: jest.Mock;
  findMany?: jest.Mock;
  count?: jest.Mock;
} = {}) {
  const update = overrides.update ?? jest.fn(({ data }) => Promise.resolve({ ...(followUpFixture() as object), ...data }));
  const hasilFollowUpCreate = overrides.hasilFollowUpCreate ?? jest.fn(({ data }) => Promise.resolve({ id: 500, ...data }));
  const followUpUpdateDalamTx = jest.fn().mockResolvedValue({});
  const findMany = overrides.findMany ?? jest.fn().mockResolvedValue([]);
  const count = overrides.count ?? jest.fn().mockResolvedValue(0);

  const prisma = {
    followUp: {
      findUnique: jest.fn().mockResolvedValue('followUp' in overrides ? overrides.followUp : followUpFixture()),
      update,
      findMany,
      count,
    },
    logNotifikasiMcu: { findFirst: jest.fn().mockResolvedValue(null) },
    karyawan: {
      findUnique: jest.fn().mockResolvedValue(overrides.karyawanDariAkun ?? null),
    },
    klinik: {
      findFirst: jest.fn().mockResolvedValue('klinikDariAkun' in overrides ? overrides.klinikDariAkun : { id: 5 }),
      findUnique: jest.fn().mockResolvedValue({ id: 5, statusAktif: true }),
    },
    $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
      callback({
        hasilFollowUp: { create: hasilFollowUpCreate },
        followUp: { update: followUpUpdateDalamTx },
      }),
    ),
  } as unknown as PrismaService;

  const akses = new McuAksesService(prisma);
  const berkas = { simpan: jest.fn().mockReturnValue('mcu/hasil-follow-up/x.pdf') } as unknown as McuFileService;
  const notifikasi = {
    penerimaPeran: jest.fn().mockResolvedValue([]),
    penerimaAdminDept: jest.fn().mockResolvedValue([]),
    kirimBanyak: jest.fn().mockResolvedValue(undefined),
    duaKanal: jest.fn().mockReturnValue([]),
  } as unknown as McuNotifikasiService;

  const service = new McuFollowUpService(prisma, akses, berkas, notifikasi);

  return { service, prisma, update, hasilFollowUpCreate, followUpUpdateDalamTx, findMany, count, notifikasi };
}

function isoTanggal(date: Date): string {
  return date.toISOString().slice(0, 10);
}

describe('McuFollowUpService.kirimReminderH3', () => {
  it('mengirim reminder H-3 ke nomor karyawan dan mencegah kirim ulang pada hari yang sama', async () => {
    const jadwal = {
      ...followUpFixture({
        status: StatusFollowUp.TERJADWAL,
        tanggalPilihanKaryawan: tambahHari(hariIni(), 3),
      }),
      karyawan: {
        ...followUpFixture().karyawan,
        noTelepon: '0812345678',
      },
    };
    const findMany = jest.fn().mockResolvedValue([jadwal]);
    const { service, notifikasi } = buatService({ findMany });

    const hasil = await service.kirimReminderH3();

    expect(hasil).toEqual({ followUp: 1, terkirim: 1 });
    expect(notifikasi.duaKanal).toHaveBeenCalledWith(
      expect.objectContaining({
        refTabel: 'reminder_fu_h3',
        waAktif: true,
        waNomor: '0812345678',
      }),
    );
  });
});

describe('McuFollowUpService.tetapkanBatas', () => {
  it('menolak role selain HC', async () => {
    const { service } = buatService();

    await expect(
      service.tetapkanBatas(1, { batasWaktuFu: isoTanggal(hariIni()) } as any, aktor(UserRole.ADMIN_DEPT)),
    ).rejects.toThrow(ForbiddenException);
  });

  it('menolak batas akhir sebelum tanggal mulai', async () => {
    const { service } = buatService({ followUp: followUpFixture({ tanggalMcu: hariIni() }) });

    await expect(
      service.tetapkanBatas(
        1,
        { tanggalMulaiFu: isoTanggal(tambahHari(hariIni(), 10)), batasWaktuFu: isoTanggal(tambahHari(hariIni(), 5)) } as any,
        aktor(UserRole.HC),
      ),
    ).rejects.toThrow('tidak boleh sebelum tanggal mulai');
  });

  it('rentang dari Dokter boleh lebih dari 2 bulan (Dokter yang menentukan)', async () => {
    const { service, update } = buatService({ followUp: followUpFixture({ tanggalMcu: hariIni() }) });
    await service.tetapkanBatas(1, { batasWaktuFu: isoTanggal(tambahBulan(hariIni(), 3)), posBiaya: 'MANDIRI' } as any, aktor(UserRole.HC));
    expect(update).toHaveBeenCalled();
  });

  it('menolak batas waktu di masa lalu', async () => {
    const { service } = buatService({ followUp: followUpFixture({ tanggalMcu: hariIni() }) });
    const kemarin = tambahHari(hariIni(), -1);

    await expect(
      service.tetapkanBatas(1, { batasWaktuFu: isoTanggal(kemarin) } as any, aktor(UserRole.HC)),
    ).rejects.toThrow('Batas waktu FU tidak boleh lebih awal dari hari ini');
  });

  it('berhasil menetapkan batas & mereset status TERLAMBAT_RESCHEDULE jadi MENUNGGU_TANGGAL', async () => {
    const { service, update } = buatService({
      followUp: followUpFixture({ status: StatusFollowUp.TERLAMBAT_RESCHEDULE, tanggalMcu: hariIni() }),
    });
    const batasValid = tambahHari(hariIni(), 10);

    await service.tetapkanBatas(1, { batasWaktuFu: isoTanggal(batasValid) } as any, aktor(UserRole.HC, 9));

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ditetapkanOlehHcId: 9,
          status: StatusFollowUp.MENUNGGU_TANGGAL,
        }),
      }),
    );
  });
});

describe('McuFollowUpService.pilihTanggal', () => {
  it('karyawan tidak dapat menentukan jadwal FU; Admin Dept yang menetapkan', async () => {
    const { service } = buatService({ followUp: followUpFixture({ batasWaktuFu: tambahHari(hariIni(), 5) }) });
    await expect(
      service.pilihTanggal(1, { tanggalPilihanKaryawan: isoTanggal(hariIni()), klinikId: 5 } as any, aktor(UserRole.KARYAWAN, 70)),
    ).rejects.toThrow(ForbiddenException);
  });

  it('menolak kalau rentang FU belum ditentukan', async () => {
    const { service } = buatService({ followUp: followUpFixture({ batasWaktuFu: null }) });

    await expect(
      service.pilihTanggal(1, { tanggalPilihanKaryawan: isoTanggal(hariIni()), klinikId: 5 } as any, aktor(UserRole.HC)),
    ).rejects.toThrow('Rentang waktu Follow Up belum ditentukan');
  });

  it('menolak tanggal sebelum tanggal mulai dari Dokter', async () => {
    const { service } = buatService({
      followUp: { ...followUpFixture({ batasWaktuFu: tambahHari(hariIni(), 20) }), tanggalMulaiFu: tambahHari(hariIni(), 7) },
    });

    await expect(
      service.pilihTanggal(1, { tanggalPilihanKaryawan: isoTanggal(tambahHari(hariIni(), 2)), klinikId: 5 } as any, aktor(UserRole.HC)),
    ).rejects.toThrow('paling cepat');
  });

  it('klinik wajib dipilih', async () => {
    const { service } = buatService({ followUp: followUpFixture({ batasWaktuFu: tambahHari(hariIni(), 10) }) });

    await expect(
      service.pilihTanggal(1, { tanggalPilihanKaryawan: isoTanggal(tambahHari(hariIni(), 3)) } as any, aktor(UserRole.HC)),
    ).rejects.toThrow('Klinik tujuan');
  });

  it('menolak tanggal pilihan di masa lalu', async () => {
    const { service } = buatService({
      followUp: followUpFixture({ batasWaktuFu: tambahHari(hariIni(), 10) }),
    });
    const kemarin = tambahHari(hariIni(), -1);

    await expect(
      service.pilihTanggal(1, { tanggalPilihanKaryawan: isoTanggal(kemarin) } as any, aktor(UserRole.HC)),
    ).rejects.toThrow('Tanggal Follow Up tidak boleh di masa lalu');
  });

  it('menolak tanggal pilihan melewati batas waktu', async () => {
    const { service } = buatService({
      followUp: followUpFixture({ batasWaktuFu: tambahHari(hariIni(), 5) }),
    });
    const lewatBatas = tambahHari(hariIni(), 10);

    await expect(
      service.pilihTanggal(1, { tanggalPilihanKaryawan: isoTanggal(lewatBatas) } as any, aktor(UserRole.HC)),
    ).rejects.toThrow(/melewati batas/);
  });

  it('berhasil memilih tanggal dalam batas -> status TERJADWAL', async () => {
    const { service, update } = buatService({
      followUp: followUpFixture({ batasWaktuFu: tambahHari(hariIni(), 10) }),
    });
    const pilihan = tambahHari(hariIni(), 3);

    await service.pilihTanggal(1, { tanggalPilihanKaryawan: isoTanggal(pilihan), klinikId: 5 } as any, aktor(UserRole.HC));

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: StatusFollowUp.TERJADWAL, klinikId: 5 }) }),
    );
  });
});

describe('McuFollowUpService.unggahHasil', () => {
  const FILE = { originalname: 'hasil.pdf' } as Express.Multer.File;

  it('menolak karyawan lain yang bukan pemilik Follow Up', async () => {
    const { service } = buatService({
      followUp: followUpFixture({ karyawanId: 7 }),
      karyawanDariAkun: { id: 99 },
    });

    await expect(service.unggahHasil(1, FILE, aktor(UserRole.KARYAWAN))).rejects.toThrow(NotFoundException);
  });

  it('menolak upload kalau Follow Up sudah SELESAI', async () => {
    const { service } = buatService({ followUp: followUpFixture({ status: StatusFollowUp.SELESAI }) });

    await expect(service.unggahHasil(1, FILE, aktor(UserRole.HC))).rejects.toThrow('Follow Up ini sudah ditutup');
  });

  it('menolak upload hasil sebelum tanggal FU dipilih', async () => {
    const { service } = buatService({ followUp: followUpFixture() });

    await expect(service.unggahHasil(1, FILE, aktor(UserRole.HC, 9))).rejects.toThrow('Pilih dan tetapkan tanggal');
  });

  it('menolak upload hasil sebelum tanggal pelaksanaan FU', async () => {
    const { service } = buatService({
      followUp: followUpFixture({ status: StatusFollowUp.TERJADWAL, tanggalPilihanKaryawan: tambahHari(hariIni(), 2) }),
    });

    await expect(service.unggahHasil(1, FILE, aktor(UserRole.HC, 9))).rejects.toThrow('Upload hasil setelah pemeriksaan');
  });

  it('berhasil upload -> catat hasilFollowUp MENUNGGU review & followUp jadi TERLAKSANA', async () => {
    const { service, hasilFollowUpCreate, followUpUpdateDalamTx } = buatService({
      followUp: followUpFixture({ status: StatusFollowUp.TERJADWAL, tanggalPilihanKaryawan: hariIni() }),
    });

    await service.unggahHasil(1, FILE, aktor(UserRole.HC, 9));

    expect(hasilFollowUpCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ diunggahOlehId: 9, statusReview: StatusReview.MENUNGGU }),
      }),
    );
    expect(followUpUpdateDalamTx).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: StatusFollowUp.TERLAKSANA } }),
    );
  });
});

describe('McuFollowUpService.reminderFuTerlambat', () => {
  it('menolak role selain HC', async () => {
    const { service } = buatService();

    await expect(service.reminderFuTerlambat(1, {}, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('menolak kalau Follow Up sudah SELESAI', async () => {
    const { service } = buatService({ followUp: followUpFixture({ status: StatusFollowUp.SELESAI }) });

    await expect(service.reminderFuTerlambat(1, {}, aktor(UserRole.HC))).rejects.toThrow(
      'Follow Up ini sudah ditutup',
    );
  });

  it('berhasil menandai TERLAMBAT_RESCHEDULE & menambah jumlahReminderHc', async () => {
    const { service, update } = buatService();

    await service.reminderFuTerlambat(1, {}, aktor(UserRole.HC));

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: StatusFollowUp.TERLAMBAT_RESCHEDULE,
          jumlahReminderHc: { increment: 1 },
        }),
      }),
    );
  });

  it('batas baru ikut disimpan agar Admin Dept bisa menjadwalkan ulang', async () => {
    const { service, update } = buatService();
    const baru = tambahHari(hariIni(), 14);

    await service.reminderFuTerlambat(1, { batasBaru: baru.toISOString().slice(0, 10) }, aktor(UserRole.HC));

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          batasWaktuFu: expect.any(Date),
          status: StatusFollowUp.TERLAMBAT_RESCHEDULE,
        }),
      }),
    );
  });

  it('menolak batas baru di masa lalu', async () => {
    const { service } = buatService();
    const lalu = tambahHari(hariIni(), -2).toISOString().slice(0, 10);

    await expect(service.reminderFuTerlambat(1, { batasBaru: lalu }, aktor(UserRole.HC))).rejects.toThrow(
      'Batas FU baru tidak boleh lebih awal dari hari ini',
    );
  });
});

describe('McuFollowUpService.detail — melewatiBatas', () => {
  it('melewatiBatas true kalau batas sudah lewat dan status belum SELESAI', async () => {
    const { service } = buatService({
      followUp: followUpFixture({ batasWaktuFu: tambahHari(hariIni(), -3), status: StatusFollowUp.MENUNGGU_TANGGAL }),
    });

    const hasil = await service.detail(1, aktor(UserRole.HC));

    expect(hasil.melewatiBatas).toBe(true);
  });

  it('melewatiBatas false kalau status sudah SELESAI walau batas sudah lewat', async () => {
    const { service } = buatService({
      followUp: followUpFixture({ batasWaktuFu: tambahHari(hariIni(), -3), status: StatusFollowUp.SELESAI }),
    });

    const hasil = await service.detail(1, aktor(UserRole.HC));

    expect(hasil.melewatiBatas).toBe(false);
  });

  it('melempar NotFoundException kalau Follow Up tidak ada', async () => {
    const { service } = buatService({ followUp: null });

    await expect(service.detail(1, aktor(UserRole.HC))).rejects.toThrow(NotFoundException);
  });
});

describe('McuFollowUpService.daftar — scoping Karyawan wajib sisi server', () => {
  it('Karyawan dipaksa lihat FU miliknya sendiri, mengabaikan karyawanId dari client', async () => {
    const { service, findMany } = buatService({ karyawanDariAkun: { id: 7 } });

    await service.daftar({ karyawanId: 999 }, aktor(UserRole.KARYAWAN, 70));

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ karyawanId: 7 }) }),
    );
  });

  it('HC tetap bebas filter karyawanId manapun (tidak dipaksa scoping)', async () => {
    const { service, findMany } = buatService();

    await service.daftar({ karyawanId: 42 }, aktor(UserRole.HC));

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ karyawanId: 42 }) }),
    );
  });
});

describe('McuFollowUpService.daftar — pencarian nama/NIK karyawan', () => {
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
          karyawan: {
            OR: [
              { nama: { contains: 'budi', mode: 'insensitive' } },
              { nik: { contains: 'budi', mode: 'insensitive' } },
            ],
          },
        }),
      }),
    );
  });

  it('menggabungkan filter status dan cari sekaligus', async () => {
    const { service, findMany } = buatService();

    await service.daftar({ status: StatusFollowUp.MENUNGGU_TANGGAL, cari: 'budi' }, aktor(UserRole.HC));

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: StatusFollowUp.MENUNGGU_TANGGAL,
          karyawan: expect.any(Object),
        }),
      }),
    );
  });
});

describe('McuFollowUpService.antreanReviewUlang', () => {
  it('menolak role selain HC/Dokter', async () => {
    const { service } = buatService();

    await expect(service.antreanReviewUlang(aktor(UserRole.KARYAWAN))).rejects.toThrow(ForbiddenException);
  });
});

describe('McuFollowUpService — akun Klinik hanya melihat FU kliniknya', () => {
  it('daftar() difilter ke klinik milik akun', async () => {
    const { service, findMany } = buatService({ klinikDariAkun: { id: 5 } });

    await service.daftar({}, aktor(UserRole.KLINIK, 50));

    const where = findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { klinikId: 5 },
      { klinikId: null, rekomendasi: { hasilMcu: { jadwalMcu: { klinikId: 5 } } } },
    ]);
  });

  it('akun Klinik yang belum tertaut ke klinik tidak melihat data apa pun', async () => {
    const { service, findMany } = buatService({ klinikDariAkun: null });

    await service.daftar({}, aktor(UserRole.KLINIK, 50));

    expect(findMany.mock.calls[0][0].where.OR[0]).toEqual({ klinikId: -1 });
  });

  it('detail() FU klinik lain -> tidak ditemukan', async () => {
    const { service } = buatService({ count: jest.fn().mockResolvedValue(0) });

    await expect(service.detail(1, aktor(UserRole.KLINIK, 50))).rejects.toThrow(NotFoundException);
  });

  it('HC tidak dibatasi per klinik', async () => {
    const { service, findMany } = buatService();

    await service.daftar({}, aktor(UserRole.HC));

    expect(findMany.mock.calls[0][0].where.OR).toBeUndefined();
  });
});
