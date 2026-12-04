// ==================================================
// FILE: backend/src/eprom/kontrak/kontrak-denda.ts
// FUNGSI: Rumus status waktu & denda keterlambatan Kontrak e-ProM.
//
// - Batas selesai efektif = tanggal selesai perpanjangan terakhir (atau
//   tanggal selesai kontrak bila belum pernah diperpanjang).
// - Denda per hari = nilai project (harga SPH pemenang) / 1000.
// - Hari terlambat dihitung per hari kalender mulai sehari setelah batas,
//   sampai tanggal progres pertama kali tercatat 100% (atau hari ini bila
//   belum 100%).
// Semua tanggal diperlakukan sebagai tanggal kalender "YYYY-MM-DD" WITA.
// ==================================================

export const PEMBAGI_DENDA_HARIAN = 1000;

export type StatusWaktuKontrak = 'BERJALAN' | 'TERLAMBAT' | 'SELESAI' | 'SELESAI_TERLAMBAT';

export type RingkasanWaktuKontrak = {
  batasSelesai: string;
  jumlahPerpanjangan: number;
  nilaiProject: number | null;
  dendaPerHari: number | null;
  progressPersen: number | null;
  tanggalSelesai100: string | null;
  sisaHari: number | null;
  hariTerlambat: number;
  totalDenda: number | null;
  status: StatusWaktuKontrak;
};

const HARI_MS = 86_400_000;

/** Tanggal kalender WITA hari ini, "YYYY-MM-DD". */
export function tanggalHariIniWita(sekarang = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(sekarang);
}

/** Kolom @db.Date dari Prisma datang sebagai tengah malam UTC. */
export function keTanggal(nilai: Date | string) {
  return typeof nilai === 'string' ? nilai.slice(0, 10) : nilai.toISOString().slice(0, 10);
}

function selisihHari(dari: string, ke: string) {
  return Math.round((Date.parse(`${ke}T00:00:00Z`) - Date.parse(`${dari}T00:00:00Z`)) / HARI_MS);
}

export function hitungWaktuKontrak(input: {
  tanggalSelesaiKontrak: Date | string;
  perpanjangan: { tanggalSelesaiBaru: Date | string }[];
  nilaiProject: number | null;
  progressPersen: number | null;
  tanggalSelesai100: string | null;
  hariIni: string;
}): RingkasanWaktuKontrak {
  const batasSelesai = input.perpanjangan.length
    ? input.perpanjangan
        .map((p) => keTanggal(p.tanggalSelesaiBaru))
        .sort()
        .at(-1)!
    : keTanggal(input.tanggalSelesaiKontrak);

  const nilaiProject = input.nilaiProject && input.nilaiProject > 0 ? input.nilaiProject : null;
  const dendaPerHari = nilaiProject === null ? null : Math.round(nilaiProject / PEMBAGI_DENDA_HARIAN);

  const sudah100 = input.progressPersen !== null && input.progressPersen >= 100;
  const akhirHitung = sudah100 && input.tanggalSelesai100 ? input.tanggalSelesai100 : input.hariIni;
  const hariTerlambat = Math.max(0, selisihHari(batasSelesai, akhirHitung));

  let status: StatusWaktuKontrak;
  if (sudah100) status = hariTerlambat > 0 ? 'SELESAI_TERLAMBAT' : 'SELESAI';
  else status = hariTerlambat > 0 ? 'TERLAMBAT' : 'BERJALAN';

  return {
    batasSelesai,
    jumlahPerpanjangan: input.perpanjangan.length,
    nilaiProject,
    dendaPerHari,
    progressPersen: input.progressPersen,
    tanggalSelesai100: sudah100 ? input.tanggalSelesai100 : null,
    sisaHari: status === 'BERJALAN' ? selisihHari(input.hariIni, batasSelesai) : null,
    hariTerlambat,
    totalDenda: dendaPerHari === null ? null : dendaPerHari * hariTerlambat,
    status,
  };
}
