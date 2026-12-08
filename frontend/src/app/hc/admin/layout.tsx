"use client";
import "../(app)/hc-globals.css";

import {
 BarChart3,
 ClipboardList,
 FileText,
 Home,
 LayoutDashboard,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ModuleShell, type ModuleShellMenuItem } from "@/components/module-shell/module-shell";
import { NotificationBell, type ItemNotifikasi } from "@/components/module-shell/notification-bell";
import { ambilJson, apiDeklarasi, notifikasiAdmin, tokenDanPengguna } from "@/lib/deklarasi-notifikasi";
import { adminStyles } from "@/components/deklarasi-ui/admin-ui";

/* <--- layout admin deklarasi dinas: tema navy, menu berkelompok, dan
 angka tugas di menu (deklarasi menunggu verifikasi & pengajuan yang
 perlu ditindaklanjuti FA) ---> */

type LayoutAdminProps = {
 children: ReactNode;
};

type DataRingkasan = { total_diajukan?: number; total_menunggu_sh?: number; total_menunggu_fa?: number; daftar_deklarasi?: Parameters<typeof notifikasiAdmin>[0] };
type DaftarPengajuan = Parameters<typeof notifikasiAdmin>[1];

export default function LayoutAdmin({ children }: LayoutAdminProps) {
 const pathname = usePathname();
 const [jumlah, setJumlah] = useState({ deklarasi: 0, pengajuan: 0 });
 const [notifikasi, setNotifikasi] = useState<ItemNotifikasi[]>([]);
 const [kunciNotif, setKunciNotif] = useState("hcga_notif_deklarasi_admin");
 // Role dibaca langsung dari sesi agar menu Dashboard FA tidak sempat tampil.
 const roleLogin = useSyncExternalStore(
  () => () => {},
  () => tokenDanPengguna().pengguna?.role ?? "",
  () => null,
 );

 useEffect(() => {
  const { token, pengguna } = tokenDanPengguna();
  if (!token) return;
  const apiUrl = apiDeklarasi();
  const apakahFa = pengguna?.role === "FA";
  let batal = false;

  void (async () => {
   const [ringkasan, pengajuan] = await Promise.all([
    ambilJson<DataRingkasan>(`${apiUrl}/deklarasi/admin/ringkasan`, token),
    ambilJson<DaftarPengajuan>(`${apiUrl}/pengajuan`, token),
   ]);
   if (batal) return;
   const daftarPengajuan = Array.isArray(pengajuan) ? pengajuan : [];
   setKunciNotif(`hcga_notif_deklarasi_admin_${pengguna?.id ?? "x"}`);
   setJumlah({
    // Angka tugas mengikuti tahap approval role yang login.
    deklarasi:
     Number(
      pengguna?.role === "SECTION_HEAD"
       ? ringkasan?.total_menunggu_sh
       : apakahFa
         ? ringkasan?.total_menunggu_fa
         : ringkasan?.total_diajukan,
     ) || 0,
    pengajuan: apakahFa
     ? daftarPengajuan.filter(
        (p) => p.status_pengajuan === "DIAJUKAN" || p.status_pengajuan === "MENUNGGU_TRANSFER",
       ).length
     : 0,
   });
   setNotifikasi(notifikasiAdmin(ringkasan?.daftar_deklarasi || [], daftarPengajuan, apakahFa));
  })();

  return () => {
   batal = true;
  };
 }, [pathname]);

 const menu: ModuleShellMenuItem[] = [
  { label: "Dashboard", href: "/hc/admin/dashboard", initial: "DB", icon: <LayoutDashboard />, group: "Utama" },
  { label: "Beranda", href: "/hc/admin", initial: "BR", exact: true, icon: <Home />, group: "Utama" },
  { label: "Pengajuan", href: "/hc/admin/pengajuan", initial: "PJ", icon: <FileText />, group: "Transaksi", count: jumlah.pengajuan },
  { label: "Data Deklarasi", href: "/hc/admin/deklarasi", initial: "DD", icon: <ClipboardList />, group: "Transaksi", count: jumlah.deklarasi },
  { label: "Laporan", href: "/hc/admin/laporan", initial: "LP", icon: <BarChart3 />, group: "Laporan" },
 ];

 return (
  <>
   <ModuleShell
    title="Deklarasi Dinas"
    subtitle="Panel Admin"
    deptBadge={{ text: "HC", color: "#2f6fd6", soft: "#2a3f60" }}
    // FA cukup memakai Beranda; menu Dashboard disembunyikan.
    menuItems={roleLogin === null || roleLogin === "FA" ? menu.filter((item) => item.href !== "/hc/admin/dashboard") : menu}
    backHref="/hc"
    backLabel="Kembali ke HC"
    tone="navy"
    headerActions={
     <NotificationBell
      items={notifikasi}
      kunciPenyimpanan={kunciNotif}
      kosong="Belum ada notifikasi 30 hari terakhir."
     />
    }
   >
    <div className={adminStyles.latarAdmin}>{children}</div>
   </ModuleShell>

   <style jsx global>{`
    @media (max-width: 767px) {
     body {
      overflow-x: hidden;
     }

     main {
      padding-bottom: 7.5rem !important;
     }
    }
   `}</style>
  </>
 );
}

/* <--- end ---> */
