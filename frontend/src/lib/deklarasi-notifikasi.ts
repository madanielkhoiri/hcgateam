// ==================================================
// Penyusun daftar notifikasi lonceng modul Deklarasi Dinas.
// Diturunkan dari data yang sudah ada (status deklarasi, pengajuan,
// saldo); tidak butuh tabel notifikasi baru di server.
// ==================================================

import type { ItemNotifikasi } from "@/components/module-shell/notification-bell";

const BATAS_HARI = 30;

const rupiah = (nilai: unknown) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(
    Number(nilai) || 0,
  );

const masihBaru = (waktu: string | null | undefined) => {
  if (!waktu) return false;
  const t = new Date(waktu).getTime();
  return !Number.isNaN(t) && Date.now() - t <= BATAS_HARI * 86_400_000;
};

export const apiDeklarasi = () => process.env.NEXT_PUBLIC_DEKLARASI_API_URL || "http://localhost:3001/api";

export function tokenDanPengguna(): { token: string; pengguna: { id?: number; role?: string } | null } {
  const token =
    localStorage.getItem("hcga_access_token") ||
    sessionStorage.getItem("hcga_access_token") ||
    localStorage.getItem("token") ||
    localStorage.getItem("access_token") ||
    "";
  try {
    const data = localStorage.getItem("hcga_user") || sessionStorage.getItem("hcga_user");
    return { token, pengguna: data ? JSON.parse(data) : null };
  } catch {
    return { token, pengguna: null };
  }
}

