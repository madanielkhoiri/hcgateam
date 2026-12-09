import { inisialNama, kodeDasarMcu, kodeMcuTersedia } from './mcu-kode.util';

const prismaDengan = (kode: string[]) =>
  ({
    jadwalMcu: {
      findMany: jest.fn().mockResolvedValue(kode.map((kodeMcu) => ({ kodeMcu }))),
    },
  }) as never;

const KARYAWAN = { nama: 'M. Madaniel Khoiri', nik: '260207' };

describe('kode MCU (INISIAL-NRP-YY)', () => {
  it('inisial = huruf depan tiap kata nama, maksimal 3', () => {
    expect(inisialNama('M. MADANIEL KHOIRI')).toBe('MMK');
    expect(inisialNama('Joko Utomo')).toBe('JU');
    expect(inisialNama("Siti Nur'aini Putri Lestari")).toBe('SNA');
    expect(inisialNama('Budi')).toBe('B');
    expect(inisialNama('  ')).toBe('X');
  });

  it('inisial nama, NRP, lalu dua digit tahun MCU di ujung', () => {
    expect(kodeDasarMcu('M. MADANIEL KHOIRI', ' 260207 ', new Date('2027-03-19T00:00:00Z'))).toBe('MMK-260207-27');
    expect(kodeDasarMcu('Joko Utomo', '30000018', new Date('2026-10-21T00:00:00Z'))).toBe('JU-30000018-26');
  });

  it('kode dasar dipakai bila belum ada MCU lain di tahun yang sama', async () => {
    await expect(kodeMcuTersedia(prismaDengan([]), KARYAWAN, new Date('2026-05-01T00:00:00Z'))).resolves.toBe('MMK-260207-26');
  });

  it('MCU kedua dan ketiga di tahun yang sama diberi akhiran -2, -3', async () => {
    await expect(kodeMcuTersedia(prismaDengan(['MMK-260207-26']), KARYAWAN, new Date('2026-05-01T00:00:00Z'))).resolves.toBe('MMK-260207-26-2');
    await expect(
      kodeMcuTersedia(prismaDengan(['MMK-260207-26', 'MMK-260207-26-2']), KARYAWAN, new Date('2026-05-01T00:00:00Z')),
    ).resolves.toBe('MMK-260207-26-3');
  });
});
