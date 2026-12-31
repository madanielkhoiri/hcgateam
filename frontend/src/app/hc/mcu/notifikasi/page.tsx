'use client';

import Link from 'next/link';
import { ArrowLeft, BellRing } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeStatus,
  Kosong,
  Memuat,
  Panel,
  Pesan,
} from '@/components/mcu/mcu-ui';
import { formatWaktu, labelStatus, mcuApi, type LogNotifikasi } from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

export default function NotifikasiMcuPage() {
  const { punyaPeran } = useMcu();
  const adalahHc = punyaPeran('HC');
  const [notifikasi, setNotifikasi] = useState<LogNotifikasi[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [filterTahun, setFilterTahun] = useState('');

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);
    try {
      setNotifikasi(await mcuApi.ambil<LogNotifikasi[]>(adalahHc ? '/notifikasi' : '/notifikasi/saya'));
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [adalahHc]);

  useEffect(() => { void muat(); }, [muat]);

  const tahunTersedia = useMemo(() => {
    const tahunSekarang = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
  }, []);

  const notifikasiTampil = useMemo(() => {
    const kataKunci = cari.trim().toLowerCase();
    return notifikasi.filter((item) => {
      if (filterStatus && item.statusKirim !== filterStatus) return false;
      const tanggal = new Date(item.createdAt);
      if (filterBulan && tanggal.getMonth() + 1 !== Number(filterBulan)) return false;
      if (filterTahun && tanggal.getFullYear() !== Number(filterTahun)) return false;
      return !kataKunci || item.judul.toLowerCase().includes(kataKunci) || (item.penerima?.name ?? '').toLowerCase().includes(kataKunci);
    });
  }, [notifikasi, filterStatus, filterBulan, filterTahun, cari]);

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link><span>/</span><strong>Notifikasi</strong>
      </div>
      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}><BellRing size={26} /></span>
          <div><h1>Notifikasi MCU</h1><p>Riwayat notifikasi operasional yang dikirim melalui aplikasi dan WhatsApp.</p></div>
        </div>
        <div className={styles.headActions}>
          <Link href="/hc/mcu" className={`${styles.tombol} ${styles.tombolNetral}`}><ArrowLeft size={15} />Kembali</Link>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {!adalahHc ? <Pesan jenis="info">Di bawah ini adalah notifikasi yang dikirim ke akun Anda.</Pesan> : null}

      <Panel judul="Log Notifikasi" keterangan={`${notifikasiTampil.length} dari ${notifikasi.length} notifikasi tercatat (100 terbaru).`}>
        <div className={styles.filterBar}>
          <input className={styles.input} style={{ maxWidth: 220 }} placeholder="Cari judul atau penerima..." value={cari} onChange={(event) => setCari(event.target.value)} />
          <select className={styles.select} style={{ maxWidth: 170 }} value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
            <option value="">Semua Status</option><option value="MENUNGGU">Menunggu</option><option value="TERKIRIM">Terkirim</option><option value="GAGAL">Gagal</option>
          </select>
          <select className={styles.select} style={{ maxWidth: 160 }} value={filterBulan} onChange={(event) => setFilterBulan(event.target.value)}>
            <option value="">Semua Bulan</option>
            {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Intl.DateTimeFormat('id-ID', { month: 'long' }).format(new Date(2026, index, 1))}</option>)}
          </select>
          <select className={styles.select} style={{ maxWidth: 130 }} value={filterTahun} onChange={(event) => setFilterTahun(event.target.value)}>
            <option value="">Semua Tahun</option>{tahunTersedia.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>

        {memuat ? <Memuat /> : notifikasiTampil.length === 0 ? (
          <Kosong judul="Belum ada notifikasi" keterangan="Notifikasi akan tercatat seiring berjalannya alur MCU." />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Waktu</th><th>Tipe</th><th>Judul</th><th>Penerima</th><th>Kanal</th><th>Status Kirim</th></tr></thead>
              <tbody>{notifikasiTampil.map((item) => (
                <tr key={item.id}>
                  <td>{formatWaktu(item.createdAt)}</td><td>{labelStatus(item.tipe)}</td>
                  <td style={{ maxWidth: 260, whiteSpace: 'normal' }}>{item.judul}</td>
                  <td>{item.penerima?.name ?? '-'}</td><td>{labelStatus(item.kanal)}</td>
                  <td><BadgeStatus nilai={item.statusKirim} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
