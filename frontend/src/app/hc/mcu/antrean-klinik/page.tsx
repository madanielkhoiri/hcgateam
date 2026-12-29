'use client';

import Link from 'next/link';
import { ArrowLeft, ListOrdered, Search, Save } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import { formatTanggal, mcuApi, type JadwalMcu } from '@/lib/mcu-api';
import styles from '../mcu.module.css';

type TipeAntrean = 'NOMOR' | 'UMUM' | 'BELUM_DIATUR';
type HalamanJadwal = { data: JadwalMcu[]; total: number; halaman: number; ukuranHalaman: number };
type DraftAntrean = { tipeAntrean: TipeAntrean; nomorAntrian: string };

function draftDariJadwal(jadwal: JadwalMcu): DraftAntrean {
  return {
    tipeAntrean: jadwal.ikutAntreanUmum ? 'UMUM' : jadwal.nomorAntrian ? 'NOMOR' : 'BELUM_DIATUR',
    nomorAntrian: jadwal.nomorAntrian ?? '',
  };
}

export default function AntreanKlinikPage() {
  const [jadwal, setJadwal] = useState<JadwalMcu[]>([]);
  const [draft, setDraft] = useState<Record<number, DraftAntrean>>({});
  const [cari, setCari] = useState('');
  const [halaman, setHalaman] = useState(1);
  const [total, setTotal] = useState(0);
  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState<number | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);
    try {
      const hasil = await mcuApi.ambil<HalamanJadwal>(`/jadwal?ukuranHalaman=20&halaman=${halaman}`);
      const aktif = hasil.data.filter((item) => item.statusPendaftaran !== 'DIBATALKAN');
      setJadwal(aktif);
      setTotal(hasil.total);
      setDraft((lama) => {
        const berikut = { ...lama };
        for (const item of aktif) berikut[item.id] ??= draftDariJadwal(item);
        return berikut;
      });
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [halaman]);

  useEffect(() => { void muat(); }, [muat]);

  const tampil = useMemo(() => {
    const q = cari.trim().toLocaleLowerCase('id-ID');
    if (!q) return jadwal;
    return jadwal.filter((item) => `${item.karyawan.nama} ${item.karyawan.nik} ${item.departemen.namaDepartemen} ${item.kodeMcu ?? ''}`.toLocaleLowerCase('id-ID').includes(q));
  }, [jadwal, cari]);

  async function simpan(item: JadwalMcu) {
    const nilai = draft[item.id] ?? draftDariJadwal(item);
    setProses(item.id);
    setGalat(null);
    setSukses(null);
    try {
      const diperbarui = await mcuApi.ubah<JadwalMcu>(`/jadwal/${item.id}/antrean`, {
        tipeAntrean: nilai.tipeAntrean,
        ...(nilai.tipeAntrean === 'NOMOR' ? { nomorAntrian: nilai.nomorAntrian } : {}),
      });
      setJadwal((daftar) => daftar.map((baris) => baris.id === diperbarui.id ? diperbarui : baris));
      setDraft((lama) => ({ ...lama, [item.id]: draftDariJadwal(diperbarui) }));
      setSukses(`Antrean ${item.karyawan.nama} berhasil diperbarui.`);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(null);
    }
  }

  return <>
    <div className={styles.breadcrumb}><Link href="/hc/mcu">MCU Periodik</Link><span>/</span><strong>Antrean Klinik</strong></div>
    <div className={styles.pageHead}>
      <div className={styles.pageTitle}>
        <span className={styles.pageIcon}><ListOrdered size={25} /></span>
        <div><h1>Antrean MCU</h1><p>Atur nomor antrean karyawan di klinik Anda atau tandai bahwa mereka ikut antrean umum.</p></div>
      </div>
      <Link href="/hc/mcu" className={`${styles.tombol} ${styles.tombolNetral}`}><ArrowLeft size={15} /> Kembali ke MCU</Link>
    </div>
    {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
    {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}
    <Panel judul="Jadwal karyawan" keterangan="Daftar ini hanya memuat jadwal yang ditujukan ke klinik Anda.">
      <div className={styles.filterBar}>
        <div className={styles.antreanSearch}><Search size={15} /><input className={styles.input} value={cari} onChange={(event) => setCari(event.target.value)} placeholder="Cari nama, NRP, departemen, atau kode MCU" /></div>
        <span className={styles.redup}>{total} jadwal</span>
      </div>
      {memuat ? <Memuat /> : tampil.length ? <div className={styles.antreanList}>
        {tampil.map((item) => {
          const nilai = draft[item.id] ?? draftDariJadwal(item);
          return <article className={styles.antreanCard} key={item.id}>
            <div className={styles.antreanIdentitas}>
              <strong>{item.karyawan.nama}</strong>
              <span>NRP {item.karyawan.nik} · {item.departemen.namaDepartemen}</span>
              <small>{formatTanggal(item.tanggalMcu)} · {item.jenisMcu}{item.kodeMcu ? ` · ${item.kodeMcu}` : ''}</small>
            </div>
            <div className={styles.antreanControls}>
              <label className={styles.antreanField}>Jenis antrean
                <select className={styles.select} value={nilai.tipeAntrean} onChange={(event) => setDraft((lama) => ({ ...lama, [item.id]: { ...nilai, tipeAntrean: event.target.value as TipeAntrean } }))}>
                  <option value="BELUM_DIATUR">Belum ditentukan</option>
                  <option value="NOMOR">Nomor antrean</option>
                  <option value="UMUM">Antrean umum</option>
                </select>
              </label>
              {nilai.tipeAntrean === 'NOMOR' ? <label className={styles.antreanField}>Nomor antrean
                <input className={styles.input} maxLength={20} value={nilai.nomorAntrian} onChange={(event) => setDraft((lama) => ({ ...lama, [item.id]: { ...nilai, nomorAntrian: event.target.value } }))} placeholder="Contoh: A-012" />
              </label> : null}
              <button type="button" className={`${styles.tombol} ${styles.tombolUtama} ${styles.tombolKecil}`} disabled={proses === item.id || (nilai.tipeAntrean === 'NOMOR' && !nilai.nomorAntrian.trim())} onClick={() => void simpan(item)}>
                <Save size={14} /> {proses === item.id ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </article>;
        })}
      </div> : <div className={styles.antreanKosong}><ListOrdered size={24} /><strong>{cari ? 'Jadwal tidak ditemukan' : 'Belum ada jadwal MCU'}</strong><span>Jadwal yang diarahkan ke klinik Anda akan tampil di sini.</span></div>}
      {!memuat && total > 20 ? <div className={styles.antreanPagination}><button className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} disabled={halaman <= 1} onClick={() => setHalaman((nilai) => nilai - 1)}>Sebelumnya</button><span>Halaman {halaman} dari {Math.ceil(total / 20)}</span><button className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} disabled={halaman >= Math.ceil(total / 20)} onClick={() => setHalaman((nilai) => nilai + 1)}>Berikutnya</button></div> : null}
    </Panel>
  </>;
}
