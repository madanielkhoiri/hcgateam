'use client';

// ==================================================
// FILE: frontend/src/components/module-shell/module-shell.tsx
// FUNGSI: Sidebar navigasi generik dipakai SEMUA modul yang tadinya
// tanpa peta menu tetap (MCU, IR, Karyawan, Tugas Dinas, dst). Struktur
// & ukuran di-copy dari pola sidebar yang sudah ada (ga/inventory,
// civil/project) supaya konsisten - JANGAN diubah per modul, cukup
// beda menuItems/warna departemen lewat props.
//
// Di layar mobile (<768px) sidebar kolom disembunyikan dan diganti:
// - top bar: judul modul + tombol garis-3 (hamburger) yang buka drawer
//   berisi SEMUA menu modul ini (menyesuaikan tiap modul).
// - bottom nav: menu utama modul ini (langsung dari menuItems, bukan
//   placeholder "Lainnya") supaya tetap terlihat isinya per modul.
// Modul yang sudah punya bottom-nav sendiri (mis. Deklarasi Dinas) bisa
// set hideMobileNav supaya bottom nav bawaan ini tidak dobel - tapi top
// bar + hamburger + drawer TETAP tampil (satu-satunya jalan buka menu
// lengkap + tombol "Kembali ke <departemen>" di HP untuk modul itu).
//
// PENTING: ini cuma shell TAMPILAN. Auth-check/role-context per modul
// (kalau ada, mis. McuContext di hc/mcu/layout.tsx) tetap dikelola di
// layout.tsx masing-masing modul - ModuleShell cuma bungkus visualnya.
// ==================================================

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { PageTransition } from '@/components/page-transition/page-transition';
import { ProfileMenu } from '@/components/profile-menu/profile-menu';
import { getStoredUser, type PortalUser } from '@/lib/access-control';
import styles from './module-shell.module.css';

export type ModuleShellMenuItem = {
  label: string;
  href: string;
  initial: string;
  /** Ikon opsional; bila diisi menggantikan kotak inisial di menu. */
  icon?: ReactNode;
  /** Pakai kalau href item ini adalah prefix dari href item lain di menu
   * yang sama (mis. "Beranda" di /modul dan sub-halaman lain juga di
   * /modul/*) - tanpa ini, item tsb akan ikut aktif di semua sub-halaman. */
  exact?: boolean;
  /** Nama kelompok menu (mis. "Utama", "Transaksi"). Label kelompok
   * ditampilkan setiap kali nilainya berganti dari item sebelumnya. */
  group?: string;
  /** Angka tugas/pending yang ditampilkan di samping label menu. */
  count?: number;
  /** Label pendek untuk bottom nav HP (bila label asli terlalu panjang). */
  mobileLabel?: string;
};

export type ModuleShellDeptBadge = {
  text: string;
  color: string;
  soft: string;
};

type ModuleShellProps = {
  title: string;
  subtitle?: string;
  deptBadge: ModuleShellDeptBadge;
  menuItems: ModuleShellMenuItem[];
  backHref: string;
  backLabel?: string;
  /** Set true kalau modul ini sudah punya bottom-nav sendiri (mis.
   * Deklarasi Dinas) supaya bottom nav bawaan tidak ikut dirender dan
   * menumpuk. Top bar + hamburger + drawer tetap tampil. */
  hideMobileNav?: boolean;
  /** Tema warna shell. 'slate' = sidebar slate gelap + latar slate dusty
   * (anti silau); 'navy' = sidebar navy + latar abu kebiruan. Default:
   * tema terang bawaan. */
  tone?: 'default' | 'slate' | 'navy';
  /** Tombol tambahan di header (mis. lonceng notifikasi), tampil di
   * sebelah kiri menu profil pada desktop & HP. */
  headerActions?: ReactNode;
  children: ReactNode;
};

