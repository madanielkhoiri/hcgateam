// ==================================================
// FILE: frontend/src/lib/mcu-api.ts
// FUNGSI: Klien API modul MCU Periodik + tipe data bersama
// Referensi alur: alur-workflow-mcu-periodik-v3.md
// ==================================================

import { getAccessToken } from './access-control';

import { formatTanggal as formatTanggalStandar } from './format-tanggal';
const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

// ==================================================
// TIPE DATA
// ==================================================

export type PeranMcu =
  | 'KARYAWAN'
  | 'ADMIN_DEPT'
  | 'HC'
  | 'DOKTER'
  | 'SHE'
  | 'KLINIK';

export type StatusKerja = 'AKTIF' | 'DIRUMAHKAN' | 'RESIGN';
export type StatusKesehatanDirumahkan = 'SAKIT' | 'FIT_SAKIT';
/** Dipakai otomatis memilih sapaan "Bapak"/"Ibu" di notifikasi WA tiket & travel. */
export type GenderKaryawan = 'LAKI_LAKI' | 'PEREMPUAN';
export type JenisMcu = 'AWAL' | 'BERKALA' | 'KHUSUS';
export type StatusPendaftaran =
  | 'DRAFT'
  | 'TERKUNCI'
  | 'SELESAI'
  | 'DIBATALKAN';
export type StatusSuratPengantar = 'DRAFT' | 'TERKIRIM';
export type StatusReview = 'MENUNGGU' | 'DIREVIEW' | 'SELESAI';
export type StatusRekomendasi = 'FIT' | 'FOLLOW_UP' | 'UNFIT';
export type StatusFollowUp =
  | 'MENUNGGU_TANGGAL'
  | 'TERJADWAL'
  | 'TERLAKSANA'
  | 'TERLAMBAT_RESCHEDULE'
  | 'SELESAI';
export type StatusInduksiUlang =
  | 'MENUNGGU'
  | 'DIAJUKAN'
  | 'DITOLAK'
  | 'TERJADWAL'
  | 'MENUNGGU_VERIFIKASI'
  | 'SELESAI';
export type TipePengunggah =
  | 'KARYAWAN'
  | 'KLINIK_TERKONEKSI'
  | 'HC'
  | 'ADMIN_DEPT';

/** Enam kategori akun MCU sesuai Bagian 2 alur-workflow-mcu-periodik-v3.md. */
export const SEMUA_PERAN_MCU: PeranMcu[] = [
  'KARYAWAN',
  'ADMIN_DEPT',
  'HC',
  'DOKTER',
  'SHE',
  'KLINIK',
];

export type { HasilHalaman } from './pagination';

export type Departemen = {
  id: number;
  namaDepartemen: string;
  adminAkunId: number | null;
  aktif: boolean;
  adminAkun?: { id: number; name: string; email: string | null } | null;
  /** Akun Admin Dept yang kolom Departemen-nya sama dengan departemen ini. */
  adminDept?: Array<{ id: number; name: string; email: string | null }>;
  picMcu?: Array<{ id: number; name: string; email: string | null; role: string; jabatan: string | null }>;
  _count?: { karyawan: number };
};

export type Karyawan = {
  id: number;
  nik: string;
  nama: string;
  gender: GenderKaryawan | null;
  departemenId: number;
  jabatan: string | null;
  email: string | null;
  noTelepon: string | null;
  tanggalLahir: string | null;
  tanggalMcuTerakhir: string | null;
  tanggalMcuExpired: string | null;
  tanggalMcuBerikutnya: string | null;
  statusKerja: StatusKerja;
  statusKesehatanDirumahkan: StatusKesehatanDirumahkan | null;
  akunId: number | null;
  /** Hasil cek terakhir nomor telepon terdaftar WhatsApp atau tidak — null = belum pernah dicek. */
  waTerdaftar: boolean | null;
  waDicekPada: string | null;
  departemen: Departemen;
  sisaHariExpired: number | null;
  sisaHariReminder: number | null;
  sudahJatuhTempo: boolean;
  mcuKedaluwarsa: boolean;
};

