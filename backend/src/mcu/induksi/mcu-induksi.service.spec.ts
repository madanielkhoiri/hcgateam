import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { StatusInduksiUlang, StatusKerja, StatusKesehatanDirumahkan, StatusRekomendasi, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuKaryawanService } from '../karyawan/mcu-karyawan.service';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import { hariIni, tambahHari } from '../mcu-date.util';
import { McuInduksiService } from './mcu-induksi.service';

function aktor(role: UserRole, id = 1): AktorMcu {
  return { id, role, username: 'test' };
}

function rekomendasiFixture(overrides: Partial<{ status: StatusRekomendasi; induksiUlang: unknown }> = {}) {
  return {
    id: 1,
    status: overrides.status ?? StatusRekomendasi.FIT,
    induksiUlang: 'induksiUlang' in overrides ? overrides.induksiUlang : null,
    hasilMcu: {
      jadwalMcu: {
        karyawanId: 7,
        departemenId: 3,
        karyawan: { id: 7, nik: '1', nama: 'Budi' },
        departemen: { id: 3, namaDepartemen: 'GA' },
      },
    },
  };
}

function induksiFixture(overrides: Partial<{ status: StatusInduksiUlang; statusKerjaKaryawan: StatusKerja; sheId: number | null }> = {}) {
  return {
    id: 1,
    karyawanId: 7,
    sheId: overrides.sheId ?? null,
    status: overrides.status ?? StatusInduksiUlang.MENUNGGU_VERIFIKASI,
    departemenId: 3,
    tanggalPelaksanaan: new Date('2020-01-10T12:00:00.000Z'),
    fileLampiran: null,
    fileBukti: null,
    karyawan: { id: 7, nik: '1', nama: 'Budi', jabatan: 'OPERATOR HD', email: 'b@x.com', akunId: 70, statusKerja: overrides.statusKerjaKaryawan ?? StatusKerja.AKTIF },
    departemen: { id: 3, namaDepartemen: 'GA', adminAkunId: 30, adminAkun: { id: 30, email: 'a@x.com' } },
    rekomendasiPemic: { hasilMcu: { jadwalMcu: { tanggalMcu: new Date() } } },
  };
}

function buatService(overrides: {
  rekomendasi?: unknown;
  induksi?: unknown;
  departemenFindMany?: jest.Mock;
  create?: jest.Mock;
  update?: jest.Mock;
  karyawan?: unknown;
  /** Karyawan yang tertaut ke akun aktor (default: tidak tertaut). */
  karyawanAkun?: unknown;
  induksiBerjalan?: unknown;
  karyawanUpdate?: jest.Mock;
  induksiUpdateDalamTx?: jest.Mock;
  karyawanUpdateDalamTx?: jest.Mock;
  userAccount?: { departemen?: string; jabatan?: string; isActive?: boolean };
} = {}) {
  const create = overrides.create ?? jest.fn(({ data }) => Promise.resolve({ id: 1, ...data, karyawan: { id: 7, nik: '1', nama: 'Budi' }, departemen: { id: 3 } }));
  const update = overrides.update ?? jest.fn(({ data }) => Promise.resolve({ ...(induksiFixture() as object), ...data }));
  const karyawanUpdate = overrides.karyawanUpdate ?? jest.fn().mockResolvedValue({});
  const induksiUpdateDalamTx = overrides.induksiUpdateDalamTx ?? jest.fn(({ data }) => Promise.resolve({ ...(induksiFixture() as object), ...data }));
  const karyawanUpdateDalamTx = overrides.karyawanUpdateDalamTx ?? jest.fn().mockResolvedValue({});

  const prisma = {
    rekomendasiMcu: {
      findUnique: jest.fn().mockResolvedValue('rekomendasi' in overrides ? overrides.rekomendasi : rekomendasiFixture()),
    },
    mcuDokumenKaryawan: { findMany: jest.fn().mockResolvedValue([]) },
    induksiUlang: {
      findUnique: jest.fn().mockResolvedValue('induksi' in overrides ? overrides.induksi : induksiFixture()),
      findFirst: jest.fn().mockResolvedValue(overrides.induksiBerjalan ?? null),
      create,
      update,
    },
    karyawan: {
      findUnique: jest.fn(({ where }: { where: { akunId?: number } }) =>
        Promise.resolve(
          where?.akunId !== undefined
            ? overrides.karyawanAkun ?? null
            : 'karyawan' in overrides ? overrides.karyawan : { id: 7, statusKerja: StatusKerja.DIRUMAHKAN },
        ),
      ),
      update: karyawanUpdate,
    },
    user: { findUnique: jest.fn().mockResolvedValue({ departemen: "GA", jabatan: null, isActive: true, ...overrides.userAccount }) },
    departemen: { findMany: overrides.departemenFindMany ?? jest.fn().mockResolvedValue([{ id: 3 }]) },
    $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
      callback({
        induksiUlang: { update: induksiUpdateDalamTx },
        karyawan: { update: karyawanUpdateDalamTx },
      }),
    ),
  } as unknown as PrismaService;

  const akses = new McuAksesService(prisma);
  const karyawanService = { perbaruiMasaBerlaku: jest.fn().mockResolvedValue(undefined) } as unknown as McuKaryawanService;
  const notifikasi = {
    untukPeran: jest.fn().mockResolvedValue([]),
    penerimaPeran: jest.fn().mockResolvedValue([]),
    penerimaAdminDept: jest.fn().mockResolvedValue([]),
    penerimaPetugasSertifikat: jest.fn().mockResolvedValue([]),
    kirimBanyak: jest.fn().mockResolvedValue(undefined),
    duaKanal: jest.fn().mockReturnValue([]),
  } as unknown as McuNotifikasiService;

  const service = new McuInduksiService(prisma, akses, karyawanService, notifikasi);

  return { service, create, update, karyawanUpdate, induksiUpdateDalamTx, karyawanUpdateDalamTx, karyawanService };
}

