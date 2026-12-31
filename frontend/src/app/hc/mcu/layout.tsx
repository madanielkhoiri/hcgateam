'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/layout.tsx
// FUNGSI: Shell modul MCU Periodik (guard akses + peran)
// ==================================================

import {
  Activity,
  ListOrdered,
  Bell,
  UserCog,
  CalendarDays,
  ClipboardCheck,
  FileCheck2,
  FileLock2,
  FileText,
  FolderOpen,
  GraduationCap,
  History,
  Hospital,
  LayoutDashboard,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  ACCESS_KEYS,
  clearSession,
  getAccessToken,
  getStoredUser,
  hasAccess,
  saveStoredUser,
  type PortalUser,
} from '@/lib/access-control';
import { mcuApi, type PeranMcu, type PeranSaya } from '@/lib/mcu-api';
import { ModuleShell, type ModuleShellMenuItem } from '@/components/module-shell/module-shell';
import styles from './mcu.module.css';

type ItemMenuMcu = ModuleShellMenuItem & {
  peran: PeranMcu[];
  khususAdmin?: boolean;
  /** Hanya untuk akun ber-role portal KLINIK (bukan admin yang memegang semua peran). */
  khususKlinik?: boolean;
  /** Menu data MCU pribadi: juga tampil untuk SHE yang tertaut ke data karyawan. */
  pribadi?: boolean;
};

// SHE hanya role kerja - orangnya tetap karyawan yang ikut MCU. Bila akunnya
// tertaut ke data karyawan, menu pribadi tampil sebagai "... Saya" dan
// server membatasi datanya ke milik sendiri (McuAksesService.hanyaMilikSendiri).
const PERAN_PUNYA_MCU_PRIBADI: PeranMcu[] = ['SHE'];

