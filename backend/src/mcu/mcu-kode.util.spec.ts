import { kodeDasarMcu, kodeMcuTersedia } from './mcu-kode.util';

const prismaDengan = (kode: string[]) =>
  ({
    jadwalMcu: {
      findMany: jest.fn().mockResolvedValue(kode.map((kodeMcu) => ({ kodeMcu }))),
    },
  }) as never;

describe('kode MCU (NRP-YY)', () => {
  it('memakai NRP lalu dua digit tahun MCU di ujung', () => {
    expect(kodeDasarMcu(' 30000020 ', new Date('2026-12-10T00:00:00Z'))).toBe('30000020-26');
    expect(kodeDasarMcu('30000020', new Date('2027-01-05T00:00:00Z'))).toBe('30000020-27');
  });

  it('kode dasar dipakai bila belum ada MCU lain di tahun yang sama', async () => {
    await expect(kodeMcuTersedia(prismaDengan([]), '123', new Date('2026-05-01T00:00:00Z'))).resolves.toBe('123-26');
  });

  it('MCU kedua dan ketiga di tahun yang sama diberi akhiran -2, -3', async () => {
    await expect(kodeMcuTersedia(prismaDengan(['123-26']), '123', new Date('2026-05-01T00:00:00Z'))).resolves.toBe('123-26-2');
    await expect(
      kodeMcuTersedia(prismaDengan(['123-26', '123-26-2']), '123', new Date('2026-05-01T00:00:00Z')),
    ).resolves.toBe('123-26-3');
  });
});
