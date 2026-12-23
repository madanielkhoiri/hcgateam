import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { McuAksesService } from './mcu-akses.service';
import { AktorMcu } from './mcu-aktor';

function aktor(role: UserRole, id = 1): AktorMcu {
  return { id, role, username: 'test' };
}

describe('McuAksesService.peranAktor / punyaPeran', () => {
  const akses = new McuAksesService({} as any);

  it.each([UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.SECTION_HEAD])(
    'role portal super (%s) dianggap memegang SEMUA peran MCU sekaligus',
    (role) => {
      const peran = akses.peranAktor(aktor(role));

      expect(peran).toEqual(
        expect.arrayContaining([
          UserRole.KARYAWAN,
          UserRole.ADMIN_DEPT,
          UserRole.HC,
          UserRole.DOKTER,
          UserRole.SHE,
          UserRole.KLINIK,
        ]),
      );
    },
  );

  it('akun MCU biasa (mis. HC) cuma memegang role-nya sendiri, bukan semua', () => {
    const peran = akses.peranAktor(aktor(UserRole.HC));

    expect(peran).toEqual([UserRole.HC]);
  });

  it('hanya Group Leader Comben yang mendapat akses penuh MCU', () => {
    expect(akses.punyaPeran(aktor(UserRole.GRUP_LEADER_COMBEN), UserRole.HC)).toBe(true);
    expect(akses.punyaPeran(aktor(UserRole.GRUP_LEADER_COMBEN), UserRole.DOKTER)).toBe(true);
  });

  it.each([
    UserRole.GRUP_LEADER_IR,
    UserRole.GRUP_LEADER_GA,
    UserRole.GRUP_LEADER_RND,
  ])('Group Leader domain lain (%s) diperlakukan seperti Karyawan di MCU', (role) => {
    expect(akses.peranAktor(aktor(role))).toEqual([UserRole.KARYAWAN]);
    expect(akses.punyaPeran(aktor(role), UserRole.HC)).toBe(false);
  });

  it('punyaPeran true untuk role portal super walau diminta peran spesifik (mis. DOKTER)', () => {
    expect(akses.punyaPeran(aktor(UserRole.ADMIN), UserRole.DOKTER)).toBe(true);
  });

  it('punyaPeran false untuk akun MCU biasa yang diminta peran lain', () => {
    expect(akses.punyaPeran(aktor(UserRole.HC), UserRole.DOKTER)).toBe(false);
  });
});

describe('McuAksesService.wajibPeran', () => {
  const akses = new McuAksesService({} as any);

  it('tidak melempar error kalau role cocok', () => {
    expect(() => akses.wajibPeran(aktor(UserRole.DOKTER), UserRole.DOKTER)).not.toThrow();
  });

  it('melempar ForbiddenException kalau role tidak cocok', () => {
    expect(() => akses.wajibPeran(aktor(UserRole.KARYAWAN), UserRole.DOKTER)).toThrow(
      ForbiddenException,
    );
  });

  it('pesan error menyebutkan label peran yang diminta', () => {
    expect(() => akses.wajibPeran(aktor(UserRole.KARYAWAN), UserRole.HC)).toThrow(
      'Aksi ini hanya dapat dilakukan oleh akun Admin HC',
    );
  });
});

