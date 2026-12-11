'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/dashboard/page.tsx
// FUNGSI: Dashboard modul MCU - halaman pertama begitu masuk sidebar
// MCU. Statistik + grafik pakai komponen reusable (StatCardRow,
// AnimatedLineChart, SimplePieChart) - pola yang sama dipakai di semua
// modul lain yang baru dapat sidebar+dashboard.
// ==================================================

import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BellRing,
  CircleCheck,
  LayoutDashboard,
  PieChart,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { KartuStat, Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import RekapPenyakit from '@/components/mcu/rekap-penyakit';
import { mcuApi, type RingkasanMcu, type TrenDashboardMcu } from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

const NAMA_BULAN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export default function DashboardMcuPage() {
  const router = useRouter();
  const { user } = useMcu();
  const adminDashboard = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
  const [ringkasan, setRingkasan] = useState<RingkasanMcu | null>(null);
  const [tren, setTren] = useState<TrenDashboardMcu | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [memuat, setMemuat] = useState(true);

  useEffect(() => {
    if (!adminDashboard) {
      router.replace('/hc/mcu');
      return;
    }

    let aktif = true;

    Promise.all([
      mcuApi.ambil<RingkasanMcu>('/ringkasan'),
      mcuApi.ambil<TrenDashboardMcu>('/dashboard/tren'),
    ])
      .then(([dataRingkasan, dataTren]) => {
        if (aktif) {
          setRingkasan(dataRingkasan);
          setTren(dataTren);
        }
      })
      .catch((error: Error) => {
        if (aktif) {
          setGalat(error.message);
        }
      })
      .finally(() => {
        if (aktif) {
          setMemuat(false);
        }
      });

    return () => {
      aktif = false;
    };
  }, [adminDashboard, router]);

  const totalTahunIni = tren?.trenBulanan.reduce((jumlah, item) => jumlah + item.total, 0) ?? 0;
  const maksBulan = Math.max(1, ...(tren?.trenBulanan.map((item) => item.total) ?? [0]));
  const bulanIni = new Date().getMonth() + 1;

  const fit = tren?.statusRekomendasi.fit ?? 0;
  const fu = tren?.statusRekomendasi.followUp ?? 0;
  const unfit = tren?.statusRekomendasi.unfit ?? 0;
  const totalRekom = fit + fu + unfit;
  const potongan = [
    { label: 'FIT', nilai: fit, warna: '#0f8f5f' },
    { label: 'Follow Up', nilai: fu, warna: '#e3b008' },
    { label: 'UNFIT', nilai: unfit, warna: '#dc2f26' },
  ];
  const keliling = 2 * Math.PI * 60;
  let geser = 0;

  const tugas = ringkasan
    ? [
        { angka: ringkasan.reminderJatuhTempo, judul: 'Karyawan perlu dijadwalkan', ket: 'MCU sudah jatuh tempo, belum ada jadwal', latar: '#fde4e2', warna: '#a8231b', href: '/hc/mcu/jadwal' },
        { angka: ringkasan.suratMenungguKirim, judul: 'Surat pengantar belum dikirim', ket: 'Masih draft', latar: '#fdf3d0', warna: '#7a5b00', href: '/hc/mcu/surat-pengantar' },
        { angka: ringkasan.hasilMenungguReview, judul: 'Menunggu review Dokter', ket: 'Hasil MCU sudah diupload', latar: '#e2ecfd', warna: '#1f4f99', href: '/hc/mcu/rekomendasi' },
        { angka: ringkasan.followUpTerlambat, judul: 'Follow Up terlambat', ket: 'Lewat rentang Dokter', latar: '#fde4e2', warna: '#a8231b', href: '/hc/mcu/follow-up' },
        { angka: ringkasan.induksiMenunggu, judul: 'Induksi menunggu SHE', ket: 'Diajukan / ditolak, perlu tindak lanjut', latar: '#efe7fb', warna: '#5b2d99', href: '/hc/mcu/induksi-ulang' },
      ]
    : [];

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc">HC</Link>
        <span>/</span>
        <strong>Dashboard MCU</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <LayoutDashboard size={26} />
          </span>

          <div>
            <h1>Dashboard MCU</h1>
            <p>
              Kondisi MCU karyawan per{' '}
              {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date())}.
            </p>
          </div>
        </div>
        {tren ? <span className={styles.pil + ' ' + styles.pil_navy}>Tahun {tren.tahun}</span> : null}
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      {memuat ? (
        <Memuat teks="Memuat dashboard MCU..." />
      ) : (
        <>
          {ringkasan && tren ? (
            <div className={styles.statGrid}>
              <KartuStat ikon={<Users />} nilai={ringkasan.karyawanAktif} label="Karyawan aktif" warna="navy" />
              <KartuStat
                ikon={<Activity />}
                nilai={totalTahunIni}
                label="MCU tahun ini"
                warna="biru"
              />
              <KartuStat ikon={<CircleCheck />} nilai={fit} label="FIT" warna="hijau" />
              <KartuStat ikon={<RefreshCw />} nilai={ringkasan.followUpBerjalan} label="Follow Up aktif" warna="kuning" />
              <KartuStat
                ikon={<AlertTriangle />}
                nilai={ringkasan.karyawanDirumahkan}
                label="Tidak boleh bekerja"
                warna="merah"
                penting
              />
            </div>
          ) : null}

          <div className={styles.gridDua}>
            <Panel
              judul={
                <>
                  <BarChart3 size={16} /> Pemeriksaan MCU per bulan
                </>
              }
              aksi={<small className={styles.redup}>{tren?.tahun}</small>}
            >
              <div className={styles.batang}>
                {(tren?.trenBulanan ?? []).map((item) => (
                  <div key={item.bulan}>
                    <b>{item.total}</b>
                    <i
                      className={item.bulan === bulanIni ? styles.batangKini : ''}
                      style={{ height: `${(item.total / maksBulan) * 80}%` }}
                    />
                    <span>{NAMA_BULAN[item.bulan - 1]}</span>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel
              judul={
                <>
                  <BellRing size={16} /> Perlu tindakan
                </>
              }
              aksi={<small className={styles.redup}>hari ini</small>}
            >
              {tugas.map((item) => (
                <div key={item.judul} className={styles.tugas}>
                  <span className={styles.tugasAngka} style={{ background: item.latar, color: item.warna }}>
                    {item.angka}
                  </span>
                  <div>
                    <b>{item.judul}</b>
                    <small>{item.ket}</small>
                  </div>
                  <Link href={item.href} className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}>
                    Buka <ArrowRight size={14} />
                  </Link>
                </div>
              ))}
            </Panel>
          </div>

          <div className={styles.gridDua}>
            {adminDashboard ? <RekapPenyakit /> : <div />}

            <Panel
              judul={
                <>
                  <PieChart size={16} /> Status rekomendasi
                </>
              }
              aksi={<small className={styles.redup}>{totalRekom} MCU</small>}
            >
              <div className={styles.donat}>
                <svg viewBox="0 0 170 170" role="img" aria-label="Grafik lingkaran status rekomendasi">
                  <circle cx="85" cy="85" r="60" fill="none" stroke="#eef2f6" strokeWidth="22" />
                  {totalRekom > 0
                    ? potongan.map((item) => {
                        const panjang = (item.nilai / totalRekom) * keliling;
                        const lingkaran = (
                          <circle
                            key={item.label}
                            cx="85"
                            cy="85"
                            r="60"
                            fill="none"
                            stroke={item.warna}
                            strokeWidth="22"
                            strokeDasharray={`${panjang} ${keliling - panjang}`}
                            strokeDashoffset={-geser}
                            transform="rotate(-90 85 85)"
                          />
                        );
                        geser += panjang;
                        return lingkaran;
                      })
                    : null}
                  <text x="85" y="82" textAnchor="middle" fontSize="28" fontWeight="800" fill="#1d2734">
                    {totalRekom}
                  </text>
                  <text x="85" y="102" textAnchor="middle" fontSize="12" fill="#56637a">
                    MCU
                  </text>
                </svg>
                <div className={styles.donatLegenda}>
                  {potongan.map((item) => (
                    <div key={item.label}>
                      <i className={styles.titik} style={{ background: item.warna, width: 12, height: 12 }} />
                      <span>{item.label}</span>
                      <span>
                        <b>{item.nilai}</b>{' '}
                        <small>{totalRekom ? Math.round((item.nilai / totalRekom) * 100) : 0}%</small>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
