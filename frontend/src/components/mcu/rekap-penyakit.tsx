'use client';

// ==================================================
// FILE: frontend/src/components/mcu/rekap-penyakit.tsx
// FUNGSI: Kartu dashboard MCU "Penyakit Terbanyak" - rekap penyakit
// penyebab Follow Up (diisi Dokter di rekomendasi), dipilih per tahun
// atau per bulan. Data medis: hanya dirender untuk HC & Dokter.
// ==================================================

import { HeartPulse } from 'lucide-react';
import { useEffect, useState } from 'react';
import styles from '@/app/hc/mcu/mcu.module.css';
import { mcuApi, type PeriodePenyakitMcu, type RekapPenyakitMcu } from '@/lib/mcu-api';

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export default function RekapPenyakit() {
  const sekarang = new Date();
  const [periode, setPeriode] = useState<PeriodePenyakitMcu>('TAHUN');
  const [tahun, setTahun] = useState(sekarang.getFullYear());
  const [bulan, setBulan] = useState(sekarang.getMonth() + 1);
  const [data, setData] = useState<RekapPenyakitMcu | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [memuat, setMemuat] = useState(true);

  useEffect(() => {
    let aktif = true;
    setMemuat(true);
    setGalat(null);

    const parameter = new URLSearchParams({ periode, tahun: String(tahun) });
    if (periode === 'BULAN') parameter.set('bulan', String(bulan));

    mcuApi
      .ambil<RekapPenyakitMcu>(`/dashboard/penyakit?${parameter.toString()}`)
      .then((hasil) => {
        if (aktif) setData(hasil);
      })
      .catch((error: Error) => {
        if (aktif) setGalat(error.message);
      })
      .finally(() => {
        if (aktif) setMemuat(false);
      });

    return () => {
      aktif = false;
    };
  }, [periode, tahun, bulan]);

  const daftarTahun = data?.tahunTersedia ?? [tahun];
  const maksimum = data?.penyakit[0]?.jumlah ?? 1;
  const labelPeriode =
    periode === 'TAHUN' ? `Tahun ${tahun}` : `${NAMA_BULAN[bulan - 1]} ${tahun}`;

  const rincian = (data?.rincian ?? []).filter(
    // Mode bulan: hanya tanggal yang ada kasusnya supaya tabel tidak panjang.
    (baris) => periode === 'TAHUN' || baris.totalKasus > 0,
  );

  return (
    <section className={styles.panel} aria-label="Penyakit terbanyak">
      <div className={styles.panelHead}>
        <div>
          <h2>
            <HeartPulse size={16} /> Penyakit terbanyak
          </h2>
          <p>Dari rekomendasi Dokter (Follow Up &amp; UNFIT), {labelPeriode}.</p>
        </div>
        <div className={styles.headActions}>
          <select
            aria-label="Periode"
            className={styles.select}
            value={periode}
            onChange={(event) => setPeriode(event.target.value as PeriodePenyakitMcu)}
          >
            <option value="TAHUN">Per tahun</option>
            <option value="BULAN">Per bulan</option>
          </select>
          {periode === 'BULAN' ? (
            <select
              aria-label="Bulan"
              className={styles.select}
              value={bulan}
              onChange={(event) => setBulan(Number(event.target.value))}
            >
              {NAMA_BULAN.map((nama, index) => (
                <option key={nama} value={index + 1}>
                  {nama}
                </option>
              ))}
            </select>
          ) : null}
          <select
            aria-label="Tahun"
            className={styles.select}
            value={tahun}
            onChange={(event) => setTahun(Number(event.target.value))}
          >
            {daftarTahun.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      </div>

      {galat ? (
        <p style={{ margin: '16px 0', color: '#b02031', fontWeight: 700 }}>{galat}</p>
      ) : memuat && !data ? (
        <p style={{ margin: '18px 0', color: '#56637a' }}>Memuat rekap penyakit...</p>
      ) : !data || data.totalKasus === 0 ? (
        <p style={{ margin: '18px 0', color: '#56637a' }}>
          Belum ada penyakit tercatat pada {labelPeriode}. Nama penyakit diisi Dokter saat menetapkan Follow Up
          atau UNFIT.
        </p>
      ) : (
        <div style={{ padding: '8px 0 6px', opacity: memuat ? 0.6 : 1 }}>
          {data.penyakit.slice(0, 6).map((item) => (
            <div
              key={item.nama}
              style={{
                display: 'grid',
                gridTemplateColumns: '150px minmax(0, 1fr) 72px',
                alignItems: 'center',
                gap: 10,
                padding: '7px 0',
              }}
            >
              <span>{item.nama}</span>
              <span style={{ height: 10, overflow: 'hidden', borderRadius: 5, background: '#eef2f6' }}>
                <i
                  style={{
                    display: 'block',
                    height: '100%',
                    width: `${Math.max(4, (item.jumlah / maksimum) * 100)}%`,
                    borderRadius: 5,
                    background: '#2c3a4b',
                  }}
                />
              </span>
              <span style={{ whiteSpace: 'nowrap' }}>
                <b>{item.jumlah}</b> <small style={{ color: '#56637a' }}>{item.persen}%</small>
              </span>
            </div>
          ))}
          {data.penyakit.length > 6 ? (
            <p style={{ margin: '4px 0 0', fontSize: 12, color: '#56637a' }}>
              +{data.penyakit.length - 6} penyakit lainnya
            </p>
          ) : null}

          <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#2c3a4b' }}>
              {periode === 'TAHUN' ? 'Rincian per bulan' : 'Rincian per tanggal'}
            </summary>
            <table className={styles.table} style={{ marginTop: 8 }}>
              <thead>
                <tr>
                  <th>{periode === 'TAHUN' ? 'Bulan' : 'Tanggal'}</th>
                  <th>Karyawan FU/UNFIT</th>
                  <th>Penyakit terbanyak</th>
                </tr>
              </thead>
              <tbody>
                {rincian.map((baris) => (
                  <tr key={baris.kunci}>
                    <td>
                      {periode === 'TAHUN'
                        ? NAMA_BULAN[baris.kunci - 1]
                        : `${baris.kunci} ${NAMA_BULAN[bulan - 1]}`}
                    </td>
                    <td>{baris.totalKasus}</td>
                    <td>{baris.teratas ? `${baris.teratas.nama} (${baris.teratas.jumlah})` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}
    </section>
  );
}