export function ModuleShell({
  title,
  subtitle,
  deptBadge,
  menuItems,
  backHref,
  backLabel = 'Kembali',
  hideMobileNav = false,
  tone = 'default',
  headerActions,
  children,
}: ModuleShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [user, setUser] = useState<PortalUser | null>(null);
  const [currentHash, setCurrentHash] = useState('');

  useEffect(() => {
    setUser(getStoredUser());
    const syncHash = () => setCurrentHash(window.location.hash);
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  function isActive(item: ModuleShellMenuItem) {
    const [itemPath, itemHash = ''] = item.href.split('#');
    if (itemHash) {
      return pathname === itemPath && (currentHash === `#${itemHash}` || (!currentHash && itemHash === 'input'));
    }
    return item.exact
      ? pathname === item.href
      : pathname === item.href || pathname?.startsWith(`${item.href}/`);
  }

  const bertema = tone === 'slate' || tone === 'navy';
  const kelasTema = bertema
    ? `${styles.toneGelap} ${tone === 'navy' ? styles.toneNavy : styles.toneSlate}`
    : '';
  const adaKelompok = menuItems.some((item) => item.group);
  const BOTTOM_NAV_MAX = 5;
  const bottomNavItems = menuItems.slice(0, BOTTOM_NAV_MAX);

  function renderNavItems(onNavigate?: () => void, ciut = collapsed) {
    return menuItems.map((item, index) => {
      const active = isActive(item);
      const labelKelompok =
        item.group && item.group !== menuItems[index - 1]?.group && !ciut ? (
          <span key={`grup-${item.group}`} className={`${styles.navigationLabel} ${styles.navGroupLabel}`}>
            {item.group}
          </span>
        ) : null;
      const jumlah = item.count && item.count > 0 ? (
        <span className={styles.navCount} aria-label={`${item.count} perlu ditindaklanjuti`}>
          {item.count > 99 ? '99+' : item.count}
        </span>
      ) : null;

      const tautan = (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          className={`${styles.navItem} ${active ? styles.navItemActive : ''}`}
          style={
            active && !bertema
              ? { background: deptBadge.soft, color: deptBadge.color }
              : undefined
          }
          aria-current={active ? 'page' : undefined}
          title={ciut ? item.label : undefined}
        >
          {item.icon ? (
            <span className={styles.navIcon} aria-hidden="true">
              {item.icon}
            </span>
          ) : (
            <span
              className={styles.navBadge}
              style={
                active && !bertema
                  ? { background: deptBadge.color, color: '#ffffff' }
                  : undefined
              }
            >
              {item.initial}
            </span>
          )}
          {!ciut && <span>{item.label}</span>}
          {jumlah}
        </Link>
      );

      return labelKelompok ? [labelKelompok, tautan] : tautan;
    });
  }

  return (
    <div
      className={`${styles.shell} ${collapsed ? styles.shellCollapsed : ''} ${kelasTema}`}
    >
      <aside className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ''}`}>
        <div className={styles.sidebarHeader}>
          <div
            className={styles.brandLogo}
            style={{ background: deptBadge.color }}
          >
            {deptBadge.text}
          </div>
          {!collapsed && (
            <div className={styles.brandText}>
              <strong>{title}</strong>
              {subtitle && <span>{subtitle}</span>}
            </div>
          )}
        </div>

        <nav className={styles.navigation}>
          {!collapsed && !adaKelompok && <span className={styles.navigationLabel}>Menu</span>}
          {renderNavItems()}
        </nav>

        <div className={styles.sidebarFooter}>
          <Link href={backHref} className={styles.backLink} title={collapsed ? backLabel : undefined}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            {!collapsed && <span>{backLabel}</span>}
          </Link>

          <button
            type="button"
            className={styles.collapseButton}
            onClick={() => setCollapsed((current) => !current)}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ transform: collapsed ? 'rotate(180deg)' : undefined }}
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
            {!collapsed && <span>Ciutkan</span>}
          </button>
        </div>
      </aside>

      <header className={styles.topHeader}>
        <div className={styles.topHeaderTitle}>
          <span>{subtitle || 'HCGA CONNECT'}</span>
          <strong>{title}</strong>
        </div>
        {headerActions && <div className={styles.headerActions}>{headerActions}</div>}
        {user && <ProfileMenu user={user} />}
      </header>

      <div className={styles.mobileTopBar}>
        <button
          type="button"
          className={styles.mobileMenuButton}
          onClick={() => setDrawerOpen(true)}
          aria-label="Buka semua menu"
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round">
            <line x1="4" y1="7" x2="20" y2="7" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="17" x2="20" y2="17" />
          </svg>
        </button>

        <div className={styles.mobileBrandLogo} style={{ background: deptBadge.color }}>
          {deptBadge.text}
        </div>

        <div className={styles.mobileBrandText}>
          <strong>{title}</strong>
          {subtitle && <span>{subtitle}</span>}
        </div>

        {headerActions && <div className={styles.headerActions}>{headerActions}</div>}

        <div className={styles.mobileProfile}>
          {user && <ProfileMenu user={user} />}
        </div>
      </div>

      {!hideMobileNav && (
        <nav className={styles.mobileBottomNav}>
          {bottomNavItems.map((item) => {
            const active = isActive(item);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${styles.mobileBottomNavItem} ${active ? styles.mobileBottomNavItemActive : ''}`}
                style={{ position: 'relative', ...(active && !bertema ? { background: deptBadge.soft } : {}) }}
              >
                {item.count && item.count > 0 ? (
                  <span className={styles.mobileBottomNavCount} aria-hidden="true">
                    {item.count > 99 ? '99+' : item.count}
                  </span>
                ) : null}
                {item.icon ? (
                  <span className={styles.mobileBottomNavIcon} aria-hidden="true">
                    {item.icon}
                  </span>
                ) : (
                  <span
                    className={styles.mobileBottomNavBadge}
                    style={
                      active && !bertema
                        ? { background: deptBadge.color, color: '#ffffff' }
                        : undefined
                    }
                  >
                    {item.initial}
                  </span>
                )}
                <span
                  className={styles.mobileBottomNavLabel}
                  style={active && !bertema ? { color: deptBadge.color } : undefined}
                >
                  {item.mobileLabel ?? item.label}
                </span>
              </Link>
            );
          })}
        </nav>
      )}

      {drawerOpen && (
        <>
          <button
            type="button"
            className={styles.drawerScrim}
            aria-label="Tutup menu"
            onClick={() => setDrawerOpen(false)}
          />

          <aside className={styles.drawerPanel}>
            <div className={styles.sidebarHeader}>
              <div className={styles.brandLogo} style={{ background: deptBadge.color }}>
                {deptBadge.text}
              </div>
              <div className={styles.brandText} style={{ flex: 1 }}>
                <strong>{title}</strong>
                {subtitle && <span>{subtitle}</span>}
              </div>
              <button
                type="button"
                className={styles.drawerCloseButton}
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup menu"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round">
                  <line x1="5" y1="5" x2="19" y2="19" />
                  <line x1="19" y1="5" x2="5" y2="19" />
                </svg>
              </button>
            </div>

            <nav className={styles.navigation}>
              {!adaKelompok && <span className={styles.navigationLabel}>Menu</span>}
              {renderNavItems(() => setDrawerOpen(false), false)}
            </nav>

            <div className={styles.sidebarFooter}>
              <Link href={backHref} className={styles.backLink} onClick={() => setDrawerOpen(false)}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
                <span>{backLabel}</span>
              </Link>
            </div>
          </aside>
        </>
      )}

      <div className={styles.contentArea}>
        <PageTransition>{children}</PageTransition>
      </div>
    </div>
  );
}