describe('McuInduksiService.daftarkan', () => {
  it('menolak role selain Admin Dept/HC', async () => {
    const { service } = buatService();

    await expect(service.daftarkan(1, {} as any, aktor(UserRole.SHE))).rejects.toThrow(ForbiddenException);
  });

  it('melempar NotFoundException kalau rekomendasi tidak ada', async () => {
    const { service } = buatService({ rekomendasi: null });

    await expect(service.daftarkan(1, {} as any, aktor(UserRole.HC))).rejects.toThrow(NotFoundException);
  });

  it('menolak kalau rekomendasi bukan FIT', async () => {
    const { service } = buatService({ rekomendasi: rekomendasiFixture({ status: StatusRekomendasi.FOLLOW_UP }) });

    await expect(service.daftarkan(1, {} as any, aktor(UserRole.HC))).rejects.toThrow(
      'Induksi ulang hanya untuk rekomendasi berstatus FIT',
    );
  });

  it('menolak kalau rekomendasi sudah punya induksi ulang', async () => {
    const { service } = buatService({ rekomendasi: rekomendasiFixture({ induksiUlang: { id: 5 } }) });

    await expect(service.daftarkan(1, {} as any, aktor(UserRole.HC))).rejects.toThrow(
      'Induksi ulang untuk rekomendasi ini sudah didaftarkan',
    );
  });

  it('Admin Dept ditolak untuk karyawan di luar departemennya', async () => {
    const { service } = buatService({ departemenFindMany: jest.fn().mockResolvedValue([{ id: 99 }]) });

    await expect(service.daftarkan(1, {} as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('Admin OPD ber-role Admin Dept tetap tidak dapat mendaftarkan jadwal', async () => {
    const { service, create } = buatService({ userAccount: { departemen: 'PRODUKSI', jabatan: 'Admin OPD', isActive: true } });

    await expect(service.daftarkan(1, { tanggalPelaksanaan: '2099-01-11' } as any, aktor(UserRole.ADMIN_DEPT)))
      .rejects.toThrow(ForbiddenException);
    expect(create).not.toHaveBeenCalled();
  });

  it('menolak pendaftaran tanpa tanggal pelaksanaan', async () => {
    const { service, create } = buatService();

    await expect(service.daftarkan(1, { catatan: 'Segera' } as any, aktor(UserRole.HC))).rejects.toThrow(
      'Tanggal pelaksanaan induksi ulang wajib diisi',
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('menolak tanggal pelaksanaan sebelum hari ini', async () => {
    const { service, create } = buatService();

    await expect(
      service.daftarkan(1, { tanggalPelaksanaan: '2020-01-01' } as any, aktor(UserRole.HC)),
    ).rejects.toThrow('tidak boleh sebelum hari ini');
    expect(create).not.toHaveBeenCalled();
  });

  it('menolak jadwal kurang dari H-7', async () => {
    const { service, create } = buatService();
    const tanggal = tambahHari(hariIni(), 6).toISOString().slice(0, 10);

    await expect(service.daftarkan(1, { tanggalPelaksanaan: tanggal } as any, aktor(UserRole.HC))).rejects.toThrow('minimal H-7');
    expect(create).not.toHaveBeenCalled();
  });

  it('menolak jadwal selain Selasa, Kamis, atau Minggu', async () => {
    const { service, create } = buatService();

    await expect(service.daftarkan(1, { tanggalPelaksanaan: '2099-01-10' } as any, aktor(UserRole.HC))).rejects.toThrow('Selasa, Kamis, atau Minggu');
    expect(create).not.toHaveBeenCalled();
  });

  it('berhasil mengajukan -> DIAJUKAN (menunggu persetujuan SHE)', async () => {
    const { service, create } = buatService();

    await service.daftarkan(1, { tanggalPelaksanaan: '2099-01-11', catatan: 'Segera', fileLampiran: 'induksi-ulang/a.pdf' } as any, aktor(UserRole.HC));

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: StatusInduksiUlang.DIAJUKAN,
          fileLampiran: 'induksi-ulang/a.pdf',
          tanggalPelaksanaan: new Date('2099-01-11T12:00:00.000Z'),
        }),
      }),
    );
  });

  it('menyimpan label SIM dan sertifikat sejajar dengan berkas saat pengajuan dibuat', async () => {
    const { service, create } = buatService();

    await service.daftarkan(1, {
      tanggalPelaksanaan: '2099-01-11',
      fileLampiran: 'induksi-ulang/sim.jpg',
      fileLampiranTambahan: ['induksi-ulang/sertifikat.pdf'],
      fileLampiranKeterangan: ['SIM', 'Sertifikat'],
    } as any, aktor(UserRole.HC));

    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        fileLampiranKeterangan: ['SIM', 'Sertifikat'],
      }),
    }));
  });
});

