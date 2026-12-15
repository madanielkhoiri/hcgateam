// ==================================================
// FILE: frontend/src/lib/surat-tugas-dinas-api.ts
// FUNGSI: Klien API Form Tugas Dinas (R & D) + tipe data bersama
// ==================================================

import { getAccessToken } from "./access-control";
import { urlUploads } from "./uploads-url";

import { formatTanggal as formatTanggalStandar } from "./format-tanggal";
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

export type { HasilHalaman } from "./pagination";

export type StatusSuratTugas =
  "MENUNGGU_SH" | "MENUNGGU_PJO" | "DISETUJUI" | "DITOLAK";
export type JenisPelaksanaanTugas = "ONLINE" | "OFFLINE";

export type KaryawanTugas = {
  id: number;
  urutan: number;
  nrp: string;
  nama: string;
  departemen: string;
  jabatan: string;
  uangPerjalananNominal: number | null;
  uangPerjalananKeterangan: string | null;
  akomodasiNominal: number | null;
  akomodasiKeterangan: string | null;
  laundryNominal: number | null;
  laundryKeterangan: string | null;
  frekuensiMakan: number | null;
  ruteTransportasiLokal: string | null;
};

export type AkunRingkas = {
  id: number;
  name: string;
  role: string;
};

export type PilihanKaryawanAkomodasi = {
  suratTugasId: number;
  nomorSurat: string;
  tujuanLokasi: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  keteranganTugas: string;
  nrp: string;
  nama: string;
  departemen: string;
  jabatan: string;
};

export type SuratTugasDinas = {
  id: number;
  nomor: string;
  denganAkomodasi: boolean;
  jenisPelaksanaan: JenisPelaksanaanTugas;
  suratTugasAsalId: number | null;
  tujuanLokasi: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  keteranganTugas: string;
  penginapanHotel: string | null;
  bantuanTransportasi: string | null;
  rutePerjalanan: string | null;
  uangPerjalananNominal: number | null;
  uangPerjalananKeterangan: string | null;
  akomodasiNominal: number | null;
  akomodasiKeterangan: string | null;
  laundryNominal: number | null;
  laundryKeterangan: string | null;
  jumlahAkomodasi: number;
  status: StatusSuratTugas;
  filePdf: string | null;
  disetujuiShPada: string | null;
  disetujuiPjoPada: string | null;
  alasanTolak: string | null;
  ditolakPada?: string | null;
  createdAt: string;
  updatedAt?: string;
  karyawan: KaryawanTugas[];
  dibuatOleh: AkunRingkas;
  disetujuiShOleh: AkunRingkas | null;
  disetujuiPjoOleh: AkunRingkas | null;
  ditolakOleh?: AkunRingkas | null;
  suratTugasAsal: {
    id: number;
    nomor: string;
    keteranganTugas: string;
  } | null;
};

/** Ringkasan angka kartu dashboard Form Tugas Dinas - lihat surat-tugas-dinas-dashboard.service.ts. */
export type RingkasanSuratTugas = {
  totalSurat: number;
  menungguSh: number;
  disetujui: number;
  ditolak: number;
};

/** Tren dashboard Form Tugas Dinas: surat per bulan (tahun berjalan) + breakdown status. */
export type TrenDashboardSuratTugas = {
  tahun: number;
  trenBulanan: { bulan: number; total: number }[];
  breakdownStatus: { status: StatusSuratTugas; total: number }[];
};

