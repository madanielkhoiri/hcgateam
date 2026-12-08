'use client';

// ==================================================
// FILE: frontend/src/app/hc/tugas-dinas/layout.tsx
// FUNGSI: Shell modul Form Tugas Dinas (guard akses)
// ==================================================

import { useRouter } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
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
import { CheckSquare, FileText, History, LayoutDashboard, Plane } from 'lucide-react';
import { ModuleShell, type ModuleShellMenuItem } from '@/components/module-shell/module-shell';
import {
  EVENT_APPROVAL_STD_BERUBAH,
  suratTugasApi,
  type HasilHalaman,
  type SuratTugasDinas,
} from '@/lib/surat-tugas-dinas-api';
import styles from './tugas-dinas.module.css';
// Tailwind + gaya dasar HC (sama dengan modul Deklarasi Dinas) untuk halaman STD baru.
import '../(app)/hc-globals.css';

/** Role yang menyetujui STD: grup "Approval" hanya tampil untuk mereka. */
const ROLE_PENYETUJU_STD = ['SECTION_HEAD', 'PJO'];

function menuTugasDinas(penyetuju: boolean, jumlahMenunggu: number): ModuleShellMenuItem[] {
  const menu: ModuleShellMenuItem[] = [
    { label: 'Dashboard', href: '/hc/tugas-dinas/dashboard', initial: 'DB', icon: <LayoutDashboard />, group: 'Pembuatan Surat' },
    { label: 'STD', href: '/hc/tugas-dinas/buat', initial: 'ST', icon: <FileText />, group: 'Pembuatan Surat' },
    { label: 'STD Akomodasi', mobileLabel: 'Akomodasi', href: '/hc/tugas-dinas/buat-akomodasi', initial: 'SA', icon: <Plane />, group: 'Pembuatan Surat' },
  ];
  if (penyetuju) {
    menu.push(
      { label: 'Perlu Persetujuan', mobileLabel: 'Approval', href: '/hc/tugas-dinas/approval', initial: 'PP', exact: true, icon: <CheckSquare />, group: 'Approval', count: jumlahMenunggu },
      { label: 'Riwayat Approval', mobileLabel: 'Riwayat', href: '/hc/tugas-dinas/approval/riwayat', initial: 'RA', icon: <History />, group: 'Approval' },
    );
  }
  return menu;
}

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

type KonteksTugasDinas = {
  user: PortalUser;
};

const TugasDinasContext = createContext<KonteksTugasDinas | null>(null);

export function useTugasDinas(): KonteksTugasDinas {
  const konteks = useContext(TugasDinasContext);

  if (!konteks) {
    throw new Error('useTugasDinas harus dipakai di dalam layout Tugas Dinas');
  }

  return konteks;
}

export default function LayoutTugasDinas({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<PortalUser | null>(null);
  const idTampil = useRef<number | null>(null);
  const [jumlahMenunggu, setJumlahMenunggu] = useState(0);
  const penyetuju = !!user && ROLE_PENYETUJU_STD.includes(user.role);

  // Angka "Perlu Persetujuan" di sidebar; dimuat ulang setelah approve/tolak.
  useEffect(() => {
    if (!penyetuju) return;
    let aktif = true;
    const muatJumlah = async () => {
      try {
        const hasil = await suratTugasApi.ambil<HasilHalaman<SuratTugasDinas>>('?kotak=menunggu-saya&ukuranHalaman=1');
        if (aktif) setJumlahMenunggu(hasil.total);
      } catch {
        // Angka sidebar tidak wajib; abaikan bila gagal.
      }
    };
    void muatJumlah();
    window.addEventListener(EVENT_APPROVAL_STD_BERUBAH, muatJumlah);
    return () => {
      aktif = false;
      window.removeEventListener(EVENT_APPROVAL_STD_BERUBAH, muatJumlah);
    };
  }, [penyetuju]);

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

      if (!hasAccess(sekarang, ACCESS_KEYS.HC_TUGAS_DINAS)) {
        router.replace('/hc');
        return;
      }

      if (!aktif) return;
      // Akun di browser berganti (mis. login akun lain di tab lain):
      // muat ulang halaman agar nama, menu, dan isian form tidak
      // tertinggal dari akun sebelumnya.
      if (idTampil.current !== null && idTampil.current !== sekarang.id) {
        window.location.reload();
        return;
      }
      idTampil.current = sekarang.id;
      setUser(sekarang);
    }

    void muat();

    const cekUlang = (e: StorageEvent) => {
      if (e.key === null || e.key === 'hcga_access_token' || e.key === 'hcga_user') void muat();
    };
    const saatFokus = () => void muat();
    window.addEventListener('storage', cekUlang);
    window.addEventListener('focus', saatFokus);

    return () => {
      aktif = false;
      window.removeEventListener('storage', cekUlang);
      window.removeEventListener('focus', saatFokus);
    };
  }, [router]);

  if (!user) {
    return (
      <main className={styles.memuat}>Memuat modul Surat Tugas Dinas...</main>
    );
  }

  return (
    <TugasDinasContext.Provider value={{ user }}>
      <ModuleShell
        title="Surat Tugas Dinas"
        subtitle="Human Capital"
        deptBadge={{ text: 'HC', color: '#2f6fd6', soft: '#2a3f60' }}
        menuItems={menuTugasDinas(penyetuju, jumlahMenunggu)}
        tone="navy"
        backHref="/hc"
        backLabel="Kembali ke HC"
      >
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-6">{children}</main>
      </ModuleShell>
    </TugasDinasContext.Provider>
  );
}