describe('McuInduksiService.menungguPendaftaran', () => {
  it.each([
    ['PRODUKSI', 'ADMIN OPD'],
    ['PLANT', 'ADMIN PLANT'],
  ])('%s %s dapat membuka halaman petugas tanpa hak mendaftarkan jadwal', async (departemen, jabatan) => {
    const { service } = buatService({ userAccount: { departemen, jabatan, isActive: true } });

    await expect(service.menungguPendaftaran(aktor(UserRole.KARYAWAN))).resolves.toEqual([]);
  });

  it('akun karyawan biasa tetap tidak bisa membuka daftar pendaftaran', async () => {
    const { service } = buatService({ userAccount: { departemen: 'PRODUKSI', jabatan: 'OPERATOR', isActive: true } });

    await expect(service.menungguPendaftaran(aktor(UserRole.KARYAWAN))).rejects.toThrow(ForbiddenException);
  });
});

describe('McuInduksiService — persetujuan jadwal oleh SHE', () => {
  const diajukan = () => induksiFixture({ status: StatusInduksiUlang.DIAJUKAN });

  it('Admin Dept tidak dapat menyetujui jadwal', async () => {
    const { service } = buatService({ induksi: diajukan() });
    await expect(service.setujuiJadwal(1, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('SHE menyetujui -> TERJADWAL & sheId tercatat', async () => {
    const { service, update } = buatService({ induksi: diajukan() });
    await service.setujuiJadwal(1, aktor(UserRole.SHE, 8));
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: StatusInduksiUlang.TERJADWAL, sheId: 8 }) }),
    );
  });

  it('hanya pengajuan yang menunggu keputusan yang bisa disetujui', async () => {
    const { service } = buatService({ induksi: induksiFixture({ status: StatusInduksiUlang.TERJADWAL }) });
    await expect(service.setujuiJadwal(1, aktor(UserRole.SHE))).rejects.toThrow('tidak sedang menunggu');
  });

  it('SHE menolak -> DITOLAK dengan alasan, alasan wajib', async () => {
    const { service, update } = buatService({ induksi: diajukan() });
    await expect(service.tolakJadwal(1, { alasan: ' ' }, aktor(UserRole.SHE))).rejects.toThrow('Alasan');
    await service.tolakJadwal(1, { alasan: 'Bentrok jadwal' }, aktor(UserRole.SHE));
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: StatusInduksiUlang.DITOLAK, alasanTolak: 'Bentrok jadwal' }) }),
    );
  });

  it('Admin Dept mengajukan ulang setelah ditolak -> DIAJUKAN', async () => {
    const { service, update } = buatService({ induksi: induksiFixture({ status: StatusInduksiUlang.DITOLAK }) });
    await service.ajukanUlang(1, { tanggalPelaksanaan: '2099-03-01' }, aktor(UserRole.ADMIN_DEPT));
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: StatusInduksiUlang.DIAJUKAN, alasanTolak: null }) }),
    );
  });

  it('SHE tidak dapat mengajukan ulang', async () => {
    const { service } = buatService({ induksi: induksiFixture({ status: StatusInduksiUlang.DITOLAK }) });
    await expect(service.ajukanUlang(1, { tanggalPelaksanaan: '2099-03-01' }, aktor(UserRole.SHE))).rejects.toThrow(ForbiddenException);
  });
});

