'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ChevronRight,
  Database,
  FileText,
  FileX2,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  KeyRound,
  LifeBuoy,
  LogOut,
  Mail,
  MessageSquareText,
  Plane,
  Scale,
  ScrollText,
  UserCog,
  UsersRound,
  UserCircle2,
  Video,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ACCESS_KEYS,
  clearSession,
  formatRole,
  getAccessToken,
  getStoredUser,
  hasAccess,
  type PortalUser,
  saveStoredUser,
} from '@/lib/access-control';
import { MenuTree, type MenuTreeNode } from '@/components/menu-tree/menu-tree';
import { ambilRingkasanApproval, type RingkasanApproval } from '@/lib/approval-summary-api';
import { mcuApi, type RingkasanMcu } from '@/lib/mcu-api';
import styles from './hc.module.css';
import { AkunSayaDialog, type TabAkun } from '@/components/profile-menu/akun-saya-dialog';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

/** Total item yang perlu ditindaklanjuti di MCU, dari ringkasan yang sama dipakai halaman /hc/mcu sendiri. */
function totalPendingMcu(r: RingkasanMcu | null): number | undefined {
  if (!r) return undefined;
  return (
    r.reminderJatuhTempo +
    r.jadwalDraft +
    r.suratMenungguKirim +
    r.hasilMenungguReview +
    r.rekomendasiBelumDiteruskan +
    r.followUpTerlambat +
    r.induksiMenunggu
  );
}

