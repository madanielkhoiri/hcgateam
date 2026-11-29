'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Boxes,
  Building2,
  Bus,
  Construction,
  FileText,
  GlassWater,
  HardHat,
  Home,
  ClipboardList,
  Scissors,
  Ticket,
  TreePine,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ACCESS_KEYS,
  clearSession,
  formatRole,
  getAccessToken,
  getStoredUser,
  hasAccess,
  isHelperGa,
  type PortalUser,
  saveStoredUser,
} from '@/lib/access-control';
import { MenuTree, type MenuTreeNode } from '@/components/menu-tree/menu-tree';
import { ProfileMenu } from '@/components/profile-menu/profile-menu';
import { ambilRingkasanApproval, type RingkasanApproval } from '@/lib/approval-summary-api';
import styles from './ga.module.css';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

const gaTree: MenuTreeNode[] = [
  {
    key: 'GA_GENERAL_AFFAIR',
    title: 'GA (General Affair)',
    description: 'Monitoring dan pengelolaan utama General Affair.',
    icon: Building2,
    accessKey: ACCESS_KEYS.GA,
    accent: '#0868f6',
    soft: '#eaf2ff',
    displayMode: 'section',
    children: [
      {
        key: 'GA_MONITORING_RKB',
        title: 'Monitoring RKB',
        description: 'Pantau RKB Project dan Maintenance lengkap dengan rincian barang serta status pengadaan.',
        status: 'Tersedia',
        href: '/ga/monitoring-rkb/dashboard',
        icon: ClipboardList,
        accessKey: ACCESS_KEYS.GA_MONITORING_RKB,
        accent: '#0868f6',
        soft: '#eaf2ff',
      },
      {
        key: 'GA_INVENTORY',
        title: 'Inventory Infras',
        description: 'Pengelolaan master barang, barang masuk, barang keluar, stok, dan pengambilan barang Inventory Infras.',
        status: '5 menu tersedia',
        href: '/ga/inventory/dashboard-inventory',
        icon: Boxes,
        accessKey: ACCESS_KEYS.GA_INVENTORY,
        accent: '#07984c',
        soft: '#e4f7ec',
      },
      {
        key: 'GA_AKTIVITAS_HARIAN',
        title: 'Aktivitas Harian',
        description: 'Pencatatan Daily Activity karyawan.',
        status: 'Tersedia',
        href: '/ga/inventory/daily-report',
        icon: FileText,
        accessKey: ACCESS_KEYS.GA_AKTIVITAS_HARIAN,
        accent: '#7a4ce0',
        soft: '#f0ebff',
      },
      {
        key: 'GA_TOOL_BORROWING',
        title: 'Peminjaman Alat',
        description: 'Peminjaman alat GA & Electric dengan inspeksi wajib, Scan QR atau NRP manual.',
        status: 'Tersedia',
        href: '/ga/peminjaman-alat/dashboard',
        icon: HardHat,
        accessKey: ACCESS_KEYS.GA_INVENTORY,
        accent: '#d97706',
        soft: '#fff2df',
      },
      {
        key: 'GA_PROJECT',
        title: 'Project',
        description: 'Dokumentasi Pre-Activity Check dan laporan Post Activity pekerjaan project.',
        status: '2 menu tersedia',
        href: '/ga/inventory/pre-activity-check',
        icon: HardHat,
        accessKey: ACCESS_KEYS.GA_PROJECT,
        accent: '#d97706',
        soft: '#fff2df',
      },
    ],
  },
  {
    key: 'GA_MESS',
    title: 'Mess',
    description: 'Monitoring penghuni dan operasional kebersihan kamar Mess.',
    icon: Home,
    accessKey: ACCESS_KEYS.GA_MESS,
    accent: '#0f766e',
    soft: '#e6f7f5',
    displayMode: 'section',
    children: [
      {
        key: 'GA_MESS_MONITORING',
        title: 'Monitoring Kamar',
        description: 'Dashboard, data penghuni, shift, status kebersihan, dan operasional Houseman dalam satu modul.',
        status: 'Tersedia',
        href: '/ga/mess/dashboard',
        icon: Building2,
        accessKey: ACCESS_KEYS.GA_MESS,
        accent: '#0f766e',
        soft: '#e6f7f5',
      },
      {
        key: 'GA_MESS_INVENTORY',
        title: 'Inventory Mess',
        description: 'Master barang, barang masuk, barang keluar, stok, dan pengambilan barang khusus Mess.',
        status: '5 menu tersedia',
        href: '/ga/inventory/mess/master-barang',
        icon: Boxes,
        accessKey: ACCESS_KEYS.GA_INVENTORY,
        accent: '#07984c',
        soft: '#e4f7ec',
      },
    ],
  },
  {
    key: 'GA_TRANSPORT_SECTION',
    title: 'Transport',
    description: 'Pengelolaan data transportasi dan kendaraan.',
    icon: Truck,
    accessKey: ACCESS_KEYS.GA_TRANSPORT_SECTION,
    accent: '#0783a8',
    soft: '#e5f7fb',
    children: [
      {
        key: 'GA_TRANSPORT',
        title: 'Sarana',
        description:
          'Pengelolaan data transportasi, bahan bakar, kilometer, dan laporan kendaraan.',
        status: 'Tersedia',
        href: '/ga/transport/dashboard',
        icon: Truck,
        accessKey: ACCESS_KEYS.GA_TRANSPORT,
        accent: '#0783a8',
        soft: '#e5f7fb',
      },
      {
        key: 'GA_TRANSPORT_TIKET',
        title: 'Tiket',
        description: 'Kelola dan kirim tiket cuti/perjalanan ke akun karyawan mana pun.',
        status: 'Tersedia',
        href: '/ga/transport/tiket',
        icon: Ticket,
        accessKey: ACCESS_KEYS.GA_TRANSPORT_TIKET,
        accent: '#7a4ce0',
        soft: '#f0ebff',
      },
      {
        key: 'GA_TRANSPORT_TRAVEL',
        title: 'Travel',
        description: 'Kelola profil Driver dan jadwal Travel seluruh karyawan.',
        status: 'Tersedia',
        href: '/ga/transport/travel',
        icon: Bus,
        accessKey: ACCESS_KEYS.GA_TRANSPORT_TRAVEL,
        accent: '#d97706',
        soft: '#fff2df',
      },
    ],
  },
  {
    key: 'GA_GENERAL_SERVICE',
    title: 'GS (General Service)',
    description: 'Housekeeping dan Packmeal.',
    icon: Construction,
    accessKey: ACCESS_KEYS.GA_GENERAL_SERVICE,
    accent: '#e86600',
    soft: '#fff0e4',
    children: [
      {
        key: 'GA_GS_HOUSEKEEPING',
        title: 'Housekeeping',
        description: 'Indoor dan Outdoor.',
        icon: Home,
        accessKey: ACCESS_KEYS.GA_GS_HOUSEKEEPING,
        accent: '#e86600',
        soft: '#fff0e4',
        children: [
          {
            key: 'GA_GS_HOUSEKEEPING_INDOOR',
            title: 'Indoor',
            description: 'Laporan kebersihan per lokasi.',
            status: 'Tersedia',
            href: '/ga/housekeeping-indoor',
            icon: Home,
            accessKey: ACCESS_KEYS.GA_GS_HOUSEKEEPING_INDOOR,
            accent: '#e86600',
            soft: '#fff0e4',
          },
          {
            key: 'GA_GS_HOUSEKEEPING_OUTDOOR',
            title: 'Outdoor',
            description: 'Potong Rumput.',
            icon: TreePine,
            accessKey: ACCESS_KEYS.GA_GS_HOUSEKEEPING_OUTDOOR,
            accent: '#0b9d4d',
            soft: '#e6f7ec',
            children: [
              {
                key: 'GA_POTONG_RUMPUT',
                title: 'Potong Rumput',
                description: 'Pencatatan kegiatan pemotongan rumput area kerja.',
                status: 'Tersedia',
                href: '/ga/inventory/potong-rumput',
                icon: Scissors,
                accessKey: ACCESS_KEYS.GA_AKTIVITAS_HARIAN,
                accent: '#0b9d4d',
                soft: '#e6f7ec',
              },
            ],
          },
        ],
      },
      {
        key: 'GA_GS_PACKMEAL',
        title: 'Packmeal',
        description: 'Catering dan Air Minum.',
        icon: UtensilsCrossed,
        accessKey: ACCESS_KEYS.GA_GS_PACKMEAL,
        accent: '#9a4fd1',
        soft: '#f5eaff',
        children: [
          {
            key: 'GA_GS_PACKMEAL_CATERING',
            title: 'Catering',
            description: 'Order Pack Meal.',
            icon: UtensilsCrossed,
            accessKey: ACCESS_KEYS.GA_GS_PACKMEAL_CATERING,
            accent: '#9a4fd1',
            soft: '#f5eaff',
            children: [
              {
                key: 'GA_ORDER_PACK_MEAL',
                title: 'Order Pack Meal',
                description:
                  'Pemesanan konsumsi tamu dengan nomor order otomatis, rincian jenis order, dan form approved.',
                status: 'CRUD tersedia',
                href: '/ga/order-pack-meal',
                icon: UtensilsCrossed,
                accessKey: ACCESS_KEYS.GA_ORDER_PACK_MEAL,
                accent: '#9a4fd1',
                soft: '#f5eaff',
              },
              {
                key: 'GA_ORDER_PACK_MEAL_MINING',
                title: 'Order Pack Meal Mining',
                description:
                  'Rekap rutin harian tambang per periode bulan, area, roster, tambahan, final order, dan penerimaan site.',
                status: 'Tersedia',
                href: '/ga/order-pack-meal-mining',
                icon: UtensilsCrossed,
                accessKey: ACCESS_KEYS.GA_ORDER_PACK_MEAL,
                accent: '#0f766e',
                soft: '#e6fffb',
              },
            ],
          },
          {
            key: 'GA_GS_PACKMEAL_AIR_MINUM',
            title: 'Air Minum',
            description: 'Belum tersedia.',
            status: 'Belum tersedia',
            icon: GlassWater,
            accessKey: ACCESS_KEYS.GA_GS_PACKMEAL_AIR_MINUM,
            accent: '#0868f6',
            soft: '#eaf2ff',
          },
        ],
      },
    ],
  },
];