export async function ambilJson<T>(url: string, token: string): Promise<T | null> {
  try {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

type DeklarasiRingkas = {
  id: number;
  kode_deklarasi: string;
  nama_pengguna?: string;
  status: string;
  diperbarui_pada: string;
};

type PengajuanRingkas = {
  id: number;
  nama_pengguna: string;
  status_pengajuan: string;
  catatan_admin?: string | null;
  diperbarui_pada: string;
};

type SaldoRingkas = {
  id: number;
  nominal_transfer: string | number;
  tanggal_transfer?: string | null;
  status_saldo?: string;
  status_bukti_pengembalian?: string | null;
  alasan_bukti_pengembalian_ditolak?: string | null;
  tanggal_verifikasi_pengembalian?: string | null;
  tanggal_upload_bukti_pengembalian?: string | null;
};

/** Notifikasi untuk Admin HC / Admin Utama / FA. */
export function notifikasiAdmin(
  deklarasi: DeklarasiRingkas[],
  pengajuan: PengajuanRingkas[],
  apakahFa: boolean,
): ItemNotifikasi[] {
  const hasil: ItemNotifikasi[] = [];

  deklarasi.forEach((d) => {
    if (!masihBaru(d.diperbarui_pada)) return;
    if (d.status === "DIAJUKAN") {
      hasil.push({
        id: `d-${d.id}-diajukan`,
        judul: "Deklarasi baru perlu diverifikasi",
        isi: `${d.nama_pengguna || "-"} · ${d.kode_deklarasi}`,
        waktu: d.diperbarui_pada,
        nada: "kuning",
        href: `/hc/deklarasi/detail/${d.id}`,
      });
    } else if (d.status === "DITOLAK") {
      hasil.push({
        id: `d-${d.id}-ditolak`,
        judul: "Deklarasi ditolak",
        isi: `${d.kode_deklarasi} · ${d.nama_pengguna || "-"}, menunggu revisi karyawan`,
        waktu: d.diperbarui_pada,
        nada: "merah",
        href: `/hc/deklarasi/detail/${d.id}`,
      });
    }
  });

  pengajuan.forEach((p) => {
    if (!masihBaru(p.diperbarui_pada)) return;
    if (p.status_pengajuan === "DITOLAK") {
      hasil.push({
        id: `p-${p.id}-ditolak`,
        judul: "Pengajuan ditolak FA",
        isi: `${p.nama_pengguna}${p.catatan_admin ? ` · ${p.catatan_admin}` : ""}`,
        waktu: p.diperbarui_pada,
        nada: "merah",
        href: "/hc/admin/pengajuan",
      });
    } else if (p.status_pengajuan === "SELESAI") {
      hasil.push({
        id: `p-${p.id}-selesai`,
        judul: "Transfer selesai",
        isi: `Saldo ${p.nama_pengguna} sudah masuk`,
        waktu: p.diperbarui_pada,
        nada: "hijau",
        href: "/hc/admin/pengajuan",
      });
    } else if (apakahFa && p.status_pengajuan === "DIAJUKAN") {
      hasil.push({
        id: `p-${p.id}-diajukan`,
        judul: "Pengajuan baru perlu direview",
        isi: p.nama_pengguna,
        waktu: p.diperbarui_pada,
        nada: "kuning",
        href: "/hc/admin/pengajuan",
      });
    } else if (apakahFa && p.status_pengajuan === "MENUNGGU_TRANSFER") {
      hasil.push({
        id: `p-${p.id}-transfer`,
        judul: "Menunggu bukti transfer",
        isi: p.nama_pengguna,
        waktu: p.diperbarui_pada,
        nada: "ungu",
        href: "/hc/admin/pengajuan",
      });
    }
  });

  return hasil;
}

/** Notifikasi untuk karyawan: deklarasi ditolak/diverifikasi/disetujui, saldo masuk, pengembalian. */
export function notifikasiKaryawan(deklarasi: DeklarasiRingkas[], saldo: SaldoRingkas[]): ItemNotifikasi[] {
  const hasil: ItemNotifikasi[] = [];

  deklarasi.forEach((d) => {
    if (!masihBaru(d.diperbarui_pada)) return;
    if (d.status === "DITOLAK") {
      hasil.push({
        id: `d-${d.id}-ditolak`,
        judul: "Deklarasi ditolak, perlu revisi",
        isi: `${d.kode_deklarasi}: periksa alasan pada nota lalu ajukan ulang`,
        waktu: d.diperbarui_pada,
        nada: "merah",
        href: "/hc/riwayat?status=DITOLAK",
      });
    } else if (d.status === "DIVERIFIKASI") {
      hasil.push({
        id: `d-${d.id}-verif`,
        judul: "Deklarasi diverifikasi admin",
        isi: d.kode_deklarasi,
        waktu: d.diperbarui_pada,
        nada: "biru",
        href: "/hc/riwayat",
      });
    } else if (d.status === "DISETUJUI") {
      hasil.push({
        id: `d-${d.id}-setuju`,
        judul: "Deklarasi disetujui",
        isi: d.kode_deklarasi,
        waktu: d.diperbarui_pada,
        nada: "hijau",
        href: "/hc/riwayat",
      });
    }
  });

  saldo.forEach((s) => {
    if (masihBaru(s.tanggal_transfer)) {
      hasil.push({
        id: `s-${s.id}-masuk`,
        judul: "Saldo dinas masuk",
        isi: rupiah(s.nominal_transfer),
        waktu: s.tanggal_transfer as string,
        nada: "hijau",
        href: "/hc/deklarasi-dinas#saldo-aktif-dashboard",
      });
    }
    if (s.status_bukti_pengembalian === "DITOLAK") {
      const waktu = s.tanggal_verifikasi_pengembalian || s.tanggal_upload_bukti_pengembalian || s.tanggal_transfer;
      if (waktu) {
        hasil.push({
          id: `s-${s.id}-bukti-ditolak`,
          judul: "Bukti pengembalian ditolak",
          isi: s.alasan_bukti_pengembalian_ditolak || "Upload ulang bukti pengembalian yang benar",
          waktu,
          nada: "merah",
          href: "/hc/deklarasi-dinas#saldo-aktif-dashboard",
        });
      }
    }
  });

  return hasil;
}