function buatHcTree(approval: RingkasanApproval | null, mcuRingkasan: RingkasanMcu | null): MenuTreeNode[] {
  return [
  {
    key: 'HC_KARYAWAN',
    title: 'Database Karyawan',
    description: 'Master data seluruh karyawan.',
    icon: Database,
    accessKey: ACCESS_KEYS.HC_KARYAWAN,
    accent: '#0a7f8c',
    soft: '#e2f5f7',
    children: [
      {
        key: 'HC_KARYAWAN_DATA',
        title: 'Database Karyawan',
        description:
          'Master data seluruh karyawan (NIK, departemen, jabatan, status kerja) - dipakai bersama card HC lain.',
        status: 'Tersedia',
        href: '/hc/karyawan',
        icon: Database,
        accessKey: ACCESS_KEYS.HC_KARYAWAN,
        accent: '#0a7f8c',
        soft: '#e2f5f7',
      },
    ],
  },
  {
    key: 'HC_IR',
    title: 'PORTAL IR',
    description: 'Industrial Relations.',
    icon: Scale,
    accessKey: ACCESS_KEYS.HC_IR,
    accent: '#0783a8',
    soft: '#e5f7fb',
    children: [
      {
        key: 'HC_IR_DOKUMEN',
        title: 'Upload Dokumen',
        description:
          'Dokumen SK, IM, dan FORM. Admin/Admin HC/Section Head mengunggah, akun lain melihat & mengunduh.',
        status: 'Tersedia',
        href: '/hc/ir/dokumen',
        icon: Database,
        accessKey: ACCESS_KEYS.HC_IR,
        accent: '#0783a8',
        soft: '#e5f7fb',
      },
      {
        key: 'HC_IR_ASPIRASI',
        title: 'Aspirasi Karyawan',
        description:
          'Pertanyaan pilihan ganda/essay disusun Admin HC; karyawan menjawab, jawaban tercatat nama & NRP.',
        status: 'Tersedia',
        href: '/hc/ir/aspirasi',
        icon: MessageSquareText,
        accessKey: ACCESS_KEYS.HC_IR,
        accent: '#0783a8',
        soft: '#e5f7fb',
      },
      {
        key: 'HC_IR_COURSE',
        title: 'IR Course',
        description:
          'Video pelatihan diunggah Admin HC lengkap judulnya; status tontonan tiap akun tercatat.',
        status: 'Tersedia',
        href: '/hc/ir/course',
        icon: Video,
        accessKey: ACCESS_KEYS.HC_IR,
        accent: '#0783a8',
        soft: '#e5f7fb',
      },
    ],
  },
  {
    key: 'HC_RND',
    title: 'R & D',
    description: 'Research & Development.',
    icon: HeartHandshake,
    accessKey: ACCESS_KEYS.HC_RND,
    accent: '#d97706',
    soft: '#fff2df',
    children: [
      {
        key: 'HC_TUGAS_DINAS',
        title: 'Surat Tugas Dinas',
        description:
          'Buat Surat Tugas Dinas otomatis jadi PDF, disetujui Section Head dan ditandatangani manual oleh PJO.',
        status: 'Tersedia',
        href: '/hc/tugas-dinas',
        icon: Plane,
        accessKey: ACCESS_KEYS.HC_TUGAS_DINAS,
        accent: '#d97706',
        soft: '#fff2df',
        pendingCount: approval?.suratTugasDinas,
      },
      {
        key: 'HC_DEKLARASI',
        title: 'Deklarasi Dinas',
        description:
          'Aplikasi pengelolaan deklarasi perjalanan dinas dan uang operasional.',
        status: 'Tersedia',
        href: '/hc/deklarasi-dinas',
        icon: FileText,
        accessKey: ACCESS_KEYS.HC_DEKLARASI,
        accent: '#d97706',
        soft: '#fff2df',
        pendingCount: approval
          ? approval.deklarasiPengajuan + approval.deklarasiNota + approval.deklarasiSaldo
          : undefined,
      },
      {
        key: 'HC_ANAK_MAGANG',
        title: 'Database Anak Magang',
        description:
          'Master data mahasiswa magang, dipakai bersama Surat Balasan & Surat Penolakan Magang.',
        status: 'Tersedia',
        href: '/hc/anak-magang',
        icon: GraduationCap,
        accessKey: ACCESS_KEYS.HC_ANAK_MAGANG,
        accent: '#d97706',
        soft: '#fff2df',
      },
      {
        key: 'HC_SURAT_BALASAN_MAGANG',
        title: 'Surat Balasan Magang',
        description:
          'Surat persetujuan permohonan magang industri otomatis jadi PDF.',
        status: 'Tersedia',
        href: '/hc/surat-balasan-magang',
        icon: Mail,
        accessKey: ACCESS_KEYS.HC_SURAT_BALASAN_MAGANG,
        accent: '#d97706',
        soft: '#fff2df',
      },
      {
        key: 'HC_SURAT_PENOLAKAN_MAGANG',
        title: 'Surat Penolakan Magang',
        description:
          'Surat penolakan permohonan magang industri otomatis jadi PDF.',
        status: 'Tersedia',
        href: '/hc/surat-penolakan-magang',
        icon: FileX2,
        accessKey: ACCESS_KEYS.HC_SURAT_PENOLAKAN_MAGANG,
        accent: '#d97706',
        soft: '#fff2df',
      },
    ],
  },
  {
    key: 'HC_COMBEN',
    title: 'Comben & Benefit',
    description: 'Compensation & Benefit.',
    icon: Wallet,
    accessKey: ACCESS_KEYS.HC_COMBEN,
    accent: '#07984c',
    soft: '#e4f7ec',
    children: [
      {
        key: 'HC_MCU',
        title: 'MCU Periodik',
        description:
          'Monitoring Medical Check Up periodik: jadwal, hasil, rekomendasi FIT/Follow Up, sampai induksi ulang.',
        status: 'Tersedia',
        href: '/hc/mcu',
        icon: HeartPulse,
        accessKey: ACCESS_KEYS.HC_MCU,
        accent: '#07984c',
        soft: '#e4f7ec',
        pendingCount: totalPendingMcu(mcuRingkasan),
      },
      {
        key: 'HC_HELPDESK',
        title: 'Helpdesk Center',
        description:
          'Pelaporan kendala, tiket, dan riwayat penyelesaian oleh Admin/Admin HC.',
        status: 'Tersedia',
        href: '/hc/helpdesk',
        icon: LifeBuoy,
        accessKey: ACCESS_KEYS.HC_HELPDESK,
        accent: '#c2410c',
        soft: '#ffeee4',
      },
      {
        key: 'HC_KWITANSI_OBAT',
        title: 'Kwitansi Obat',
        description: 'Input status kwitansi obat dan kirim notifikasi WhatsApp karyawan.',
        status: 'Tersedia',
        href: '/hc/kwitansi-obat',
        icon: FileText,
        accessKey: ACCESS_KEYS.HC_KWITANSI_OBAT,
        accent: '#07984c',
        soft: '#e4f7ec',
      },
    ],
  },
  ];
}