export default function GaPage() {
  const router = useRouter();
  const [user, setUser] = useState<PortalUser | null>(null);
  const [approval, setApproval] = useState<RingkasanApproval | null>(null);

  useEffect(() => {
    void ambilRingkasanApproval().then(setApproval);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadUser() {
      const token = getAccessToken();
      const stored = getStoredUser();

      if (!token || !stored) {
        clearSession();
        router.replace('/login');
        return;
      }

      let current = stored;

      try {
        const response = await fetch(`${API_URL}/auth/profile`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });

        if (response.status === 401) {
          clearSession();
          router.replace('/login');
          return;
        }

        if (response.ok) {
          current = (await response.json()) as PortalUser;
          saveStoredUser(current);
        }
      } catch {
        // Gunakan data login terakhir saat backend sementara tidak terjangkau.
      }

      if (!hasAccess(current, ACCESS_KEYS.GA)) {
        router.replace('/dashboard');
        return;
      }

      if (active) {
        setUser(current);
      }
    }

    void loadUser();

    return () => {
      active = false;
    };
  }, [router]);

  const bolehLihat = useMemo(
    () => (accessKey: string) => hasAccess(user, accessKey),
    [user],
  );

  // Admin Departemen hanya mengelola order pack meal umum. Modul mining dan
  // rekap bulanannya khusus tim GA yang mengelola operasional tambang.
  const menuGa = useMemo(() => {
    const bolehAksesMining = ['ADMIN', 'SUPER_ADMIN', 'SECTION_HEAD'].includes(user?.role ?? '');
    const sembunyikan = new Set([
      'GA_ORDER_PACK_MEAL_MINING',
      'GA_ORDER_PACK_MEAL_MINING_MONTHLY',
    ]);
    // Helper GA hanya melihat Aktivitas Harian dan Peminjaman Alat.
    const helper = isHelperGa(user);
    const menuHelper = new Set(['GA_GENERAL_AFFAIR', 'GA_AKTIVITAS_HARIAN', 'GA_TOOL_BORROWING']);
    const filterNode = (node: MenuTreeNode): MenuTreeNode | null => {
      if (helper && !menuHelper.has(node.key)) return null;
      if (helper && node.key === 'GA_TOOL_BORROWING') {
        return { ...node, accessKey: ACCESS_KEYS.GA, href: '/ga/peminjaman-alat/pinjam', description: 'Pinjam alat GA & Electric, lalu kembalikan lewat menu Pengembalian.' };
      }
      if (!bolehAksesMining && sembunyikan.has(node.key)) return null;
      const children = node.children?.map(filterNode).filter((item): item is MenuTreeNode => item !== null);
      return children ? { ...node, children } : node;
    };
    const denganBadge = (node: MenuTreeNode): MenuTreeNode => ({
      ...node,
      pendingCount: node.key === 'GA_AKTIVITAS_HARIAN' ? approval?.dailyActivities : node.pendingCount,
      children: node.children?.map(denganBadge),
    });
    return gaTree.map(filterNode).filter((item): item is MenuTreeNode => item !== null).map(denganBadge);
  }, [user, approval]);

  if (!user) {
    return <main className={styles.page}>Memuat pilihan GA...</main>;
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/dashboard" className={styles.brand}>
          <span className={styles.brandLogo}>
            <img src="/logos/hcga-connect.png" alt="HCGA Connect" />
          </span>
        </Link>

        <ProfileMenu user={user} />
      </header>

      <section className={styles.main}>
        <div className={styles.container}>
          <Link href="/dashboard" className={styles.backButton}>
            <ArrowLeft size={18} />
            Kembali ke Dashboard
          </Link>

          <div className={styles.titleSection}>
            <span className={styles.gaIcon}>
              <Building2 size={31} />
            </span>
            <div>
              <h1>GA (General Affair)</h1>
              <p>Pilih layanan dan pengelolaan data General Affair.</p>
            </div>
          </div>

          <MenuTree nodes={menuGa} bolehLihat={bolehLihat} />
        </div>
      </section>

      <footer className={styles.footer}>
        <span>© 2026 HCGA CONNECT. Semua hak dilindungi.</span>
        <span>|</span>
        <span>Portal Internal</span>
        <span>|</span>
        <span>v1.0.0</span>
      </footer>
    </main>
  );
}


