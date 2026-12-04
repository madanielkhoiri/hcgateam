import * as bcrypt from 'bcrypt';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { McuKlinikService, usernameDariNamaKlinik } from './mcu-klinik.service';

function klinikFixture(overrides: Partial<{ terkoneksi: boolean; akunId: number | null }> = {}) {
  return {
    id: 1,
    namaKlinik: 'Klinik A',
    terkoneksi: overrides.terkoneksi ?? false,
    akunId: 'akunId' in overrides ? overrides.akunId : null,
    statusAktif: true,
  };
}

function buatService(overrides: {
  klinik?: unknown;
  create?: jest.Mock;
  update?: jest.Mock;
  hapusFindUnique?: unknown;
  deleteFn?: jest.Mock;
  akun?: unknown;
  klinikPemakai?: unknown;
  usernameTerpakai?: string[];
} = {}) {
  const create = overrides.create ?? jest.fn(({ data }) => Promise.resolve({ id: 1, ...data }));
  const update = overrides.update ?? jest.fn(({ data }) => Promise.resolve({ ...(klinikFixture() as object), ...data }));
  const deleteFn = overrides.deleteFn ?? jest.fn().mockResolvedValue({});

  const prisma = {
    klinik: {
      findUnique: jest.fn().mockResolvedValue(
        'hapusFindUnique' in overrides ? overrides.hapusFindUnique : ('klinik' in overrides ? overrides.klinik : klinikFixture()),
      ),
      create,
      update,
      delete: deleteFn,
      findFirst: jest.fn().mockResolvedValue(overrides.klinikPemakai ?? null),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue('akun' in overrides ? overrides.akun : { role: 'KLINIK' }),
      findMany: jest.fn().mockResolvedValue((overrides.usernameTerpakai ?? []).map((username) => ({ username }))),
    },
  } as unknown as PrismaService;

  const service = new McuKlinikService(prisma);

  return { service, create, update, deleteFn };
}

describe('McuKlinikService.buat', () => {
  it('membuat akun klinik otomatis (username dari nama, password 123456) bila terkoneksi tanpa akunId', async () => {
    const { service, create } = buatService();

    const hasil = await service.buat({ namaKlinik: 'KLINIK PRIMERA', terkoneksi: true } as any);

    const data = create.mock.calls[0][0].data;
    expect(data.akun.create).toEqual(
      expect.objectContaining({ name: 'KLINIK PRIMERA', username: 'klinik.primera', role: 'KLINIK', accessKeys: ['HC_MCU'] }),
    );
    expect(await bcrypt.compare('123456', data.akun.create.passwordHash)).toBe(true);
    expect(hasil.akunBaru).toEqual({ username: 'klinik.primera', passwordAwal: '123456' });
  });

  it('menambah angka di username bila nama klinik sudah dipakai akun lain', async () => {
    const { service, create } = buatService({ usernameTerpakai: ['klinik.primera', 'klinik.primera2'] });

    await service.buat({ namaKlinik: 'Klinik Primera', terkoneksi: true } as any);

    expect(create.mock.calls[0][0].data.akun.create.username).toBe('klinik.primera3');
  });

  it('username dari nama klinik: huruf kecil, simbol jadi titik', () => {
    expect(usernameDariNamaKlinik('RS. Mitra  Husada (Tanjung)')).toBe('rs.mitra.husada.tanjung');
  });

  it('mengizinkan klinik tidak terkoneksi tanpa akunId', async () => {
    const { service, create } = buatService();

    await service.buat({ namaKlinik: 'Klinik B', terkoneksi: false } as any);

    expect(create).toHaveBeenCalled();
  });

  it('berhasil membuat klinik terkoneksi lengkap dengan akunId', async () => {
    const { service, create } = buatService();

    await service.buat({ namaKlinik: 'Klinik B', terkoneksi: true, akunId: 5 } as any);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ terkoneksi: true, akun: { connect: { id: 5 } } }) }),
    );
  });
});

describe('McuKlinikService.ubah', () => {
  it('membuat akun otomatis saat diubah jadi terkoneksi tanpa akun', async () => {
    const { service, update } = buatService({ klinik: klinikFixture({ terkoneksi: false, akunId: null }) });

    const hasil = await service.ubah(1, { terkoneksi: true } as any);

    expect(update.mock.calls[0][0].data.akun.create.username).toBe('klinik.a');
    expect(hasil.akunBaru).toEqual({ username: 'klinik.a', passwordAwal: '123456' });
  });

  it('mengizinkan jadi terkoneksi kalau sudah punya akunId dari sebelumnya', async () => {
    const { service, update } = buatService({ klinik: klinikFixture({ terkoneksi: false, akunId: 9 }) });

    await service.ubah(1, { terkoneksi: true } as any);

    expect(update).toHaveBeenCalled();
  });

  it('mengizinkan set akunId sekaligus jadi terkoneksi dalam satu request', async () => {
    const { service, update } = buatService({ klinik: klinikFixture({ terkoneksi: false, akunId: null }) });

    await service.ubah(1, { terkoneksi: true, akunId: 9 } as any);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ terkoneksi: true, akun: { connect: { id: 9 } } }) }),
    );
  });
});

describe('McuKlinikService.hapus', () => {
  it('melempar NotFoundException kalau klinik tidak ada', async () => {
    const { service } = buatService({ hapusFindUnique: null });

    await expect(service.hapus(1)).rejects.toThrow(NotFoundException);
  });

  it('menolak hapus klinik yang sudah dipakai pada jadwal MCU', async () => {
    const { service } = buatService({ hapusFindUnique: { id: 1, _count: { jadwalMcu: 2 } } });

    await expect(service.hapus(1)).rejects.toThrow(/Nonaktifkan saja klinik ini/);
  });

  it('berhasil menghapus klinik yang belum pernah dipakai', async () => {
    const { service, deleteFn } = buatService({ hapusFindUnique: { id: 1, _count: { jadwalMcu: 0 } } });

    const hasil = await service.hapus(1);

    expect(deleteFn).toHaveBeenCalled();
    expect(hasil.message).toMatch(/berhasil dihapus/);
  });
});

describe('McuKlinikService — validasi akun klinik yang ditautkan', () => {
  it('menolak akun yang bukan role Klinik', async () => {
    const { service } = buatService({ akun: { role: 'HC' } });

    await expect(service.buat({ namaKlinik: 'Klinik B', terkoneksi: true, akunId: 5 } as any)).rejects.toThrow(
      /bukan akun ber-role Klinik/,
    );
  });

  it('menolak akun yang sudah dipakai klinik lain', async () => {
    const { service } = buatService({ klinikPemakai: { namaKlinik: 'Klinik A' } });

    await expect(service.ubah(1, { terkoneksi: true, akunId: 5 } as any)).rejects.toThrow(
      'Akun ini sudah ditautkan ke Klinik A',
    );
  });
});
