'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/dashboard/page.tsx
// FUNGSI: Dashboard modul MCU - halaman pertama begitu masuk sidebar
// MCU. Statistik + grafik pakai komponen reusable (StatCardRow,
// AnimatedLineChart, SimplePieChart) - pola yang sama dipakai di semua
// modul lain yang baru dapat sidebar+dashboard.
// ==================================================

import Link from 'next/link';
import { HeartPulse } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Memuat, Pesan } from '@/components/mcu/mcu-ui';
import { StatCardRow, type StatCard } from '@/components/module-shell/stat-card-row';
import AnimatedLineChart from '@/components/dashboard-charts/animated-line-chart';
import SimplePieChart from '@/components/dashboard-charts/simple-pie-chart';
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

  const statCards: StatCard[] = ringkasan
    ? [
        {
          label: 'Karyawan Aktif',
          value: ringkasan.karyawanAktif,
          initial: 'KA',
          iconBg: '#eaf2ff',
          iconColor: '#0868f6',
        },
        {
          label: 'Jatuh Tempo MCU',
          value: ringkasan.reminderJatuhTempo,
          trend: ringkasan.reminderJatuhTempo > 0 ? 'Perlu dijadwalkan' : undefined,
          trendColor: '#b02031',
          initial: 'JT',
          iconBg: '#fff0f3',
          iconColor: '#b02031',
        },
        {
          label: 'Menunggu Review Dokter',
          value: ringkasan.hasilMenungguReview,
          initial: 'MR',
          iconBg: '#fff4d2',
          iconColor: '#946200',
        },
        {
          label: 'Follow Up Lewat Batas',
          value: ringkasan.followUpTerlambat,
          trend: ringkasan.followUpTerlambat > 0 ? 'Perlu ditindaklanjuti' : undefined,
          trendColor: '#b02031',
          initial: 'FU',
          iconBg: '#fff0f3',
          iconColor: '#b02031',
        },
      ]
    : [];

  const dataTrenChart =
    tren?.trenBulanan.map((item) => ({
      label: NAMA_BULAN[item.bulan - 1],
      value: item.total,
    })) ?? [];

  const dataStatus = tren
    ? [
        { label: 'FIT', value: tren.statusRekomendasi.fit, color: '#079669' },
        { label: 'Follow Up', value: tren.statusRekomendasi.followUp, color: '#f17c16' },
        { label: 'UNFIT', value: tren.statusRekomendasi.unfit ?? 0, color: '#b42318' },
      ]
    : [];

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc">HC</Link>
        <span>/</span>
        <strong>MCU Periodik</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <HeartPulse size={28} />
          </span>

          <div>
            <h1>Digitalisasi Monitoring MCU Periodik</h1>
            <p>
              Alur lengkap dari reminder H-3 bulan, penjadwalan, pelaksanaan di
              klinik, review Dokter, Follow Up sampai FIT, hingga pendaftaran
              ulang Induksi K3.
            </p>
          </div>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      {memuat ? (
        <Memuat teks="Memuat dashboard MCU..." />
      ) : (
        <>
          <StatCardRow cards={statCards} />

          <div className="dashboard-chart-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1.7fr) minmax(0, 1fr)',
              gap: 16,
              margin: '20px 0',
              alignItems: 'start',
            }}
          >
            <AnimatedLineChart
              title="Tren Pemeriksaan MCU per Bulan"
              subtitle={`Jumlah jadwal MCU, tahun ${tren?.tahun ?? ''}`}
              data={dataTrenChart}
              accent="blue"
            />
            <SimplePieChart
              title="Status Rekomendasi"
              subtitle={`Tahun ${tren?.tahun ?? ''}`}
              data={dataStatus}
              satuan="kasus"
            />
          </div>

      {adminDashboard ? <RekapPenyakit /> : null}
        </>
      )}
    </>
  );
}
