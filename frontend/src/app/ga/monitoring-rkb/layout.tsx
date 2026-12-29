"use client";
import "./design.css";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, BarChart3, ClipboardList, History } from "lucide-react";
import { ACCESS_KEYS, getAccessToken, getStoredUser, hasAccess } from "@/lib/access-control";
import { ModuleShell } from "@/components/module-shell/module-shell";

export default function MonitoringRkbLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [siap, setSiap] = useState(false);
  useEffect(() => {
    const token = getAccessToken();
    const user = getStoredUser();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!hasAccess(user, ACCESS_KEYS.GA_MONITORING_RKB)) {
      router.replace("/ga");
      return;
    }
    setSiap(true);
  }, [router]);
  if (!siap) return <main style={{ padding: 32 }}>Memuat Monitoring RKB...</main>;
  return (
    <div className="rkbRoot">
      <ModuleShell
        title="Monitoring RKB"
        subtitle="General Affairs"
        deptBadge={{ text: "GA", color: "#087e78", soft: "#e3f4f2" }}
        menuItems={[
          { label: "Dashboard RKB", href: "/ga/monitoring-rkb/dashboard", initial: "DB", icon: <BarChart3 size={18} /> },
          {
            label: "Daftar RKB",
            href: "/ga/monitoring-rkb",
            initial: "R",
            exact: path === "/ga/monitoring-rkb",
            icon: <ClipboardList size={18} />,
          },
          { label: "Temuan Barang", href: "/ga/monitoring-rkb/temuan", initial: "!", icon: <AlertTriangle size={18} /> },
          { label: "History Barang", href: "/ga/monitoring-rkb/history", initial: "H", icon: <History size={18} /> },
        ]}
        backHref="/ga"
        backLabel="Kembali ke GA"
      >
        <div className="rkbDesign">{children}</div>
      </ModuleShell>
    </div>
  );
}
