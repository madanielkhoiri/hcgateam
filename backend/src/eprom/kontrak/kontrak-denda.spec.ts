import { hitungWaktuKontrak, tanggalHariIniWita } from './kontrak-denda';

const DASAR = {
  tanggalSelesaiKontrak: new Date('2026-06-01T00:00:00Z'),
  perpanjangan: [],
  nilaiProject: 1_000_000_000,
  progressPersen: 60,
  tanggalSelesai100: null,
};

describe('hitungWaktuKontrak', () => {
  it('denda per hari = nilai project / 1000 (1 M -> 1 juta/hari)', () => {
    expect(hitungWaktuKontrak({ ...DASAR, hariIni: '2026-05-20' }).dendaPerHari).toBe(1_000_000);
  });

  it('belum lewat batas: BERJALAN, sisa hari, tanpa denda', () => {
    const hasil = hitungWaktuKontrak({ ...DASAR, hariIni: '2026-05-29' });
    expect(hasil).toEqual(expect.objectContaining({ status: 'BERJALAN', sisaHari: 3, hariTerlambat: 0, totalDenda: 0 }));
  });

  it('tepat di hari batas belum terlambat', () => {
    expect(hitungWaktuKontrak({ ...DASAR, hariIni: '2026-06-01' }).status).toBe('BERJALAN');
  });

  it('lewat batas & belum 100%: TERLAMBAT, denda per hari kalender', () => {
    const hasil = hitungWaktuKontrak({ ...DASAR, hariIni: '2026-06-04' });
    expect(hasil).toEqual(expect.objectContaining({ status: 'TERLAMBAT', hariTerlambat: 3, totalDenda: 3_000_000 }));
  });

  it('perpanjangan terakhir menggeser batas selesai', () => {
    const hasil = hitungWaktuKontrak({
      ...DASAR,
      perpanjangan: [
        { tanggalSelesaiBaru: new Date('2026-07-01T00:00:00Z') },
        { tanggalSelesaiBaru: new Date('2026-07-20T00:00:00Z') },
      ],
      hariIni: '2026-07-25',
    });
    expect(hasil).toEqual(expect.objectContaining({ batasSelesai: '2026-07-20', jumlahPerpanjangan: 2, hariTerlambat: 5, totalDenda: 5_000_000 }));
  });

  it('100% sebelum batas: SELESAI tanpa denda', () => {
    const hasil = hitungWaktuKontrak({ ...DASAR, progressPersen: 100, tanggalSelesai100: '2026-05-30', hariIni: '2026-08-01' });
    expect(hasil).toEqual(expect.objectContaining({ status: 'SELESAI', hariTerlambat: 0, totalDenda: 0 }));
  });

  it('100% setelah batas: denda berhenti di tanggal tercapai 100%', () => {
    const hasil = hitungWaktuKontrak({ ...DASAR, progressPersen: 100, tanggalSelesai100: '2026-06-11', hariIni: '2026-09-01' });
    expect(hasil).toEqual(expect.objectContaining({ status: 'SELESAI_TERLAMBAT', hariTerlambat: 10, totalDenda: 10_000_000 }));
  });

  it('nilai project belum ada: hari terlambat tetap dihitung, denda null', () => {
    const hasil = hitungWaktuKontrak({ ...DASAR, nilaiProject: null, hariIni: '2026-06-03' });
    expect(hasil).toEqual(expect.objectContaining({ hariTerlambat: 2, dendaPerHari: null, totalDenda: null }));
  });

  it('tanggal hari ini memakai zona WITA', () => {
    // 2026-06-01 17:00 UTC = 2026-06-02 01:00 WITA
    expect(tanggalHariIniWita(new Date('2026-06-01T17:00:00Z'))).toBe('2026-06-02');
  });
});