describe('McuInduksiService — bukti pelaksanaan', () => {
  it('Admin Dept upload bukti -> MENUNGGU_VERIFIKASI', async () => {
    const { service, update } = buatService({ induksi: induksiFixture({ status: StatusInduksiUlang.TERJADWAL }) });
    await service.unggahBukti(1, { fileBukti: 'induksi-ulang/b.pdf' }, aktor(UserRole.ADMIN_DEPT));
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: StatusInduksiUlang.MENUNGGU_VERIFIKASI, fileBukti: 'induksi-ulang/b.pdf' }),
      }),
    );
  });

  it('bukti ditolak sebelum jadwal disetujui', async () => {
    const { service } = buatService({ induksi: induksiFixture({ status: StatusInduksiUlang.DIAJUKAN }) });
    await expect(service.unggahBukti(1, { fileBukti: 'x.pdf' }, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow('disetujui SHE');
  });

  it('bukti ditolak sebelum tanggal pelaksanaan tiba', async () => {
    const { service } = buatService({
      induksi: { ...induksiFixture({ status: StatusInduksiUlang.TERJADWAL }), tanggalPelaksanaan: new Date('2099-01-01T12:00:00.000Z') },
    });
    await expect(service.unggahBukti(1, { fileBukti: 'x.pdf' }, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow('setelah pelaksanaan');
  });

  it('SHE menolak bukti -> kembali TERJADWAL', async () => {
    const { service, update } = buatService();
    await service.tolakBukti(1, { alasan: 'Foto buram' }, aktor(UserRole.SHE, 8));
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: StatusInduksiUlang.TERJADWAL, alasanTolak: 'Foto buram' }) }),
    );
  });
});

describe('McuInduksiService — SHE yang juga karyawan', () => {
  it('SHE tidak dapat menyetujui induksi ulang miliknya sendiri', async () => {
    const { service, update } = buatService({ karyawanAkun: { id: 7 }, induksi: induksiFixture({ status: StatusInduksiUlang.DIAJUKAN }) });

    await expect(service.setujuiJadwal(1, aktor(UserRole.SHE, 8))).rejects.toThrow('milik Anda sendiri');
    expect(update).not.toHaveBeenCalled();
  });

  it('SHE tidak dapat menyelesaikan induksi ulang miliknya sendiri', async () => {
    const { service, karyawanService } = buatService({ karyawanAkun: { id: 7 } });

    await expect(service.selesaikan(1, {} as any, aktor(UserRole.SHE, 8))).rejects.toThrow(ForbiddenException);
    expect(karyawanService.perbaruiMasaBerlaku).not.toHaveBeenCalled();
  });

  it('SHE tetap dapat memproses induksi karyawan lain', async () => {
    const { service, update } = buatService({ karyawanAkun: { id: 99 }, induksi: induksiFixture({ status: StatusInduksiUlang.DIAJUKAN }) });

    await service.setujuiJadwal(1, aktor(UserRole.SHE, 8));
    expect(update).toHaveBeenCalled();
  });
});

