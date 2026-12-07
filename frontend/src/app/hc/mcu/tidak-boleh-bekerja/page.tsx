'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/tidak-boleh-bekerja/page.tsx
// FUNGSI: Daftar karyawan aktif yang TIDAK BOLEH BEKERJA karena MCU
// sudah expired atau masih Follow Up (belum FIT). HC & SHE melihat
// semua departemen; Admin Dept hanya departemennya (dibatasi server).
// Data: GET /mcu/tidak-boleh-bekerja.
// ==================================================

import Link from 'next/link';
import { Search, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BadgeStatus, Kosong, Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import { formatTanggal, mcuApi, type TidakBolehBekerjaMcu } from '@/lib/mcu-api';
import styles from '../mcu.module.css';

export default function TidakBolehBekerjaPage() {
  const [data, setData] = useState<TidakBolehBekerjaMcu[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [cari, setCari] = useState('');
  const [filterAlasan, setFilterAlasan] = useState('');

  useEffect(() => {
    let aktif = true;
    mcuApi
      .ambil<TidakBolehBekerjaMcu[]>('/tidak-boleh-bekerja')
      .then((hasil) => aktif && setData(hasil))
      .catch((error: Error) => aktif && setGalat(error.message))
      .finally(() => aktif && setMemuat(false));
    return () => {
      aktif = false;
    };
  }, []);

  const tampil = useMemo(() => {
    const kunci = cari.trim().toLowerCase();
    return data.filter(
      (item) =>
        (!filterAlasan || item.alasan.includes(filterAlasan as 'MCU_EXPIRED')) &&
        (!kunci ||
          item.karyawan.nama.toLowerCase().includes(kunci) ||
          item.karyawan.nik.toLowerCase().includes(kunci) ||
          item.departemen.namaDepartemen.toLowerCase().includes(kunci)),
    );
  }, [data, cari, filterAlasan]);

  const jumlahExpired = data.filter((item) => item.alasan.includes('MCU_EXPIRED')).length;
  const jumlahFu = data.filter((item) => item.alasan.includes('FOLLOW_UP')).length;
  const jumlahUnfit = data.filter((item) => item.alasan.includes('UNFIT')).length;

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Tidak Boleh Bekerja</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon} style={{ color: '#b62b22', background: '#ffeaea' }}>
            <ShieldAlert size={26} />
          </span>
          <div>
            <h1>Karyawan Tidak Boleh Bekerja</h1>
            <p>
              Karyawan aktif yang dinyatakan UNFIT oleh Dokter, MCU-nya sudah
              expired, atau masih Follow Up (belum FIT). Jangan ditugaskan ke
              lapangan sampai MCU berlaku / dinyatakan FIT. UNFIT perlu tindak
              lanjut HC.
            </p>
          </div>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      <Panel
        judul={`${data.length} karyawan`}
        keterangan={`UNFIT: ${jumlahUnfit} · MCU expired: ${jumlahExpired} · Masih Follow Up: ${jumlahFu}`}
      >
        <div className={styles.filterBar}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#4a5768' }} />
            <input
              className={styles.input}
              style={{ paddingLeft: 30, width: '100%' }}
              value={cari}
              onChange={(event) => setCari(event.target.value)}
              placeholder="Cari nama, NIK, departemen"
            />
          </div>
          <select
            className={styles.select}
            style={{ maxWidth: 200 }}
            value={filterAlasan}
            onChange={(event) => setFilterAlasan(event.target.value)}
          >
            <option value="">Semua alasan</option>
            <option value="UNFIT">UNFIT (tidak layak bekerja)</option>
            <option value="MCU_EXPIRED">MCU expired</option>
            <option value="FOLLOW_UP">Masih Follow Up</option>
          </select>
        </div>

        {memuat ? (
          <Memuat />
        ) : tampil.length === 0 ? (
          <Kosong
            judul={data.length ? 'Tidak ada yang cocok' : 'Semua karyawan boleh bekerja'}
            keterangan={data.length ? 'Ubah kata kunci atau filter.' : 'Tidak ada karyawan UNFIT, MCU expired, atau Follow Up berjalan.'}
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Departemen</th>
                  <th>Alasan</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {tampil.map((item) => (
                  <tr key={item.karyawan.id}>
                    <td>
                      <div className={styles.tableNama}>
                        <strong>{item.karyawan.nama}</strong>
                        <span>
                          {item.karyawan.nik}
                          {item.karyawan.jabatan ? ` · ${item.karyawan.jabatan}` : ''}
                        </span>
                      </div>
                    </td>
                    <td>{item.departemen.namaDepartemen}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
                        {item.alasan.includes('UNFIT') ? (
                          <span className={`${styles.badge} ${styles.bahaya}`}>UNFIT</span>
                        ) : null}
                        {item.alasan.includes('MCU_EXPIRED') ? (
                          <span className={`${styles.badge} ${styles.bahaya}`}>MCU Expired</span>
                        ) : null}
                        {item.alasan.includes('FOLLOW_UP') ? (
                          <span className={`${styles.badge} ${styles.peringatan}`}>Follow Up</span>
                        ) : null}
                      </div>
                    </td>
                    <td style={{ fontSize: 12, lineHeight: 1.6 }}>
                      {item.alasan.includes('UNFIT') ? (
                        <div>
                          Dinyatakan UNFIT oleh Dokter {formatTanggal(item.unfitSejak)} · menunggu tindak lanjut HC
                        </div>
                      ) : null}
                      {item.alasan.includes('MCU_EXPIRED') ? (
                        <div>
                          Expired {formatTanggal(item.tanggalMcuExpired)} ({item.hariExpired} hari lalu)
                          {item.jadwalMcuBerikutnya
                            ? ` · terjadwal MCU ${formatTanggal(item.jadwalMcuBerikutnya)}`
                            : ' · belum dijadwalkan MCU'}
                        </div>
                      ) : null}
                      {item.followUp ? (
                        <div>
                          FU <BadgeStatus nilai={item.followUp.status} />
                          {item.followUp.tanggalPilihanKaryawan
                            ? ` · tanggal FU ${formatTanggal(item.followUp.tanggalPilihanKaryawan)}`
                            : ''}
                          {item.followUp.batasWaktuFu ? ` · batas ${formatTanggal(item.followUp.batasWaktuFu)}` : ''}
                        </div>
                      ) : null}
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
