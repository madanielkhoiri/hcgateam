'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/pantauan/page.tsx
// FUNGSI: Pantauan HC — (1) proses MCU yang macet melewati batas hari
// (merah, untuk menegur pihak terkait) dan (2) kepatuhan MCU per
// departemen. Data: GET /mcu/pantauan/proses-macet & /pantauan/kepatuhan.
// ==================================================

import Link from 'next/link';
import { Activity } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Kosong, Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  mcuApi,
  type KepatuhanMcu,
  type ProsesMacetMcu,
} from '@/lib/mcu-api';
import styles from '../mcu.module.css';

type DataMacet = { batas: Record<string, number>; daftar: ProsesMacetMcu[] };

const angka = { textAlign: 'center' as const, fontVariantNumeric: 'tabular-nums' as const };

/** Warna persen patuh: ≥90 hijau, ≥75 kuning, di bawahnya merah. */
function nadaPatuh(persen: number) {
  if (persen >= 90) return styles.sukses;
  if (persen >= 75) return styles.peringatan;
  return styles.bahaya;
}

export default function PantauanMcuPage() {
  const [macet, setMacet] = useState<DataMacet | null>(null);
  const [kepatuhan, setKepatuhan] = useState<KepatuhanMcu | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [memuat, setMemuat] = useState(true);

  useEffect(() => {
    let aktif = true;
    Promise.all([
      mcuApi.ambil<DataMacet>('/pantauan/proses-macet'),
      mcuApi.ambil<KepatuhanMcu>('/pantauan/kepatuhan'),
    ])
      .then(([dataMacet, dataKepatuhan]) => {
        if (!aktif) return;
        setMacet(dataMacet);
        setKepatuhan(dataKepatuhan);
      })
      .catch((error: Error) => aktif && setGalat(error.message))
      .finally(() => aktif && setMemuat(false));
    return () => {
      aktif = false;
    };
  }, []);

  const batas = macet?.batas;

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Monitoring</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <Activity size={26} />
          </span>
          <div>
            <h1>Monitoring Proses &amp; Kepatuhan</h1>
            <p>
              Proses MCU yang tertahan melewati batas waktu, dan kepatuhan MCU
              karyawan aktif per departemen.
            </p>
          </div>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      {memuat ? (
        <Memuat teks="Memuat pantauan..." />
      ) : (
        <>
          <Panel
            judul={`Proses Macet (${macet?.daftar.length ?? 0})`}
            keterangan={
              batas
                ? `Batas: review Dokter ${batas.reviewDokter} hari · diteruskan Admin Dept ${batas.teruskanRekomendasi} hari · jadwal induksi SHE ${batas.jadwalInduksi} hari · upload hasil ${batas.uploadHasil} hari setelah MCU`
                : undefined
            }
          >
            {macet?.daftar.length ? (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Karyawan</th>
                      <th>Departemen</th>
                      <th>Tertahan di</th>
                      <th>Pihak</th>
                      <th>Sejak</th>
                      <th style={angka}>Lama</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {macet.daftar.map((item, index) => (
                      <tr key={`${item.jenis}-${item.karyawan.id}-${index}`}>
                        <td>
                          <div className={styles.tableNama}>
                            <strong>{item.karyawan.nama}</strong>
                            <span>{item.karyawan.nik}</span>
                          </div>
                        </td>
                        <td>{item.departemen}</td>
                        <td>{item.tahap}</td>
                        <td>
                          <span className={`${styles.badge} ${styles.info}`}>{item.pihak}</span>
                        </td>
                        <td>{formatTanggal(item.sejak)}</td>
                        <td style={angka}>
                          <span className={`${styles.badge} ${styles.bahaya}`}>
                            {item.lamaHari} hari
                          </span>
                        </td>
                        <td>
                          <Link
                            href={item.href}
                            className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                          >
                            Buka
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Kosong judul="Tidak ada proses macet" keterangan="Semua tahap MCU berjalan dalam batas waktu." />
            )}
          </Panel>

          <Panel
            judul="Kepatuhan MCU per Departemen"
            keterangan="Patuh = MCU masih berlaku (termasuk yang akan expired ≤ 3 bulan). Karyawan aktif saja."
          >
            {kepatuhan?.daftar.length ? (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Departemen</th>
                      <th style={angka}>Karyawan</th>
                      <th style={angka}>Berlaku</th>
                      <th style={angka}>Akan Expired</th>
                      <th style={angka}>Expired</th>
                      <th style={angka}>Belum Ada Data</th>
                      <th style={angka}>Sedang FU</th>
                      <th style={angka}>Patuh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...kepatuhan.daftar, { ...kepatuhan.total, departemenId: 0, departemen: 'TOTAL' }].map((item) => (
                      <tr key={item.departemenId} style={item.departemenId === 0 ? { fontWeight: 800 } : undefined}>
                        <td>{item.departemen}</td>
                        <td style={angka}>{item.total}</td>
                        <td style={angka}>{item.berlaku}</td>
                        <td style={angka}>{item.akanExpired}</td>
                        <td style={{ ...angka, color: item.expired ? '#b62b22' : undefined }}>{item.expired}</td>
                        <td style={angka}>{item.belumAdaData}</td>
                        <td style={angka}>{item.sedangFu}</td>
                        <td style={angka}>
                          <span className={`${styles.badge} ${nadaPatuh(item.persenPatuh)}`}>
                            {item.persenPatuh.toLocaleString('id-ID')}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Kosong judul="Belum ada data karyawan" keterangan="Data muncul setelah Database Karyawan terisi." />
            )}
          </Panel>
        </>
      )}
    </>
  );
}