describe('McuInduksiService.selesaikan', () => {
  it('menolak role selain SHE/HC', async () => {
    const { service } = buatService();

    await expect(service.selesaikan(1, {} as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('menolak menyelesaikan sebelum bukti pelaksanaan diupload', async () => {
    const { service } = buatService({ induksi: induksiFixture({ status: StatusInduksiUlang.TERJADWAL }) });

    await expect(service.selesaikan(1, {}, aktor(UserRole.SHE))).rejects.toThrow('bukti pelaksanaan');
  });

  it('menolak menyelesaikan induksi yang sudah SELESAI', async () => {
    const { service } = buatService({ induksi: induksiFixture({ status: StatusInduksiUlang.SELESAI }) });

    await expect(service.selesaikan(1, {}, aktor(UserRole.SHE))).rejects.toThrow('Induksi ulang sudah selesai');
  });

  it('berhasil menyelesaikan -> memperbarui masa berlaku MCU karyawan', async () => {
    const { service, karyawanService } = buatService();

    await service.selesaikan(1, {}, aktor(UserRole.SHE));

    expect(karyawanService.perbaruiMasaBerlaku).toHaveBeenCalledWith(7, expect.any(Date), expect.anything());
  });

  it('karyawan berstatus DIRUMAHKAN diaktifkan kembali setelah induksi FIT MCU selesai', async () => {
    const { service, karyawanUpdateDalamTx } = buatService({
      induksi: induksiFixture({ statusKerjaKaryawan: StatusKerja.DIRUMAHKAN }),
      induksiUpdateDalamTx: jest.fn(({ data }) => Promise.resolve({ ...induksiFixture({ statusKerjaKaryawan: StatusKerja.DIRUMAHKAN }), ...data })),
    });

    await service.selesaikan(1, {}, aktor(UserRole.SHE));

    expect(karyawanUpdateDalamTx).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ statusKerja: StatusKerja.AKTIF, statusKesehatanDirumahkan: null }),
      }),
    );
  });

  it('karyawan yang sudah AKTIF tidak ikut diubah statusnya', async () => {
    const { service, karyawanUpdateDalamTx } = buatService({
      induksi: induksiFixture({ statusKerjaKaryawan: StatusKerja.AKTIF }),
      induksiUpdateDalamTx: jest.fn(({ data }) => Promise.resolve({ ...induksiFixture({ statusKerjaKaryawan: StatusKerja.AKTIF }), ...data })),
    });

    await service.selesaikan(1, {}, aktor(UserRole.SHE));

    expect(karyawanUpdateDalamTx).not.toHaveBeenCalled();
  });
});