export class SuratTugasApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SuratTugasApiError";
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
      return data.message.join(", ");
    }

    return data.message || `Permintaan gagal (${response.status})`;
  } catch {
    return `Permintaan gagal (${response.status})`;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}/surat-tugas-dinas${path}`, {
    ...init,
    headers: {
      ...headerAuth(),
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new SuratTugasApiError(await bacaError(response), response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const suratTugasApi = {
  ambil: <T>(path: string) => request<T>(path),

  kirim: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "POST",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),

  ubah: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "PATCH",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),

  hapus: <T>(path: string) => request<T>(path, { method: "DELETE" }),

  urlPdf: (filePdf: string) => urlUploads(filePdf),
};

export function formatRupiah(nilai: number | null | undefined): string {
  return `Rp ${new Intl.NumberFormat("id-ID").format(nilai ?? 0)}`;
}

export function durasiHariTugas(
  tanggalMulai: string | null | undefined,
  tanggalSelesai: string | null | undefined,
): number {
  if (!tanggalMulai || !tanggalSelesai) {
    return 0;
  }

  const mulai = new Date(tanggalMulai);
  const selesai = new Date(tanggalSelesai);
  const selisih = selesai.getTime() - mulai.getTime();

  return selisih < 0 ? 0 : Math.floor(selisih / 86_400_000) + 1;
}

export function formatTanggal(nilai: string | null | undefined): string {
  if (!nilai) {
    return "-";
  }

  return formatTanggalStandar(new Date(nilai), { timeZone: "UTC" });
}

export function formatTanggalWaktu(nilai: string | null | undefined): string {
  if (!nilai) {
    return "-";
  }

  return formatTanggalStandar(new Date(nilai), { waktu: true });
}

export const LABEL_STATUS_SURAT_TUGAS: Record<StatusSuratTugas, string> = {
  MENUNGGU_SH: "Menunggu Persetujuan SH",
  MENUNGGU_PJO: "Menunggu penyelesaian alur lama",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
};

export function nadaStatusSuratTugas(nilai: StatusSuratTugas): string {
  switch (nilai) {
    case "DISETUJUI":
      return "sukses";
    case "DITOLAK":
      return "bahaya";
    default:
      return "peringatan";
  }
}

/** Persetujuan elektronik selesai di SH; PJO menandatangani dokumen secara manual. */
export function alurApprovalSurat(surat: Pick<SuratTugasDinas, "status" | "disetujuiShOleh"> & { ditolakOleh?: AkunRingkas | null }): {
  teks: string;
  nada: "hijau" | "kuning" | "merah";
} {
  if (surat.status === "DISETUJUI") return { teks: "SH ✓ · PJO tanda tangan manual", nada: "hijau" };
  if (surat.status === "MENUNGGU_PJO") return { teks: "SH selesai · perlu pembaruan", nada: "kuning" };
  if (surat.status === "MENUNGGU_SH") return { teks: "Menunggu SH", nada: "kuning" };
  const olehPjo = surat.ditolakOleh ? surat.ditolakOleh.role === "PJO" : !!surat.disetujuiShOleh;
  return { teks: olehPjo ? "Ditolak PJO" : "Ditolak SH", nada: "merah" };
}

const BULAN_PENDEK = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "10 – 14 Des", "22 Nov – 27 Des" (tambah tahun bila denganTahun). Tanggal STD disimpan UTC. */
export function rentangTanggalStd(mulai: string | null | undefined, selesai: string | null | undefined, denganTahun = false): string {
  if (!mulai || !selesai) return "-";
  const a = new Date(mulai);
  const b = new Date(selesai);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return "-";
  const tahun = denganTahun ? ` ${b.getUTCFullYear()}` : "";
  const sama = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear();
  const awal = sama ? `${a.getUTCDate()}` : `${a.getUTCDate()} ${BULAN_PENDEK[a.getUTCMonth()]}${a.getUTCFullYear() !== b.getUTCFullYear() ? ` ${a.getUTCFullYear()}` : ""}`;
  return `${awal} – ${b.getUTCDate()} ${BULAN_PENDEK[b.getUTCMonth()]}${tahun}`;
}

/** "Baru saja", "2 jam lalu", "Kemarin", "3 hari lalu". */
export function waktuRelatif(nilai: string | null | undefined, sekarang = Date.now()): string {
  if (!nilai) return "";
  const t = new Date(nilai).getTime();
  if (Number.isNaN(t)) return "";
  const menit = Math.max(0, Math.round((sekarang - t) / 60_000));
  if (menit < 1) return "Baru saja";
  if (menit < 60) return `${menit} menit lalu`;
  const jam = Math.round(menit / 60);
  if (jam < 24) return `${jam} jam lalu`;
  const hari = Math.round(jam / 24);
  if (hari === 1) return "Kemarin";
  return `${hari} hari lalu`;
}

/** Inisial nama untuk avatar: "Muhammad Daniel" → "MD". */
export function inisialNama(nama: string): string {
  return nama.trim().split(/\s+/).slice(0, 2).map((kata) => kata[0]?.toUpperCase() ?? "").join("") || "?";
}

/** Angka rupiah tanpa "Rp" untuk isian: 75000 → "75.000". */
export function formatAngkaIsian(nilai: string): string {
  const digit = nilai.replace(/\D/g, "");
  return digit ? new Intl.NumberFormat("id-ID").format(Number(digit)) : "";
}

/** Event agar angka "Perlu Persetujuan" di sidebar dimuat ulang setelah approve/tolak. */
export const EVENT_APPROVAL_STD_BERUBAH = "std-approval-berubah";

