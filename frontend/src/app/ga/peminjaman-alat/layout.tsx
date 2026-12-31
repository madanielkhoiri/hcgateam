'use client';

// ==================================================
// FILE: frontend/src/app/ga/peminjaman-alat/layout.tsx
// FUNGSI: Shell modul Peminjaman Alat (GA) - sidebar seperti modul GA lain.
// Database Karyawan & QR, Master Alat, Riwayat, dan Notifikasi WA hanya untuk
// Admin. Helper GA hanya melihat menu Peminjaman & Pengembalian miliknya.
// ==================================================

import { usePathname, useRouter } from 'next/navigation';
import { Activity, Bell, Database, Hand, History, LayoutDashboard, QrCode, Undo2, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { clearSession, getAccessToken, getStoredUser, type PortalUser } from '@/lib/access-control';
import { ModuleShell, type ModuleShellMenuItem } from '@/components/module-shell/module-shell';
import { isAdminPeminjaman } from '@/components/tool-borrowing/akses';
import { EVENT_PINJAMAN_BERUBAH } from '@/components/tool-borrowing/tool-borrowing-modals';
import { toolBorrowingApi } from '@/lib/tool-borrowing-api';
import styles from '@/components/tool-borrowing/tool-borrowing.module.css';

const ROLE_BOLEH = ['GUDANG', 'SECTION_HEAD', 'ADMIN', 'SUPER_ADMIN', 'ELEKTRIK', 'GRUP_LEADER_GA', 'HELPER_GA'];
const MENU_HELPER = ['/ga/peminjaman-alat/pinjam', '/ga/peminjaman-alat/kembali'];

export default function LayoutPeminjamanAlat({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<PortalUser | null>(null);
  const [jumlahPinjaman, setJumlahPinjaman] = useState(0);
  const helper = user?.role === 'HELPER_GA';

  useEffect(() => {
    const stored = getStoredUser();
    if (!getAccessToken() || !stored) {
      clearSession();
      router.replace('/login');
      return;
    }
    if (!ROLE_BOLEH.includes(stored.role)) {
      router.replace('/ga');
      return;
    }
    setUser(stored);
  }, [router]);

  // Helper GA hanya boleh di menu Peminjaman / Pengembalian.
  useEffect(() => {
    if (helper && !MENU_HELPER.some((href) => pathname.startsWith(href))) router.replace(MENU_HELPER[0]);
  }, [helper, pathname, router]);

  // Jumlah alat yang sedang dipinjam Helper (label menu Pengembalian).
  useEffect(() => {
    if (!helper) return;
    const muat = () => { toolBorrowingApi.myLoans().then((rows) => setJumlahPinjaman(rows.length)).catch(() => undefined); };
    muat();
    window.addEventListener(EVENT_PINJAMAN_BERUBAH, muat);
    return () => window.removeEventListener(EVENT_PINJAMAN_BERUBAH, muat);
  }, [helper]);

  const menu = useMemo<ModuleShellMenuItem[]>(() => {
    if (helper) {
      return [
        { label: 'Peminjaman', href: MENU_HELPER[0], initial: 'PJ', icon: <Hand size={18} /> },
        { label: jumlahPinjaman ? `Pengembalian (${jumlahPinjaman})` : 'Pengembalian', href: MENU_HELPER[1], initial: 'KB', icon: <Undo2 size={18} /> },
      ];
    }
    const dasar: ModuleShellMenuItem[] = [
      { label: 'Dashboard', href: '/ga/peminjaman-alat/dashboard', initial: 'DB', icon: <LayoutDashboard size={18} /> },
      { label: 'Monitoring Alat', href: '/ga/peminjaman-alat/monitoring', initial: 'MA', icon: <Activity size={18} /> },
    ];
    if (!isAdminPeminjaman(user)) return dasar;
    return [
      ...dasar,
      { label: 'Database Karyawan & QR', href: '/ga/peminjaman-alat/karyawan', initial: 'QR', icon: <Database size={18} /> },
      { label: 'Master Alat', href: '/ga/peminjaman-alat/alat', initial: 'AL', icon: <Wrench size={18} /> },
      { label: 'Riwayat & Inspeksi', href: '/ga/peminjaman-alat/riwayat', initial: 'RW', icon: <History size={18} /> },
      { label: 'Notifikasi WA', href: '/ga/peminjaman-alat/notifikasi', initial: 'WA', icon: <Bell size={18} /> },
    ];
  }, [user, helper, jumlahPinjaman]);

  if (!user) return <main className={styles.shellLoading}>Memuat Peminjaman Alat...</main>;

  return (
    <ModuleShell
      title="Peminjaman Alat"
      subtitle="General Affairs"
      deptBadge={{ text: 'GA', color: '#0868f6', soft: '#eaf2ff' }}
      menuItems={menu}
      backHref={user.role === 'GUDANG' ? '/gudang' : '/ga'}
      backLabel={user.role === 'GUDANG' ? 'Kembali ke Gudang' : 'Kembali ke GA'}
    >
      <main className={styles.shellBody}>{children}</main>
    </ModuleShell>
  );
}