export type Klinik = {
  id: number;
  namaKlinik: string;
  alamat: string | null;
  picKlinik: string | null;
  terkoneksi: boolean;
  akunId: number | null;
  akun?: { id: number; name: string; username: string | null } | null;
  statusAktif: boolean;
  _count?: { jadwalMcu: number };
};

/** Akun ber-role Klinik Provider yang bisa ditautkan ke master klinik. */
export type AkunKlinik = {
  id: number;
  name: string;
  username: string | null;
  klinikTertaut: { id: number; namaKlinik: string } | null;
};

export type JadwalMcu = {
  id: number;
  karyawanId: number;
  departemenId: number;
  tanggalMcu: string;
  /** Kode unik MCU per tahun: INISIAL-NRP-YY (mis. MMK-260207-27). */
  kodeMcu?: string | null;
  jenisMcu: JenisMcu;
  jenisPemeriksaan: string | null;
  klinikId: number | null;
  nomorAntrian: string | null;
  ikutAntreanUmum: boolean;
  statusPendaftaran: StatusPendaftaran;
  tanggalLock: string;
  catatan: string | null;
  diubahOlehHcAt: string | null;
  alasanPerubahanHc: string | null;
  karyawan: Pick<Karyawan, 'id' | 'nik' | 'nama'> & { email?: string | null };
  departemen: { id: number; namaDepartemen: string };
  klinik: { id: number; namaKlinik: string; terkoneksi: boolean } | null;
  suratPengantar: {
    id: number;
    nomorSurat: string;
    status: StatusSuratPengantar;
  } | null;
  hasilMcu: { id: number; statusReview: StatusReview } | null;
  terkunci: boolean;
  sisaHariLock: number;
  sisaHariPelaksanaan: number;
};

export type SuratPengantar = {
  id: number;
  nomorSurat: string;
  tanggalTerbit: string;
  catatan: string | null;
  status: StatusSuratPengantar;
  tanggalKirim: string | null;
  filePdf: string | null;
  jadwalMcu: Array<{
    id: number;
    tanggalMcu: string;
    /** Kode unik MCU per tahun: INISIAL-NRP-YY (mis. MMK-260207-27). */
    kodeMcu?: string | null;
    jenisMcu: JenisMcu;
    jenisPemeriksaan: string | null;
    karyawan: { id: number; nik: string; nama: string };
    departemen: { id: number; namaDepartemen: string };
  }>;
  klinik: { id: number; namaKlinik: string; terkoneksi: boolean } | null;
};

export type HasilMcu = {
  id: number;
  tanggalUpload: string;
  tipePengunggah: TipePengunggah;
  namaFileAsli: string | null;
  diunggahOleh?: PengunggahBerkas | null;
  statusReview: StatusReview;
  retensiHapusAt: string;
  fileDihapusAt: string | null;
  jadwalMcu: {
    id: number;
    tanggalMcu: string;
    /** Kode unik MCU per tahun: INISIAL-NRP-YY (mis. MMK-260207-27). */
    kodeMcu?: string | null;
    jenisMcu: JenisMcu;
    karyawan: { id: number; nik: string; nama: string };
    departemen: { id: number; namaDepartemen: string };
    klinik?: { id: number; namaKlinik: string; terkoneksi: boolean } | null;
  };
  rekomendasi: Array<{
    id: number;
    status: StatusRekomendasi;
    tanggalSubmit: string;
    siklusKe: number;
  }>;
};