// Peran yang boleh lihat tiap menu — dicocokkan ke pengecekan role sungguhan
// di backend (McuAksesService.wajibPeran per endpoint), BUKAN sekadar
// dugaan UI. Karyawan cuma dapat menu yang datanya sudah di-scope ke
// miliknya sendiri sisi server (Jadwal, Follow Up, Notifikasi) atau punya
// tampilan ringkas khusus (Rekomendasi -> /rekomendasi/saya, Hasil MCU ->
// /hasil/saya). Menu murni administratif (Surat Pengantar, Klinik, dst)
// tetap disembunyikan karena endpoint-nya memang menolak role Karyawan.
// Urutan mengikuti alur MCU: pantau -> jadwal -> surat -> hasil -> rekomendasi
// -> follow up -> induksi ulang, lalu arsip/laporan. Master data (Karyawan,
// Klinik) dipisah di bawah dengan pembatas kelompok.
const MENU_MCU: ItemMenuMcu[] = [
  { label: 'Dashboard', href: '/hc/mcu/dashboard', initial: 'DB', icon: <LayoutDashboard size={18} />, peran: ['HC'], khususAdmin: true },
  { label: 'Monitoring', href: '/hc/mcu/pantauan', initial: 'MO', icon: <Activity size={18} />, peran: ['HC'] },
  { label: 'Tidak Boleh Bekerja', href: '/hc/mcu/tidak-boleh-bekerja', initial: 'TB', icon: <ShieldAlert size={18} />, peran: ['HC', 'SHE', 'ADMIN_DEPT'] },
  { label: 'Jadwal', href: '/hc/mcu/jadwal', initial: 'JD', icon: <CalendarDays size={18} />, peran: ['HC', 'ADMIN_DEPT', 'KARYAWAN'], pribadi: true },
  { label: 'Upload SIM & JMO', href: '/hc/mcu/dokumen-saya', initial: 'SIM', icon: <FileText size={18} />, peran: ['KARYAWAN', 'ADMIN_DEPT'], pribadi: true },
  { label: 'Surat Pengantar', href: '/hc/mcu/surat-pengantar', initial: 'SP', icon: <FileText size={18} />, peran: ['HC'] },
  // Akun Klinik: hanya lihat & unduh surat yang ditujukan ke kliniknya.
  { label: 'Surat Pengantar', href: '/hc/mcu/surat-klinik', initial: 'SP', icon: <FileText size={18} />, peran: ['KLINIK'], khususKlinik: true },
  { label: 'Antrean MCU', href: '/hc/mcu/antrean-klinik', initial: 'AN', icon: <ListOrdered size={18} />, peran: ['KLINIK'], khususKlinik: true },
  { label: 'Hasil MCU', href: '/hc/mcu/hasil', initial: 'HM', icon: <FileCheck2 size={18} />, peran: ['HC', 'DOKTER', 'KLINIK', 'KARYAWAN'], pribadi: true },
  { label: 'Rekomendasi', href: '/hc/mcu/rekomendasi', initial: 'RK', icon: <ClipboardCheck size={18} />, peran: ['HC', 'DOKTER', 'KARYAWAN'], pribadi: true },
  // Admin Dept mengajukan tanggal & klinik FU dalam rentang dari Dokter.
  { label: 'Follow Up', href: '/hc/mcu/follow-up', initial: 'FU', icon: <RefreshCw size={18} />, peran: ['HC', 'DOKTER', 'ADMIN_DEPT', 'KARYAWAN', 'KLINIK'], pribadi: true },
  { label: 'Induksi Ulang', href: '/hc/mcu/induksi-ulang', initial: 'IU', icon: <GraduationCap size={18} />, peran: ['HC', 'SHE', 'ADMIN_DEPT'] },
  // Satu karyawan, seluruh siklus: jadwal -> hasil -> rekomendasi -> FU -> induksi.
  { label: 'Riwayat Karyawan', href: '/hc/mcu/riwayat', initial: 'RW', icon: <FolderOpen size={18} />, peran: ['HC', 'DOKTER', 'SHE', 'ADMIN_DEPT'] },
  { label: 'History', href: '/hc/mcu/history', initial: 'HS', icon: <History size={18} />, peran: ['HC'] },
  { label: 'Notifikasi', href: '/hc/mcu/notifikasi', initial: 'NT', icon: <Bell size={18} />, peran: ['HC'] },
  { label: 'PIC MCU', href: '/hc/mcu/pic-mcu', initial: 'PIC', icon: <UserCog size={18} />, peran: ['HC'] },
  { label: 'Log Akses File', href: '/hc/mcu/log-akses', initial: 'LA', icon: <FileLock2 size={18} />, peran: ['HC', 'DOKTER'] },
  { label: 'Karyawan', href: '/hc/mcu/karyawan', initial: 'KR', icon: <Users size={18} />, peran: ['HC', 'ADMIN_DEPT'], group: 'Master Data' },
  { label: 'Petugas Induksi', href: '/hc/mcu/petugas-induksi', initial: 'PI', icon: <Users size={18} />, peran: ['HC'], group: 'Master Data' },
  { label: 'Klinik', href: '/hc/mcu/klinik', initial: 'KL', icon: <Hospital size={18} />, peran: ['HC'], group: 'Master Data' },
];

function menuUntukPeran(
  peran: PeranMcu[],
  rolePortal: string,
  adaDataKaryawan = false,
  hakInduksi?: PeranSaya['hakInduksi'],
): ModuleShellMenuItem[] {
  const adminDashboard = rolePortal === 'ADMIN' || rolePortal === 'SUPER_ADMIN';
  const mcuPribadi =
    adaDataKaryawan && peran.some((p) => PERAN_PUNYA_MCU_PRIBADI.includes(p));
  const menu = MENU_MCU.flatMap((item) => {
    if (item.khususAdmin && !adminDashboard) return [];
    if (item.khususKlinik && rolePortal !== 'KLINIK') return [];
    if (item.href === '/hc/mcu/induksi-ulang' && (hakInduksi?.bisaJadwalkan || hakInduksi?.bisaUnggahBerkas || hakInduksi?.bisaMemutus)) return [item];
    if (item.peran.some((p) => peran.includes(p))) return [item];
    if (item.pribadi && mcuPribadi) return [{ ...item, label: `${item.label} Saya` }];
    return [];
  });
  const perluMenuPribadiAdminDept =
    adaDataKaryawan && peran.includes('ADMIN_DEPT') && !adminDashboard && rolePortal !== 'HC';
  return perluMenuPribadiAdminDept
    ? [...menu, { label: 'MCU Saya', href: '/hc/mcu/saya', initial: 'MS', icon: <Users size={18} />, exact: true, group: 'Akun Saya' }]
    : menu;
}

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

