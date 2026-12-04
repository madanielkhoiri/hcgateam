import { denganTanggalEfektif, tanggalSelesaiEfektif } from './kontrak-periode';

const SELESAI = new Date('2026-06-01T00:00:00Z');

describe('tanggalSelesaiEfektif', () => {
  it('tanpa perpanjangan = tanggal selesai kontrak', () => {
    expect(tanggalSelesaiEfektif({ tanggalSelesai: SELESAI, perpanjangan: [] })).toEqual(SELESAI);
    expect(tanggalSelesaiEfektif({ tanggalSelesai: SELESAI })).toEqual(SELESAI);
  });

  it('memakai tanggal perpanjangan terakhir (terjauh)', () => {
    expect(
      tanggalSelesaiEfektif({
        tanggalSelesai: SELESAI,
        perpanjangan: [
          { tanggalSelesaiBaru: new Date('2026-08-01T00:00:00Z') },
          { tanggalSelesaiBaru: new Date('2026-07-01T00:00:00Z') },
        ],
      }),
    ).toEqual(new Date('2026-08-01T00:00:00Z'));
  });

  it('respons API: tanggalSelesai efektif, tanggal asli di tanggalSelesaiAwal', () => {
    const hasil = denganTanggalEfektif({
      id: 1,
      tanggalSelesai: SELESAI,
      perpanjangan: [{ tanggalSelesaiBaru: new Date('2026-09-30T00:00:00Z') }],
    });
    expect(hasil).toEqual({
      id: 1,
      tanggalSelesai: new Date('2026-09-30T00:00:00Z'),
      tanggalSelesaiAwal: SELESAI,
      diperpanjang: true,
    });
  });
});