export type Rekomendasi = {
  id: number;
  status: StatusRekomendasi;
  catatanMedisTerbatas: string | null;
  /** Nama penyakit penyebab Follow Up; hanya diisi untuk HC & Dokter (peran lain null). */
  penyakit: string | null;
  filePdfRekomendasi: string | null;
  /** PDF rekomendasi Dokter tambahan (tanpa batas); diunduh via berkas/rekomendasi-2, -3, ... */
  filePdfTambahan?: string[];
  suratRujukanFu: string | null;
  /** Opsional untuk FIT: Certificate of Fitness & Surat Keterangan. */
  fileCof?: string | null;
  fileSuk?: string | null;
  fileCofTambahan?: string[];
  fileSukTambahan?: string[];
  nomorSuratRujukan: string | null;
  siklusKe: number;
  tanggalSubmit: string;
  diteruskanKeDeptAt: string | null;
  diteruskanKeKaryawanAt: string | null;
  dokter: { id: number; name: string };
  hasilMcu: {
    id: number;
    jadwalMcu: {
      id: number;
      tanggalMcu: string;
      /** Kode unik MCU per tahun: INISIAL-NRP-YY (mis. MMK-260207-27). */
      kodeMcu?: string | null;
      karyawan: { id: number; nik: string; nama: string };
      departemen: { id: number; namaDepartemen: string };
    };
  };
  followUp: {
    id: number;
    status: StatusFollowUp;
    batasWaktuFu: string | null;
  } | null;
  induksiUlang: { id: number; status: StatusInduksiUlang } | null;
};

/** Bentuk ringkas dari GET /mcu/rekomendasi/saya — tanpa catatan medis, cuma yang sudah diteruskan. */
export type RekomendasiSaya = {
  karyawan: Karyawan;
  rekomendasi: Array<{
    id: number;
    status: StatusRekomendasi;
    siklusKe: number;
    tanggalSubmit: string;
    diteruskanKeKaryawanAt: string | null;
    /** Catatan rekomendasi yang ditulis Dokter (tanpa nama penyakit). */
    catatanMedisTerbatas?: string | null;
    filePdfRekomendasi?: string | null;
    filePdfTambahan?: string[];
    dokter?: { id: number; name: string } | null;
    suratRujukanFu: string | null;
    fileCof?: string | null;
    fileSuk?: string | null;
    fileCofTambahan?: string[];
    fileSukTambahan?: string[];
    nomorSuratRujukan: string | null;
    followUp: {
      id: number;
      status: StatusFollowUp;
      batasWaktuFu: string | null;
      tanggalPilihanKaryawan: string | null;
    } | null;
    hasilMcu: {
      jadwalMcu: { tanggalMcu: string; kodeMcu?: string | null; jenisMcu: JenisMcu };
    };
  }>;
};

/** Bentuk ringkas dari GET /mcu/hasil/saya — metadata saja, tanpa path file mentah langsung. */
export type HasilMcuSaya = {
  id: number;
  tanggalUpload: string;
  statusReview: StatusReview;
  namaFileAsli: string | null;
  fileDihapusAt: string | null;
  jadwalMcu: { tanggalMcu: string; kodeMcu?: string | null; jenisMcu: JenisMcu };
};

export type FollowUp = {
  id: number;
  karyawanId: number;
  posBiaya: 'MANDIRI' | 'DITANGGUNG_HCGA';
  /** Rentang FU dari Dokter: tanggalMulaiFu s/d batasWaktuFu. */
  tanggalMulaiFu?: string | null;
  batasWaktuFu: string | null;
  tanggalPilihanKaryawan: string | null;
  status: StatusFollowUp;
  jumlahReminderHc: number;
  siklusKe: number;
  ditutupAt: string | null;
  sisaHariBatas: number | null;
  melewatiBatas: boolean;
  karyawan: {
    id: number;
    nik: string;
    nama: string;
    departemen: { id: number; namaDepartemen: string };
  };
  rekomendasi: {
    id: number;
    siklusKe: number;
    suratRujukanFu: string | null;
    nomorSuratRujukan: string | null;
    catatanMedisTerbatas: string | null;
    hasilMcu: { id: number; jadwalMcu: { id: number; tanggalMcu: string; kodeMcu?: string | null } };
  };
  klinik: { id: number; namaKlinik: string } | null;
  /** Klinik FU di luar daftar master (diketik manual). */
  namaKlinikManual?: string | null;
  ditetapkanOleh: { id: number; name: string; role?: string } | null;
  hasilFollowUp: Array<{
    id: number;
    tanggalSubmit: string;
    statusReview: StatusReview;
    tipePengunggah: TipePengunggah;
    namaFileAsli: string | null;
    diunggahOleh?: PengunggahBerkas | null;
    rekomendasiBaru: { id: number; status: StatusRekomendasi } | null;
  }>;
};