describe('McuInduksiService.tandaiFitSakit', () => {
  it('menolak role selain HC/Dokter', async () => {
    const { service } = buatService();

    await expect(service.tandaiFitSakit(7, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('melempar NotFoundException kalau karyawan tidak ada', async () => {
    const { service } = buatService({ karyawan: null });

    await expect(service.tandaiFitSakit(7, aktor(UserRole.HC))).rejects.toThrow(NotFoundException);
  });

  it('menolak kalau karyawan tidak berstatus DIRUMAHKAN', async () => {
    const { service } = buatService({ karyawan: { id: 7, statusKerja: StatusKerja.AKTIF } });

    await expect(service.tandaiFitSakit(7, aktor(UserRole.HC))).rejects.toThrow(
      'Tahap FIT dari sakit hanya berlaku untuk karyawan dirumahkan',
    );
  });

  it('berhasil menandai FIT_SAKIT untuk karyawan dirumahkan', async () => {
    const { service, karyawanUpdate } = buatService({ karyawan: { id: 7, statusKerja: StatusKerja.DIRUMAHKAN } });

    await service.tandaiFitSakit(7, aktor(UserRole.DOKTER));

    expect(karyawanUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { statusKesehatanDirumahkan: StatusKesehatanDirumahkan.FIT_SAKIT },
      }),
    );
  });
});

describe('McuInduksiService — induksi ulang tambahan (tanpa MCU baru)', () => {
  const karyawanSiti = { id: 7, nik: '25001482', nama: 'Siti', email: null, akunId: null, departemenId: 3, statusKerja: StatusKerja.AKTIF, departemen: { namaDepartemen: 'HCGA' } };
  const dto = { karyawanId: 7, tanggalPelaksanaan: '2099-02-01', alasan: 'Setelah MCU Khusus' };

  it('hanya Admin HC / Admin Utama', async () => {
    const { service } = buatService({ karyawan: karyawanSiti });
    await expect(service.daftarkanTambahan(dto as any, aktor(UserRole.SHE))).rejects.toThrow(ForbiddenException);
    await expect(service.daftarkanTambahan(dto as any, aktor(UserRole.ADMIN_DEPT))).rejects.toThrow(ForbiddenException);
  });

  it('alasan wajib diisi', async () => {
    const { service, create } = buatService({ karyawan: karyawanSiti });
    await expect(service.daftarkanTambahan({ ...dto, alasan: '  ' } as any, aktor(UserRole.HC))).rejects.toThrow('Alasan');
    expect(create).not.toHaveBeenCalled();
  });

  it('ditolak bila masih ada induksi yang belum selesai', async () => {
    const { service, create } = buatService({ karyawan: karyawanSiti, induksiBerjalan: { id: 3 } });
    await expect(service.daftarkanTambahan(dto as any, aktor(UserRole.HC))).rejects.toThrow('belum selesai');
    expect(create).not.toHaveBeenCalled();
  });

  it('karyawan resign ditolak', async () => {
    const { service } = buatService({ karyawan: { ...karyawanSiti, statusKerja: StatusKerja.RESIGN } });
    await expect(service.daftarkanTambahan(dto as any, aktor(UserRole.HC))).rejects.toThrow('resign');
  });

  it('berhasil -> tambahan, tanpa rekomendasi, menunggu persetujuan SHE', async () => {
    const { service, create } = buatService({ karyawan: karyawanSiti });
    await service.daftarkanTambahan(dto as any, aktor(UserRole.HC));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          karyawanId: 7,
          tambahan: true,
          alasanTambahan: 'Setelah MCU Khusus',
          status: StatusInduksiUlang.DIAJUKAN,
        }),
      }),
    );
    expect(create.mock.calls[0][0].data.rekomendasiPemicId).toBeUndefined();
  });

  it('menyelesaikan induksi tambahan TIDAK mengubah masa berlaku MCU', async () => {
    const tambahan = { ...induksiFixture({ status: StatusInduksiUlang.MENUNGGU_VERIFIKASI }), tambahan: true, rekomendasiPemic: null };
    const { service, karyawanService, induksiUpdateDalamTx } = buatService({
      induksi: tambahan,
      induksiUpdateDalamTx: jest.fn(({ data }) => Promise.resolve({ ...tambahan, ...data })),
    });
    await service.selesaikan(1, {} as any, aktor(UserRole.SHE, 8));
    expect(induksiUpdateDalamTx).toHaveBeenCalled();
    expect(karyawanService.perbaruiMasaBerlaku).not.toHaveBeenCalled();
  });
});

