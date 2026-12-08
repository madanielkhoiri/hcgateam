"use client";
import "./hc-globals.css";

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
import { ModuleShell } from "@/components/module-shell/module-shell";
import { menuGabunganSectionHead, menuKaryawanDeklarasi } from "@/components/deklarasi-ui/menu-deklarasi";


/* <--- layout karyawan dengan bottom navigation mobile seperti livin ---> */

type LayoutKaryawanProps = {
  children: ReactNode;
};

export default function LayoutKaryawan({ children }: LayoutKaryawanProps) {
  const pathname = usePathname();
  const [notifikasi, setNotifikasi] = useState<ItemNotifikasi[]>([]);
  const [idPengguna, setIdPengguna] = useState<number | null>(null);
  const [jumlahRevisi, setJumlahRevisi] = useState(0);
  // Section Head: satu sidebar gabungan (deklarasi sendiri + approval/admin).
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
        menuItems={
          roleLogin === "SECTION_HEAD"
            ? menuGabunganSectionHead(jumlahRevisi)
            : menuKaryawanDeklarasi(jumlahRevisi)
        }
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
