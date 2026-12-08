// ==================================================
// Menu sidebar modul Deklarasi Dinas (karyawan & panel admin).
// Section Head memakai SATU sidebar gabungan: menu karyawan (deklarasi
// miliknya sendiri) lalu menu admin, dipisah garis pembatas grup.
// ==================================================

import {
  BarChart3,
  ClipboardList,
  FileText,
  History,
  Home,
  LayoutDashboard,
  UploadCloud,
  Wallet,
} from "lucide-react";
import type { ModuleShellMenuItem } from "@/components/module-shell/module-shell";

export function menuKaryawanDeklarasi(jumlahRevisi = 0): ModuleShellMenuItem[] {
  return [
    { label: "Saldo Aktif", href: "/hc/deklarasi-dinas", initial: "SA", exact: true, icon: <Wallet />, group: "Utama" },
    { label: "Upload Nota", href: "/hc/upload-nota", initial: "UN", icon: <UploadCloud />, group: "Transaksi" },
    { label: "Surat Tugas Dinas", href: "/hc/surat-tugas-dinas-saya", initial: "ST", icon: <FileText />, group: "Transaksi" },
    // Jumlah deklarasi ditolak (perlu revisi) tampil di menu Riwayat & Status.
    { label: "Riwayat & Status", href: "/hc/riwayat", initial: "RS", icon: <History />, group: "Riwayat", count: jumlahRevisi },
  ];
}

export function menuAdminDeklarasi(jumlah: { pengajuan?: number; deklarasi?: number } = {}): ModuleShellMenuItem[] {
  return [
    { label: "Dashboard", href: "/hc/admin/dashboard", initial: "DB", icon: <LayoutDashboard />, group: "Utama" },
    { label: "Beranda", href: "/hc/admin", initial: "BR", exact: true, icon: <Home />, group: "Utama" },
    { label: "Pengajuan", href: "/hc/admin/pengajuan", initial: "PJ", icon: <FileText />, group: "Transaksi", count: jumlah.pengajuan },
    { label: "Data Deklarasi", href: "/hc/admin/deklarasi", initial: "DD", icon: <ClipboardList />, group: "Transaksi", count: jumlah.deklarasi },
    { label: "Laporan", href: "/hc/admin/laporan", initial: "LP", icon: <BarChart3 />, group: "Laporan" },
  ];
}

/** Sidebar gabungan Section Head: "Deklarasi Saya" | pembatas | "Approval & Admin". */
export function menuGabunganSectionHead(
  jumlahRevisi = 0,
  jumlahAdmin: { pengajuan?: number; deklarasi?: number } = {},
): ModuleShellMenuItem[] {
  return [
    ...menuKaryawanDeklarasi(jumlahRevisi).map((item) => ({ ...item, group: "Deklarasi Saya" })),
    ...menuAdminDeklarasi(jumlahAdmin).map((item) => ({
      ...item,
      label: item.label === "Beranda" ? "Beranda Admin" : item.label,
      group: "Approval & Admin",
    })),
  ];
}
