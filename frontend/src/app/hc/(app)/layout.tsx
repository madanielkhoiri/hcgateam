"use client";
import "./hc-globals.css";

import { FileText, History, Home, RotateCcw, UploadCloud, Wallet } from "lucide-react";
import { usePathname } from "next/navigation";
import { adminStyles } from "@/components/deklarasi-ui/admin-ui";
import { useEffect, useState, type ReactNode } from "react";
import { NotificationBell, type ItemNotifikasi } from "@/components/module-shell/notification-bell";
import {
  ambilJson,
  apiDeklarasi,
  notifikasiKaryawan,
  tokenDanPengguna,
} from "@/lib/deklarasi-notifikasi";
import {
  ModuleShell,
  type ModuleShellMenuItem,
} from "@/components/module-shell/module-shell";

const MENU_DEKLARASI_DINAS: ModuleShellMenuItem[] = [
  { label: "Beranda", href: "/hc/deklarasi-dinas", initial: "BR", exact: true, icon: <Home />, group: "Utama" },
  { label: "Saldo Aktif", href: "/hc/deklarasi-dinas#saldo-aktif-dashboard", initial: "SA", icon: <Wallet />, group: "Utama" },
  { label: "Upload Nota", href: "/hc/upload-nota", initial: "UN", icon: <UploadCloud />, group: "Transaksi" },
  { label: "Surat Tugas Dinas", href: "/hc/surat-tugas-dinas-saya", initial: "ST", icon: <FileText />, group: "Transaksi" },
  { label: "Riwayat & Status", href: "/hc/riwayat", initial: "RS", icon: <History />, group: "Riwayat" },
  { label: "Perlu Revisi", href: "/hc/riwayat?status=DITOLAK", initial: "PR", icon: <RotateCcw />, group: "Riwayat" },
];

/* <--- layout karyawan dengan bottom navigation mobile seperti livin ---> */

type LayoutKaryawanProps = {
  children: ReactNode;
};

export default function LayoutKaryawan({ children }: LayoutKaryawanProps) {
  const pathname = usePathname();
  const [notifikasi, setNotifikasi] = useState<ItemNotifikasi[]>([]);
  const [idPengguna, setIdPengguna] = useState<number | null>(null);
  const [jumlahRevisi, setJumlahRevisi] = useState(0);

  // Lonceng: deklarasi ditolak/diverifikasi/disetujui, saldo masuk, dan
  // bukti pengembalian ditolak milik karyawan yang login.
  useEffect(() => {
    const { token, pengguna } = tokenDanPengguna();
    if (!token || !pengguna?.id) return;
    const apiUrl = apiDeklarasi();
    const id = pengguna.id;
    let batal = false;
    void (async () => {
      const [deklarasi, saldo] = await Promise.all([
        ambilJson<Parameters<typeof notifikasiKaryawan>[0]>(`${apiUrl}/deklarasi/pengguna/${id}`, token),
        ambilJson<Parameters<typeof notifikasiKaryawan>[1]>(`${apiUrl}/saldo/pengguna/${id}/aktif`, token),
      ]);
      if (batal) return;
      setIdPengguna(id);
      setJumlahRevisi(
        Array.isArray(deklarasi) ? deklarasi.filter((d) => d.status === "DITOLAK").length : 0,
      );
      setNotifikasi(
        notifikasiKaryawan(Array.isArray(deklarasi) ? deklarasi : [], Array.isArray(saldo) ? saldo : []),
      );
    })();
    return () => {
      batal = true;
    };
  }, [pathname]);

  return (
    <ModuleShell
        title="Deklarasi Dinas"
        subtitle="Human Capital"
        deptBadge={{ text: "HC", color: "#2f6fd6", soft: "#2a3f60" }}
        menuItems={MENU_DEKLARASI_DINAS.map((item) =>
          item.label === "Perlu Revisi" ? { ...item, count: jumlahRevisi } : item,
        )}
        tone="navy"
        backHref="/hc"
        backLabel="Kembali ke HC"
        headerActions={
          <NotificationBell
            items={notifikasi}
            kunciPenyimpanan={`hcga_notif_deklarasi_karyawan_${idPengguna ?? "x"}`}
            kosong="Belum ada notifikasi 30 hari terakhir."
          />
        }
      >
        <div className={adminStyles.latarAdmin}>{children}</div>
      </ModuleShell>
  );
}

/* <--- end ---> */
