"use client";
import "../(app)/hc-globals.css";

import {
 BarChart3,
 ClipboardList,
 Database,
 FileText,
 Home,
 LayoutDashboard,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ModuleShell, type ModuleShellMenuItem } from "@/components/module-shell/module-shell";
import { adminStyles } from "./_ui/admin-ui";

/* <--- layout admin deklarasi dinas: tema navy, menu berkelompok, dan
 angka tugas di menu (deklarasi menunggu verifikasi & pengajuan yang
 perlu ditindaklanjuti FA) ---> */

type LayoutAdminProps = {
 children: ReactNode;
};

const ambilToken = () =>
 localStorage.getItem("hcga_access_token") ||
 sessionStorage.getItem("hcga_access_token") ||
 localStorage.getItem("token") ||
 localStorage.getItem("access_token") ||
 "";

const ambilRole = () => {
 try {
  const data = localStorage.getItem("hcga_user") || sessionStorage.getItem("hcga_user");
  return data ? String(JSON.parse(data)?.role || "") : "";
 } catch {
  return "";
 }
};

export default function LayoutAdmin({ children }: LayoutAdminProps) {
 const pathname = usePathname();
 const [jumlah, setJumlah] = useState({ deklarasi: 0, pengajuan: 0 });

 useEffect(() => {
  const token = ambilToken();
  if (!token) return;
  const apiUrl = process.env.NEXT_PUBLIC_DEKLARASI_API_URL || "http://localhost:3001/api";
  const headers = { Authorization: `Bearer ${token}` };
  const apakahFa = ambilRole() === "FA";
  let batal = false;

  void (async () => {
   const [ringkasan, pengajuan] = await Promise.all([
    fetch(`${apiUrl}/deklarasi/admin/ringkasan`, { headers })
     .then((r) => (r.ok ? r.json() : null))
     .catch(() => null),
    apakahFa
     ? fetch(`${apiUrl}/pengajuan`, { headers })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
     : Promise.resolve(null),
   ]);
   if (batal) return;
   setJumlah({
    deklarasi: Number(ringkasan?.total_diajukan) || 0,
    pengajuan: Array.isArray(pengajuan)
     ? pengajuan.filter(
        (p: { status_pengajuan?: string }) =>
         p.status_pengajuan === "DIAJUKAN" || p.status_pengajuan === "MENUNGGU_TRANSFER",
       ).length
     : 0,
   });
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
  { label: "Database Settlement", href: "/hc/admin/database-settlement", initial: "DS", icon: <Database />, group: "Laporan" },
 ];

 return (
  <>
   <ModuleShell
    title="Deklarasi Dinas"
    subtitle="Panel Admin"
    deptBadge={{ text: "HC", color: "#2f6fd6", soft: "#2a3f60" }}
    menuItems={menu}
    backHref="/hc"
    backLabel="Kembali ke HC"
    tone="navy"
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