describe('McuAksesService.bolehUnggahBerkasInduksi', () => {
  function buatAkses(departemen: string, jabatan: string, role = UserRole.KARYAWAN) {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ isActive: true, departemen, jabatan, profilKaryawan: null }) },
    };
    return { akses: new McuAksesService(prisma as any), aktor: aktor(role) };
  }

  it.each([
    ['PRODUKSI', 'Admin OPD'],
    ['OPD', 'ADMIN OPD'],
    ['PLANT', 'Admin Plant'],
    ['PLT', 'PLANT ADMIN'],
  ])('mengizinkan penanggung jawab %s / %s', async (departemen, jabatan) => {
    const { akses, aktor } = buatAkses(departemen, jabatan);
    await expect(akses.bolehUnggahBerkasInduksi(aktor)).resolves.toBe(true);
  });

  it.each([
    ['PRODUKSI', 'OPERATOR'],
    ['PLANT', 'MEKANIK'],
    ['FUEL', 'ADMIN OPD'],
  ])('menolak jabatan/departemen yang bukan petugas (%s / %s)', async (departemen, jabatan) => {
    const { akses, aktor } = buatAkses(departemen, jabatan);
    await expect(akses.bolehUnggahBerkasInduksi(aktor)).resolves.toBe(false);
  });

  it('menolak akun tidak aktif walaupun jabatannya sesuai', async () => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ isActive: false, departemen: 'PRODUKSI', jabatan: 'ADMIN OPD' }) } };
    const akses = new McuAksesService(prisma as any);
    await expect(akses.bolehUnggahBerkasInduksi(aktor(UserRole.KARYAWAN))).resolves.toBe(false);
  });

  it('Admin OPD ber-role Admin Dept hanya punya hak unggah, bukan jadwal', async () => {
    const { akses, aktor } = buatAkses('PRODUKSI', 'Admin OPD', UserRole.ADMIN_DEPT);
    await expect(akses.bolehUnggahBerkasInduksi(aktor)).resolves.toBe(true);
    await expect(akses.bolehJadwalkanInduksi(aktor)).resolves.toBe(false);
  });

  it('Admin Produksi ber-role Admin Dept tetap dapat menjadwalkan', async () => {
    const { akses, aktor } = buatAkses('PRODUKSI', 'Admin Produksi', UserRole.ADMIN_DEPT);
    await expect(akses.bolehJadwalkanInduksi(aktor)).resolves.toBe(true);
  });
});

describe('McuAksesService.tipePengunggah', () => {
  const akses = new McuAksesService({} as any);

  it.each([
    [UserRole.HC, 'HC'],
    [UserRole.KLINIK, 'KLINIK_TERKONEKSI'],
    [UserRole.ADMIN_DEPT, 'ADMIN_DEPT'],
    [UserRole.KARYAWAN, 'KARYAWAN'],
  ])('role %s -> tipe pengunggah %s', (role, tipeDiharapkan) => {
    expect(akses.tipePengunggah(aktor(role))).toBe(tipeDiharapkan);
  });
});

describe('McuAksesService.wajibBolehLihatFileMedis', () => {
  const akses = new McuAksesService({} as any);

  it.each([UserRole.HC, UserRole.DOKTER])(
    'mengizinkan role %s membuka file medis mentah',
    (role) => {
      expect(() => akses.wajibBolehLihatFileMedis(aktor(role))).not.toThrow();
    },
  );

  it.each([UserRole.KARYAWAN, UserRole.ADMIN_DEPT, UserRole.KLINIK, UserRole.SHE])(
    'menolak role %s membuka file medis mentah (kerahasiaan medis)',
    (role) => {
      expect(() => akses.wajibBolehLihatFileMedis(aktor(role))).toThrow(ForbiddenException);
    },
  );
});

describe('McuAksesService.wajibDepartemenSendiri', () => {
  it('HC bebas lintas departemen (tidak perlu query database)', async () => {
    const akses = new McuAksesService({} as any);

    await expect(akses.wajibDepartemenSendiri(aktor(UserRole.HC), 99)).resolves.toBeUndefined();
  });

  it('Admin Dept ditolak kalau departemenId bukan yang dia pegang', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ departemen: "GA" }) },
      karyawan: { findUnique: jest.fn().mockResolvedValue(null) },
      departemen: { findMany: jest.fn().mockResolvedValue([{ id: 1, namaDepartemen: 'GA' }]) },
    };
    const akses = new McuAksesService(prisma as any);

    await expect(akses.wajibDepartemenSendiri(aktor(UserRole.ADMIN_DEPT), 99)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('Admin Dept diizinkan untuk departemen yang memang dia pegang', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ departemen: "GA" }) },
      karyawan: { findUnique: jest.fn().mockResolvedValue(null) },
      departemen: { findMany: jest.fn().mockResolvedValue([{ id: 5, namaDepartemen: 'GA' }]) },
    };
    const akses = new McuAksesService(prisma as any);

    await expect(akses.wajibDepartemenSendiri(aktor(UserRole.ADMIN_DEPT), 5)).resolves.toBeUndefined();
  });
});

