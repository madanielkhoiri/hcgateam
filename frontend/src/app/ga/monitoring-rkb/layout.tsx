"use client";
import "./design.css";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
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
          { label: "Dashboard RKB", href: "/ga/monitoring-rkb/dashboard", initial: "DB" },
          {
            label: "Daftar RKB",
            href: "/ga/monitoring-rkb",
            initial: "R",
            exact: /\/(dashboard|temuan)\/?$/.test(path),
          },
          { label: "Temuan Barang", href: "/ga/monitoring-rkb/temuan", initial: "!" },
        ]}
        backHref="/ga"
        backLabel="Kembali ke GA"
      >
        <div className="rkbDesign">{children}</div>
      </ModuleShell>
    </div>
  );
}