export type InduksiUlang = {
  id: number;
  tanggalDaftar: string;
  tanggalPelaksanaan: string | null;
  status: StatusInduksiUlang;
  catatan: string | null;
  fileLampiran?: string | null;
  fileLampiranTambahan?: string[];
  fileLampiranKeterangan?: string[];
  fileBukti?: string | null;
  fileBuktiTambahan?: string[];
  rekomendasiPemic?: { id: number; tanggalSubmit: string; siklusKe: number; fileCof?: string | null; fileSuk?: string | null; fileCofTambahan?: string[]; fileSukTambahan?: string[] } | null;
  buktiDiunggahAt?: string | null;
  alasanTolak?: string | null;
  jadwalDisetujuiAt?: string | null;
  karyawan: {
    id: number;
    nik: string;
    nama: string;
    jabatan?: string | null;
    statusKerja: StatusKerja;
    tanggalMcuExpired?: string | null;
    tanggalMcuBerikutnya?: string | null;
  };
  departemen: { id: number; namaDepartemen: string };
  /** Null untuk induksi ulang tambahan (tanpa MCU baru). */
  tambahan?: boolean;
  alasanTambahan?: string | null;
  she: { id: number; name: string } | null;
};

export type RingkasanMcu = {
  karyawanAktif: number;
  karyawanDirumahkan: number;
  reminderJatuhTempo: number;
  jadwalDraft: number;
  jadwalTerkunci: number;
  suratMenungguKirim: number;
  hasilMenungguReview: number;
  rekomendasiFit: number;
  rekomendasiFollowUp: number;
  rekomendasiBelumDiteruskan: number;
  followUpBerjalan: number;
  followUpTerlambat: number;
  induksiMenunggu: number;
  induksiTerjadwal: number;
};

export type PeriodePenyakitMcu = 'TAHUN' | 'BULAN';

/** Bentuk GET /mcu/dashboard/penyakit (hanya HC & Dokter). */
export type RekapPenyakitMcu = {
  periode: PeriodePenyakitMcu;
  tahun: number;
  bulan: number | null;
  totalKasus: number;
  penyakit: Array<{ nama: string; jumlah: number; persen: number }>;
  /** Mode TAHUN: 12 bulan; mode BULAN: tiap hari dalam bulan itu. */
  rincian: Array<{
    kunci: number;
    totalKasus: number;
    teratas: { nama: string; jumlah: number } | null;
  }>;
  tahunTersedia: number[];
};

export type TrenDashboardMcu = {
  tahun: number;
  trenBulanan: Array<{ bulan: number; total: number }>;
  statusRekomendasi: { fit: number; followUp: number; unfit?: number };
};

export type PeranSaya = {
  akunId: number;
  peran: PeranMcu[];
  labelPeran: string[];
  karyawan: Karyawan | null;
  klinik: Klinik | null;
  departemen: Array<{ id: number; namaDepartemen: string }>;
  hakInduksi?: { bisaJadwalkan: boolean; bisaUnggahBerkas: boolean; bisaMemutus?: boolean };
};

export type AkunPetugasInduksi = {
  id: number; name: string; nrp: string | null; departemen: string | null; jabatan: string | null;
  role: string; hakInduksi: { bisaJadwalkan: boolean; bisaUnggahBerkas: boolean; bisaMemutus?: boolean };
};