describe('McuInduksiService.tambahLampiran', () => {
  const adminDept = aktor(UserRole.ADMIN_DEPT, 99);

  it('menyimpan banyak berkas dummy beserta keterangan, menjaga posisi label berkas lama', async () => {
    const existing = {
      ...induksiFixture(),
      fileLampiranTambahan: ['mcu/induksi-ulang/berkas-lama.pdf'],
      fileLampiranKeterangan: [],
    };
    const { service, update } = buatService({ induksi: existing, userAccount: { departemen: 'PRODUKSI', jabatan: 'ADMIN OPD' } });
    const paths = [
      'mcu/induksi-ulang/sim-operator.jpg',
      'mcu/induksi-ulang/sertifikat-k3.pdf',
      'mcu/induksi-ulang/cof-suk.png',
    ];
    const keterangan = ['SIM Operator', 'Sertifikat K3', 'COF dan SUK'];

    await service.tambahLampiran(1, paths, keterangan, adminDept);

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 1 },
      data: {
        fileLampiranTambahan: { push: paths },
        fileLampiranKeterangan: ['', ...keterangan],
      },
    }));
  });

  it('mengizinkan lampiran dengan keterangan yang hanya diisi sebagian', async () => {
    const { service, update } = buatService({ userAccount: { departemen: 'PRODUKSI', jabatan: 'ADMIN OPD' } });
    const paths = ['mcu/induksi-ulang/sim.jpg', 'mcu/induksi-ulang/cof.pdf'];

    await service.tambahLampiran(1, paths, ['SIM Operator'], adminDept);

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        fileLampiranTambahan: { push: paths },
        fileLampiranKeterangan: ['SIM Operator', ''],
      }),
    }));
  });

  it('mempertahankan label berkas utama saat menambahkan berkas ke induksi yang sudah ada', async () => {
    const existing = {
      ...induksiFixture(),
      fileLampiran: 'mcu/induksi-ulang/sim-lama.jpg',
      fileLampiranTambahan: ['mcu/induksi-ulang/sertifikat-lama.pdf'],
      fileLampiranKeterangan: ['Sertifikat lama'],
    };
    const { service, update } = buatService({ induksi: existing, userAccount: { departemen: 'PRODUKSI', jabatan: 'ADMIN OPD' } });

    await service.tambahLampiran(1, ['mcu/induksi-ulang/sim-baru.jpg'], ['SIM baru'], adminDept);

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        fileLampiranKeterangan: ['', 'Sertifikat lama', 'SIM baru'],
      }),
    }));
  });

  it('mengizinkan semua lampiran tanpa keterangan', async () => {
    const { service, update } = buatService({ userAccount: { departemen: 'PLANT', jabatan: 'ADMIN PLANT' } });

    await service.tambahLampiran(1, ['mcu/induksi-ulang/sim.jpg'], undefined, adminDept);

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ fileLampiranKeterangan: [''] }),
    }));
  });

  it('menolak keterangan lebih banyak daripada berkas', async () => {
    const { service, update } = buatService({ userAccount: { departemen: 'PLANT', jabatan: 'ADMIN PLANT' } });

    await expect(service.tambahLampiran(
      1,
      ['mcu/induksi-ulang/sim.jpg'],
      ['SIM', 'SUK'],
      adminDept,
    )).rejects.toThrow('tidak boleh melebihi jumlah berkas');
    expect(update).not.toHaveBeenCalled();
  });

  it('menolak akun Operator meskipun masih memiliki access key lama', async () => {
    const { service, update } = buatService({ userAccount: { departemen: 'PRODUKSI', jabatan: 'OPERATOR', isActive: true } });
    const operatorLama = { ...aktor(UserRole.KARYAWAN, 99), accessKeys: ['MCU_INDUKSI_UNGGAH_BERKAS'] };

    await expect(service.tambahLampiran(1, ['mcu/induksi-ulang/sim.jpg'], undefined, operatorLama))
      .rejects.toThrow(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });

  it('mengizinkan karyawan Operator melengkapi SIM/JMO pada re-induksi miliknya', async () => {
    const { service, update } = buatService({ karyawanAkun: { id: 7, jabatan: 'OPERATOR HD' } });
    const operator = aktor(UserRole.KARYAWAN, 70);

    await service.tambahLampiran(1, ['mcu/induksi-ulang/jmo.jpg'], ['JMO'], operator);

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 1 },
      data: expect.objectContaining({
        fileLampiranTambahan: { push: ['mcu/induksi-ulang/jmo.jpg'] },
        fileLampiranKeterangan: ['JMO'],
      }),
    }));
  });
});
