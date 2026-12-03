"use client";
import "./hc-globals.css";

import { usePathname } from "next/navigation";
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
  { label: "Beranda", href: "/hc/deklarasi-dinas", initial: "BR", exact: true },
  {
    label: "Saldo Aktif",
    href: "/hc/deklarasi-dinas#saldo-aktif-dashboard",
    initial: "SA",
  },
  { label: "Upload Nota", href: "/hc/upload-nota", initial: "UN" },
  {
    label: "Surat Tugas Dinas",
    href: "/hc/surat-tugas-dinas-saya",
    initial: "ST",
  },
  { label: "Riwayat & Status", href: "/hc/riwayat", initial: "RS" },
  {
    label: "Perlu Revisi",
    href: "/hc/riwayat?status=DITOLAK",
    initial: "PR",
  },
];

/* <--- layout karyawan dengan bottom navigation mobile seperti livin ---> */

type LayoutKaryawanProps = {
  children: ReactNode;
};

export default function LayoutKaryawan({ children }: LayoutKaryawanProps) {
  const pathname = usePathname();
  const [notifikasi, setNotifikasi] = useState<ItemNotifikasi[]>([]);
  const [idPengguna, setIdPengguna] = useState<number | null>(null);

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
        deptBadge={{ text: "HC", color: "#0868f6", soft: "#eaf2ff" }}
        menuItems={MENU_DEKLARASI_DINAS}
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
        {children}
      </ModuleShell>
  );
}

/* <--- end ---> */
