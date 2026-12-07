'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/log-akses/page.tsx
// FUNGSI: Log siapa membuka file medis MCU (hasil MCU, hasil FU, surat
// rujukan) milik karyawan siapa dan kapan. Hanya HC, Admin, dan Dokter
// (dibatasi server di McuLogAksesService.daftar).
// Data: GET /mcu/log-akses-file.
// ==================================================

import Link from 'next/link';
import { FileLock2, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Kosong, Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import { formatWaktu, mcuApi, type LogAksesFileMcu } from '@/lib/mcu-api';
import styles from '../mcu.module.css';

const LABEL_FILE: Record<LogAksesFileMcu['jenisFile'], string> = {
  HASIL_MCU: 'Hasil MCU',
  HASIL_FU: 'Hasil Follow Up',
  SURAT_RUJUKAN: 'Surat Rujukan',
  PDF_REKOMENDASI: 'PDF Rekomendasi Dokter',
  COF: 'COF (Certificate of Fitness)',
  SUK: 'SUK (Surat Keterangan)',
  INDUKSI_LAMPIRAN: 'Lampiran Pengajuan Induksi',
  INDUKSI_BUKTI: 'Bukti Induksi Ulang',
};

const LABEL_ROLE: Record<string, string> = {
  HC: 'HC',
  DOKTER: 'Dokter',
  ADMIN: 'Admin',
  SUPER_ADMIN: 'Admin Utama',
  ADMIN_DEPT: 'Admin Dept',
  KARYAWAN: 'Karyawan',
  GRUP_LEADER_COMBEN: 'GL Comben',
};

export default function LogAksesFilePage() {
  const [data, setData] = useState<LogAksesFileMcu[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [cari, setCari] = useState('');
  const [jenisFile, setJenisFile] = useState('');
  const [dari, setDari] = useState('');
  const [sampai, setSampai] = useState('');

  useEffect(() => {
    let aktif = true;
    const parameter = new URLSearchParams();
    if (cari.trim()) parameter.set('cari', cari.trim());
    if (jenisFile) parameter.set('jenisFile', jenisFile);
    if (dari) parameter.set('dari', dari);
    if (sampai) parameter.set('sampai', sampai);

    // Jeda kecil supaya pencarian tidak memanggil server tiap ketikan.
    const timer = window.setTimeout(() => {
      setMemuat(true);
      mcuApi
        .ambil<LogAksesFileMcu[]>(`/log-akses-file?${parameter.toString()}`)
        .then((hasil) => {
          if (!aktif) return;
          setData(hasil);
          setGalat(null);
        })
        .catch((error: Error) => aktif && setGalat(error.message))
        .finally(() => aktif && setMemuat(false));
    }, 300);

    return () => {
      aktif = false;
      window.clearTimeout(timer);
    };
  }, [cari, jenisFile, dari, sampai]);

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Log Akses File</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <FileLock2 size={26} />
          </span>
          <div>
            <h1>Log Akses File Medis</h1>
            <p>
              Catatan setiap kali file hasil MCU, hasil Follow Up, atau surat
              rujukan dibuka: siapa, file milik siapa, dan kapan. Hanya dapat
              dilihat HC, Admin, dan Dokter.
            </p>
          </div>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      <Panel judul="Riwayat Akses" keterangan="Menampilkan maksimal 500 catatan terbaru sesuai filter.">
        <div className={styles.filterBar}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#4a5768' }} />
            <input
              className={styles.input}
              style={{ paddingLeft: 30, width: '100%' }}
              value={cari}
              onChange={(event) => setCari(event.target.value)}
              placeholder="Cari nama/NIK karyawan atau nama pembuka"
            />
          </div>
          <select
            className={styles.select}
            style={{ maxWidth: 180 }}
            value={jenisFile}
            onChange={(event) => setJenisFile(event.target.value)}
          >
            <option value="">Semua file</option>
            {Object.entries(LABEL_FILE).map(([nilai, label]) => (
              <option key={nilai} value={nilai}>
                {label}
              </option>
            ))}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#3a4757', flex: '0 1 auto' }}>
            Dari
            <input className={styles.input} style={{ width: 160 }} type="date" value={dari} onChange={(event) => setDari(event.target.value)} />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#3a4757', flex: '0 1 auto' }}>
            Sampai
            <input className={styles.input} style={{ width: 160 }} type="date" value={sampai} onChange={(event) => setSampai(event.target.value)} />
          </label>
        </div>

        {memuat ? (
          <Memuat />
        ) : data.length === 0 ? (
          <Kosong judul="Belum ada catatan" keterangan="Catatan muncul setiap kali ada yang membuka file medis." />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Dibuka oleh</th>
                  <th>File</th>
                  <th>Milik Karyawan</th>
                </tr>
              </thead>
              <tbody>
                {data.map((item) => (
                  <tr key={item.id}>
                    <td>{formatWaktu(item.createdAt)}</td>
                    <td>
                      <div className={styles.tableNama}>
                        <strong>{item.namaUser}</strong>
                        <span>{LABEL_ROLE[item.roleUser] ?? item.roleUser}</span>
                      </div>
                    </td>
                    <td>
                      <span className={`${styles.badge} ${styles.info}`}>{LABEL_FILE[item.jenisFile] ?? item.jenisFile}</span>
                    </td>
                    <td>
                      {item.namaKaryawan ? (
                        <div className={styles.tableNama}>
                          <strong>{item.namaKaryawan}</strong>
                          <span>{item.nikKaryawan}</span>
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