// ==================================================
// KONTEKS PERAN
// Dipakai halaman anak untuk menyembunyikan aksi
// yang bukan wewenang akun tersebut.
// ==================================================

type KonteksMcu = {
  user: PortalUser;
  peran: PeranMcu[];
  punyaPeran: (...peran: PeranMcu[]) => boolean;
  profil: PeranSaya | null;
};

const McuContext = createContext<KonteksMcu | null>(null);

export function useMcu(): KonteksMcu {
  const konteks = useContext(McuContext);

  if (!konteks) {
    throw new Error('useMcu harus dipakai di dalam layout MCU');
  }

  return konteks;
}

export default function LayoutMcu({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<PortalUser | null>(null);
  const [profil, setProfil] = useState<PeranSaya | null>(null);

  useEffect(() => {
    let aktif = true;

    async function muat() {
      const token = getAccessToken();
      const tersimpan = getStoredUser();

      if (!token || !tersimpan) {
        clearSession();
        router.replace('/login');
        return;
      }

      let sekarang = tersimpan;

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
          sekarang = (await response.json()) as PortalUser;
          saveStoredUser(sekarang);
        }
      } catch {
        // Pakai sesi terakhir bila backend sementara tidak terjangkau.
      }

      if (!hasAccess(sekarang, ACCESS_KEYS.HC_MCU)) {
        router.replace('/hc');
        return;
      }

      let peranMcu: PeranSaya | null = null;

      try {
        peranMcu = await mcuApi.ambil<PeranSaya>('/peran/saya');
      } catch {
        // Peran MCU belum diset - UI tampil mode baca saja.
      }

      if (aktif) {
        setUser(sekarang);
        setProfil(peranMcu);
      }
    }

    void muat();

    return () => {
      aktif = false;
    };
  }, [router]);

  const pathname = usePathname();

  // Penjaga URL langsung: halaman menu yang bukan hak peran akun ini
  // (mis. Dokter membuka /hc/mcu/pantauan) diarahkan ke halaman utama
  // perannya, alih-alih tampil kosong dengan error 403 dari server.
  useEffect(() => {
    if (!user || !profil || profil.peran.length === 0) return;
    const item = MENU_MCU.find((menu) => pathname === menu.href || pathname.startsWith(`${menu.href}/`));
    if (!item) return;
    const diizinkan = menuUntukPeran(profil.peran, user.role, Boolean(profil.karyawan), profil.hakInduksi).some((menu) => menu.href === item.href);
    if (!diizinkan) router.replace('/hc/mcu');
  }, [pathname, profil, user, router]);

  if (!user) {
    return <main className={styles.memuat}>Memuat modul MCU Periodik...</main>;
  }

  const peran = profil?.peran ?? [];
  const menuMcu = menuUntukPeran(peran, user.role, Boolean(profil?.karyawan), profil?.hakInduksi);

  const konteks: KonteksMcu = {
    user,
    peran,
    profil,
    punyaPeran: (...diminta: PeranMcu[]) =>
      diminta.some((item) => peran.includes(item)),
  };

  return (
    <McuContext.Provider value={konteks}>
      <ModuleShell
        title="MCU"
        subtitle="Human Capital"
        deptBadge={{ text: 'HC', color: '#45566b', soft: '#3a4859' }}
        tone="slate"
        menuItems={menuMcu}
        backHref="/hc"
        backLabel="Kembali ke HC"
      >
        <main className={styles.body}>
          <div className={styles.peranList}>
            {profil?.labelPeran.length ? (
              profil.labelPeran.map((label) => (
                <span key={label} className={styles.peranChip}>
                  {label}
                </span>
              ))
            ) : (
              <span className={styles.peranChip}>Peran MCU belum diset</span>
            )}
          </div>

          {children}
        </main>
      </ModuleShell>
    </McuContext.Provider>
  );
}