export default function HcPage() {
  const router = useRouter();
  const [profilTerbuka, setProfilTerbuka] = useState(false);
  const [dialogAkun, setDialogAkun] = useState<TabAkun | null>(null);
  const [user, setUser] = useState<PortalUser | null>(null);
  const [approval, setApproval] = useState<RingkasanApproval | null>(null);
  const [mcuRingkasan, setMcuRingkasan] = useState<RingkasanMcu | null>(null);

  useEffect(() => {
    void ambilRingkasanApproval().then(setApproval);
  }, []);

  // Ringkasan MCU hanya untuk akun yang punya akses MCU - tanpa akses,
  // server menolak (403) dan memunculkan error merah di console.
  const bolehMcu = hasAccess(user, ACCESS_KEYS.HC_MCU);
  useEffect(() => {
    if (!bolehMcu) return;
    mcuApi.ambil<RingkasanMcu>('/ringkasan').then(setMcuRingkasan).catch(() => setMcuRingkasan(null));
  }, [bolehMcu]);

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

      if (!hasAccess(current, ACCESS_KEYS.HC)) {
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

  const hcTree = useMemo(() => buatHcTree(approval, mcuRingkasan), [approval, mcuRingkasan]);

  if (!user) {
    return <main className={styles.page}>Memuat pilihan HC...</main>;
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/dashboard" className={styles.brand}>
          <span className={styles.brandLogo}>
            <img src="/logos/hcga-connect.png" alt="HCGA Connect" />
          </span>
        </Link>

        <div className={styles.profile} onClick={() => setProfilTerbuka((terbuka) => !terbuka)} role="button" tabIndex={0}>
          <span className={styles.profileIcon}>
            <UsersRound size={22} />
          </span>
          <div>
            <strong>{user.name}</strong>
            <span>{formatRole(user.role)}</span>
          </div>
          <ChevronRight size={18} className={profilTerbuka ? styles.profileArrowOpen : styles.profileArrow} />
          {profilTerbuka && (
            <span className={styles.profileDropdown}>
              <span className={styles.profileDropdownHeader}><span className={styles.profileDropdownAvatar}><UsersRound size={22}/></span><span><b>{user.name}</b><small>{user.jabatan || formatRole(user.role)}</small></span></span>
              <span className={styles.profileDivider} />
              <button type="button" onClick={(event) => { event.stopPropagation(); setProfilTerbuka(false); setDialogAkun('profil'); }}><UserCog size={18}/><span><b>Akun Saya</b><small>Nama, username, email, nomor telepon</small></span></button>
              {(user.role === 'ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'SECTION_HEAD') && <Link href="/admin/manajemen-akun" onClick={() => setProfilTerbuka(false)}><UsersRound size={18}/><span><b>Manajemen Akun</b><small>Atur role dan akses menu akun</small></span></Link>}
              {(user.role === 'ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'SECTION_HEAD') && <Link href="/admin/audit-log" onClick={() => setProfilTerbuka(false)}><ScrollText size={18}/><span><b>Audit Log</b><small>Riwayat siapa mengubah apa</small></span></Link>}
              <button type="button" onClick={(event) => { event.stopPropagation(); setProfilTerbuka(false); setDialogAkun('password'); }}><KeyRound size={18}/><span><b>Ubah Password</b><small>Perbarui keamanan akun</small></span></button>
              <span className={styles.profileDivider} />
              <button type="button" onClick={() => { clearSession(); router.replace('/'); }}><LogOut size={18}/><span><b>Keluar</b><small>Kembali ke halaman login</small></span></button>
            </span>
          )}
          {dialogAkun && (
            <AkunSayaDialog
              tabAwal={dialogAkun}
              onTutup={() => setDialogAkun(null)}
              onTersimpan={(baru) => setUser((lama) => (lama ? { ...lama, ...baru } : baru))}
            />
          )}
        </div>
      </header>

      <section className={styles.main}>
        <div className={styles.container}>
          <Link href="/dashboard" className={styles.backButton}>
            <ArrowLeft size={18} />
            Kembali ke Dashboard
          </Link>

          <div className={styles.titleSection}>
            <span className={styles.gaIcon}>
              <UserCircle2 size={31} />
            </span>
            <div>
              <h1>HC (Human Capital)</h1>
              <p>Pilih layanan dan pengelolaan data Human Capital.</p>
            </div>
          </div>

          <MenuTree nodes={hcTree} bolehLihat={bolehLihat} />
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