describe('McuAksesService.departemenDariAkun — dari kolom Departemen di akun', () => {
  const aktorAdminDept = { id: 30, role: UserRole.ADMIN_DEPT, username: 'admin' };

  it('mencocokkan departemen akun ke master Departemen (tanpa beda huruf besar/kecil)', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 5, namaDepartemen: 'PLANT' }]);
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ departemen: ' plant ' }) },
      karyawan: { findUnique: jest.fn().mockResolvedValue(null) },
      departemen: { findMany },
    };
    const akses = new McuAksesService(prisma as any);

    await expect(akses.departemenDariAkun(aktorAdminDept as any)).resolves.toEqual([{ id: 5, namaDepartemen: 'PLANT' }]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ namaDepartemen: { equals: 'PLANT', mode: 'insensitive' } }) }),
    );
  });

  it.each(['OPD', 'PRO'])('memetakan kode departemen %s ke master PRODUKSI', async (kode) => {
    const findMany = jest.fn().mockResolvedValue([{ id: 7, namaDepartemen: 'PRODUKSI' }]);
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ departemen: kode }) },
      karyawan: { findUnique: jest.fn().mockResolvedValue(null) },
      departemen: { findMany },
    };
    const akses = new McuAksesService(prisma as any);

    await expect(akses.departemenDariAkun(aktorAdminDept as any)).resolves.toEqual([{ id: 7, namaDepartemen: 'PRODUKSI' }]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { namaDepartemen: { equals: 'PRODUKSI', mode: 'insensitive' }, aktif: true } }));
  });

  it('akun tanpa departemen tidak memegang departemen apa pun', async () => {
    const findMany = jest.fn();
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ departemen: null }) }, karyawan: { findUnique: jest.fn().mockResolvedValue(null) }, departemen: { findMany } };
    const akses = new McuAksesService(prisma as any);

    await expect(akses.departemenDariAkun(aktorAdminDept as any)).resolves.toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
  it('PIC MCU hanya mendapat departemen yang ditugaskan', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 12, namaDepartemen: 'PRODUKSI' }]);
    const akses = new McuAksesService({ departemen: { findMany } } as any);

    await expect(akses.departemenDariAkun({
      id: 55, role: UserRole.ADMIN_DEPT, username: 'gl', mcuPicOnly: true, mcuPicDepartemenIds: [12],
    } as any)).resolves.toEqual([{ id: 12, namaDepartemen: 'PRODUKSI' }]);
    expect(findMany).toHaveBeenCalledWith({ where: { id: { in: [12] }, aktif: true }, select: { id: true, namaDepartemen: true } });
  });
});

describe('McuAksesService.departemenLingkup / saringDepartemen', () => {
  function buat(departemenAkun: string | null, master: Array<{ id: number; namaDepartemen: string }>) {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ departemen: departemenAkun }) },
      karyawan: { findUnique: jest.fn().mockResolvedValue(null) },
      departemen: { findMany: jest.fn().mockResolvedValue(master) },
    };
    return new McuAksesService(prisma as any);
  }

  it('Admin Dept hanya departemen pada akunnya', async () => {
    const akses = buat('ENGINEERING', [{ id: 1, namaDepartemen: 'ENGINEERING' }]);
    const lingkup = await akses.departemenLingkup(aktor(UserRole.ADMIN_DEPT));
    expect(lingkup).toEqual([1]);
    expect(akses.saringDepartemen(lingkup)).toEqual({ in: [1] });
    // Memilih departemen lain di filter halaman tidak membuka data departemen itu.
    expect(akses.saringDepartemen(lingkup, 13)).toEqual({ in: [] });
    expect(akses.diLuarLingkup(lingkup, 13)).toBe(true);
    expect(akses.diLuarLingkup(lingkup, 1)).toBe(false);
  });

  it('Admin Dept tanpa departemen tidak melihat data siapa pun', async () => {
    const akses = buat(null, []);
    expect(await akses.departemenLingkup(aktor(UserRole.ADMIN_DEPT))).toEqual([-1]);
  });

  it.each([UserRole.HC, UserRole.DOKTER, UserRole.SHE, UserRole.KARYAWAN, UserRole.SUPER_ADMIN, UserRole.ADMIN])(
    '%s tidak dibatasi departemen',
    async (role) => {
      const akses = buat('ENGINEERING', [{ id: 1, namaDepartemen: 'ENGINEERING' }]);
      const lingkup = await akses.departemenLingkup(aktor(role));
      expect(lingkup).toBeNull();
      expect(akses.saringDepartemen(lingkup, 13)).toBe(13);
      expect(akses.saringDepartemen(lingkup)).toBeUndefined();
    },
  );
});
