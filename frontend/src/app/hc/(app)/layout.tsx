"use client";
import "./hc-globals.css";

import { FileText, History, ShieldCheck, UploadCloud, Wallet } from "lucide-react";
import { usePathname } from "next/navigation";
import { adminStyles } from "@/components/deklarasi-ui/admin-ui";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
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
  // Halaman utama karyawan = Saldo Aktif (dulu ada "Beranda" terpisah yang isinya sama).
  { label: "Saldo Aktif", href: "/hc/deklarasi-dinas", initial: "SA", exact: true, icon: <Wallet />, group: "Utama" },
  { label: "Upload Nota", href: "/hc/upload-nota", initial: "UN", icon: <UploadCloud />, group: "Transaksi" },
  { label: "Surat Tugas Dinas", href: "/hc/surat-tugas-dinas-saya", initial: "ST", icon: <FileText />, group: "Transaksi" },
  { label: "Riwayat & Status", href: "/hc/riwayat", initial: "RS", icon: <History />, group: "Riwayat" },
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
  // Section Head memakai menu karyawan (upload nota & deklarasi sendiri) plus
  // pintasan ke Panel Admin untuk approval & data deklarasi.
  const roleLogin = useSyncExternalStore(
    () => () => {},
    () => tokenDanPengguna().pengguna?.role ?? "",
    () => "",
  );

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
        menuItems={[
          ...MENU_DEKLARASI_DINAS,
          ...(roleLogin === "SECTION_HEAD"
            ? [{ label: "Panel Admin", href: "/hc/admin", initial: "PA", icon: <ShieldCheck />, group: "Approval" }]
            : []),
        ].map((item) =>
          // Jumlah deklarasi ditolak (perlu revisi) tampil di menu Riwayat & Status.
          item.label === "Riwayat & Status" ? { ...item, count: jumlahRevisi } : item,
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