export type LogNotifikasi = {
  id: number;
  tipe: string;
  refTabel: string;
  refId: number;
  judul: string;
  pesan: string;
  kanal: 'EMAIL_OUTLOOK' | 'IN_APP';
  statusKirim: 'MENUNGGU' | 'TERKIRIM' | 'GAGAL';
  waktuKirim: string | null;
  dibacaAt: string | null;
  createdAt: string;
  penerima: { id: number; name: string; email: string | null } | null;
};

// ==================================================
// KLIEN HTTP
// ==================================================

export class McuApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'McuApiError';
  }
}

function headerAuth(): HeadersInit {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function bacaError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string | string[] };

    if (Array.isArray(data.message)) {
      return data.message.join(', ');
    }

    return data.message || `Permintaan gagal (${response.status})`;
  } catch {
    return `Permintaan gagal (${response.status})`;
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API_URL}/mcu${path}`, {
    ...init,
    headers: {
      ...headerAuth(),
      ...(init.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(init.headers ?? {}),
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new McuApiError(await bacaError(response), response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const mcuApi = {
  ambil: <T>(path: string) => request<T>(path),

  kirim: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'POST',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),

  ubah: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),

  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),

  hapus: <T>(path: string) => request<T>(path, { method: 'DELETE' }),

  unggah: <T>(path: string, file: File) => {
    const form = new FormData();
    form.append('file', file);

    return request<T>(path, { method: 'POST', body: form });
  },

  /** Ganti file (PATCH multipart) mis. hasil MCU/FU yang salah upload. */
  gantiFile: <T>(path: string, file: File) => {
    const form = new FormData();
    form.append('file', file);

    return request<T>(path, { method: 'PATCH', body: form });
  },

  /** URL berkas yang perlu header Authorization - dibuka via unduhBerkas. */
  urlBerkas: (path: string) => `${API_URL}/mcu${path}`,
};

/**
 * Buka file terproteksi (hasil MCU/FU, surat rujukan) di tab baru untuk
 * PREVIEW lewat PDF viewer bawaan browser. Tab dibuka SEBELUM fetch supaya
 * tidak diblokir popup blocker; selama file diunduh tab menampilkan
 * "Memuat dokumen..." (file scan bisa puluhan MB), lalu PDF ditampilkan
 * dalam viewer + tombol Unduh cadangan. Bila gagal, pesannya tampil di tab
 * itu juga, bukan tab kosong.
 */
export async function unduhBerkas(path: string, judul = 'Dokumen MCU') {
  const popup = window.open('', '_blank');
  const aman = (teks: string) =>
    teks.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  const tulis = (isi: string) => {
    if (!popup) return;
    popup.document.open();
    popup.document.write(
      `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${aman(judul)}</title>` +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<style>html,body{margin:0;height:100%;font-family:system-ui,sans-serif;background:#525659;color:#eef2f7}' +
        '.info{display:grid;place-items:center;height:100%;text-align:center;padding:24px;box-sizing:border-box}' +
        '.bar{position:fixed;right:16px;bottom:16px;display:flex;gap:8px}' +
        '.bar a{padding:9px 14px;border-radius:10px;background:#1d3456;color:#fff;font-weight:700;font-size:13px;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.3)}' +
        'iframe{border:0;width:100%;height:100%;display:block}</style></head><body>' +
        isi +
        '</body></html>',
    );
    popup.document.close();
  };

  tulis('<div class="info"><div><b>Memuat dokumen…</b><br><small>File berukuran besar bisa butuh beberapa detik.</small></div></div>');

  try {
    const response = await fetch(mcuApi.urlBerkas(path), {
      headers: headerAuth(),
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new McuApiError(await bacaError(response), response.status);
    }

    const mentah = await response.blob();
    // Pastikan tipe PDF dikenali walau server mengirim tipe umum.
    const awal = new Uint8Array(await mentah.slice(0, 5).arrayBuffer());
    const pdf = String.fromCharCode(...awal) === '%PDF-';
    const blob = pdf && mentah.type !== 'application/pdf' ? new Blob([mentah], { type: 'application/pdf' }) : mentah;
    const url = URL.createObjectURL(blob);
    const namaUnduh = `${judul.replace(/[^\w\- ]+/g, '').trim() || 'dokumen'}${pdf ? '.pdf' : ''}`;

    if (popup) {
      tulis(
        (pdf || blob.type.startsWith('image/') || blob.type === 'text/plain'
          ? `<iframe src="${url}" title="${aman(judul)}"></iframe>`
          : '<div class="info"><div><b>Pratinjau tidak tersedia untuk jenis file ini.</b><br><small>Gunakan tombol Unduh.</small></div></div>') +
          `<div class="bar"><a href="${url}" download="${aman(namaUnduh)}">Unduh</a></div>`,
      );
    } else {
      window.location.href = url;
    }

    // Tab preview memakai URL ini selama terbuka; dilepas setelah 10 menit.
    window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
  } catch (error) {
    const pesan = error instanceof Error ? error.message : 'Dokumen gagal dibuka';
    tulis(`<div class="info"><div><b>Dokumen gagal dibuka</b><br><small>${aman(pesan)}</small></div></div>`);
    throw error;
  }
}

// ==================================================
// FORMAT TAMPILAN
// ==================================================

export function formatTanggal(nilai: string | null | undefined): string {
  if (!nilai) {
    return '-';
  }

  return formatTanggalStandar(new Date(nilai), { timeZone: 'UTC' });
}

export function formatWaktu(nilai: string | null | undefined): string {
  if (!nilai) {
    return '-';
  }

  return formatTanggalStandar(new Date(nilai), { waktu: true });
}

/** Ubah tanggal ISO menjadi nilai untuk <input type="date">. */
export function nilaiInputTanggal(nilai: string | null | undefined): string {
  if (!nilai) {
    return '';
  }

  return new Date(nilai).toISOString().slice(0, 10);
}

export const LABEL_STATUS: Record<string, string> = {
  DRAFT: 'Draft',
  TERKUNCI: 'Terkunci',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
  TERKIRIM: 'Terkirim',
  MENUNGGU: 'Menunggu',
  DIREVIEW: 'Direview',
  FIT: 'FIT',
  FOLLOW_UP: 'Follow Up',
  UNFIT: 'UNFIT',
  MENUNGGU_TANGGAL: 'Menunggu Tanggal',
  TERJADWAL: 'Terjadwal',
  DIAJUKAN: 'Menunggu Persetujuan SHE',
  DITOLAK: 'Ditolak SHE',
  MENUNGGU_VERIFIKASI: 'Menunggu Verifikasi Bukti',
  // FU sudah dilaksanakan & hasilnya diupload; menunggu Dokter memutuskan FIT / FU lagi.
  TERLAKSANA: 'Menunggu Review Dokter',
  TERLAMBAT_RESCHEDULE: 'Terlambat - Jadwal Ulang',
  AKTIF: 'Aktif',
  DIRUMAHKAN: 'Dirumahkan',
  RESIGN: 'Resign',
  SAKIT: 'Sakit',
  FIT_SAKIT: 'FIT dari Sakit',
  AWAL: 'MCU Awal',
  BERKALA: 'MCU Berkala',
  KHUSUS: 'MCU Khusus',
  KARYAWAN: 'Karyawan',
  KLINIK_TERKONEKSI: 'Klinik Terkoneksi',
  HC: 'HC',
  ADMIN_DEPT: 'Admin Dept',
  DOKTER: 'Dokter',
  SHE: 'SHE (K3)',
  KLINIK: 'Klinik Provider',
  EMAIL_OUTLOOK: 'Email Outlook',
  'IN_APP': 'In-App',
  GAGAL: 'Gagal',
};

export type PengunggahBerkas = {
  id: number;
  name: string;
  klinikDikelola?: Array<{ namaKlinik: string }>;
};

/**
 * Label kolom "Diunggah Oleh": nama klinik untuk upload klinik terkoneksi,
 * selain itu peran + nama akun pengunggah.
 */
export function namaPengunggah(
  tipe: TipePengunggah,
  pengunggah?: PengunggahBerkas | null,
  namaKlinikCadangan?: string | null,
): string {
  if (tipe === 'KLINIK_TERKONEKSI') {
    return pengunggah?.klinikDikelola?.[0]?.namaKlinik ?? namaKlinikCadangan ?? pengunggah?.name ?? 'Klinik';
  }
  const peran = LABEL_STATUS[tipe] ?? tipe;
  return pengunggah?.name ? `${peran} - ${pengunggah.name}` : peran;
}

export function labelStatus(nilai: string | null | undefined): string {
  if (!nilai) {
    return '-';
  }

  return LABEL_STATUS[nilai] ?? nilai;
}

/** Kelas warna badge per status; dipakai seluruh halaman MCU. */
export function nadaStatus(nilai: string | null | undefined): string {
  switch (nilai) {
    case 'FIT':
    case 'SELESAI':
    case 'TERKIRIM':
    case 'AKTIF':
    case 'FIT_SAKIT':
      return 'sukses';
    case 'FOLLOW_UP':
    case 'UNFIT':
    case 'TERLAMBAT_RESCHEDULE':
    case 'DIBATALKAN':
    case 'RESIGN':
    case 'DITOLAK':
      return 'bahaya';
    case 'TERKUNCI':
    case 'MENUNGGU':
    case 'MENUNGGU_TANGGAL':
    case 'DIAJUKAN':
    case 'MENUNGGU_VERIFIKASI':
    case 'DIRUMAHKAN':
    case 'SAKIT':
      return 'peringatan';
    case 'DIREVIEW':
    case 'TERJADWAL':
    case 'TERLAKSANA':
      return 'info';
    default:
      return 'netral';
  }
}

// ==================================================
// PANTAUAN: proses macet, kepatuhan per departemen,
// karyawan tidak boleh bekerja, log akses file medis
// ==================================================

export type ProsesMacetMcu = {
  jenis: 'REVIEW_HASIL_MCU' | 'REVIEW_HASIL_FU' | 'TERUSKAN_REKOMENDASI' | 'JADWAL_INDUKSI' | 'UPLOAD_HASIL';
  tahap: string;
  pihak: string;
  karyawan: { id: number; nik: string; nama: string };
  departemen: string;
  sejak: string;
  lamaHari: number;
  batasHari: number;
  href: string;
};

export type KepatuhanBaris = {
  total: number;
  berlaku: number;
  akanExpired: number;
  expired: number;
  belumAdaData: number;
  sedangFu: number;
  persenPatuh: number;
};

export type KepatuhanMcu = {
  daftar: Array<KepatuhanBaris & { departemenId: number; departemen: string }>;
  total: KepatuhanBaris;
};

export type TidakBolehBekerjaMcu = {
  karyawan: { id: number; nik: string; nama: string; jabatan: string | null };
  departemen: { id: number; namaDepartemen: string };
  alasan: Array<'MCU_EXPIRED' | 'FOLLOW_UP' | 'UNFIT'>;
  tanggalMcuExpired: string | null;
  hariExpired: number | null;
  followUp: { status: StatusFollowUp; batasWaktuFu: string | null; tanggalPilihanKaryawan: string | null; sejak: string } | null;
  /** Tanggal Dokter menyatakan UNFIT (rekomendasi terakhir). */
  unfitSejak: string | null;
  jadwalMcuBerikutnya: string | null;
};

export type LogAksesFileMcu = {
  id: number;
  userId: number;
  namaUser: string;
  roleUser: string;
  jenisFile:
    | 'HASIL_MCU'
    | 'HASIL_FU'
    | 'SURAT_RUJUKAN'
    | 'PDF_REKOMENDASI'
    | 'COF'
    | 'SUK'
    | 'INDUKSI_LAMPIRAN'
    | 'INDUKSI_BUKTI';
  refId: number;
  karyawanId: number | null;
  namaKaryawan: string | null;
  nikKaryawan: string | null;
  createdAt: string;
};
