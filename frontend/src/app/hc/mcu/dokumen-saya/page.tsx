'use client';

import { useCallback, useEffect, useState } from 'react';
import { Camera, FileImage, Upload } from 'lucide-react';
import { Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import { mcuApi, unduhBerkas } from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

type DokumenSim = { id: number; namaFileAsli: string | null; createdAt: string };
const acceptFoto = 'image/*,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff';

export default function DokumenSayaPage() {
  const { punyaPeran } = useMcu();
  const [dokumen, setDokumen] = useState<DokumenSim[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [pesan, setPesan] = useState('');
  const [galat, setGalat] = useState('');
  const muat = useCallback(async () => {
    try { setDokumen(await mcuApi.ambil<DokumenSim[]>('/dokumen-saya/sim')); }
    catch (e) { setGalat((e as Error).message); }
    finally { setMemuat(false); }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  async function unggah(files: File[]) {
    setProses(true); setGalat(''); setPesan('');
    try {
      for (const file of files) {
        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) throw new Error('SIM harus berupa foto, bukan PDF.');
        await mcuApi.unggah('/dokumen-saya/sim', file);
      }
      setPesan(`${files.length} foto SIM berhasil diunggah.`);
      await muat();
    } catch (e) { setGalat((e as Error).message); }
    finally { setProses(false); }
  }

  if (!punyaPeran('KARYAWAN')) return <Pesan jenis="error">Halaman ini untuk karyawan.</Pesan>;
  return <>
    <div className={styles.pageHead}><div className={styles.pageTitle}><span className={styles.pageIcon}><FileImage size={24}/></span><div><h1>Dokumen SIM</h1><p>Unggah foto SIM dari galeri atau ambil langsung menggunakan kamera. Jumlah foto tidak dibatasi.</p></div></div></div>
    {galat ? <Pesan jenis="error">{galat}</Pesan> : null}{pesan ? <Pesan jenis="sukses">{pesan}</Pesan> : null}
    <Panel judul="Tambah Foto SIM" keterangan="Format foto JPG, PNG, HEIC, HEIF, AVIF, GIF, BMP, atau TIFF. PDF tidak diterima.">
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label className={styles.tombol} style={{ cursor: 'pointer' }}><Upload size={16}/> Pilih dari perangkat<input hidden type="file" multiple accept={acceptFoto} onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) void unggah(files); e.currentTarget.value = ''; }}/></label>
        <label className={`${styles.tombol} ${styles.tombolNetral}`} style={{ cursor: 'pointer' }}><Camera size={16}/> Ambil foto SIM<input hidden type="file" accept={acceptFoto} capture="environment" onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) void unggah(files); e.currentTarget.value = ''; }}/></label>
        {proses ? <span>Foto sedang diunggah…</span> : null}
      </div>
    </Panel>
    <Panel judul="Riwayat Foto SIM" keterangan="Dokumen tersimpan di akun Anda dan dapat dibuka kembali kapan saja.">
      {memuat ? <Memuat/> : dokumen.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Nama File</th><th>Tanggal Upload</th><th>Aksi</th></tr></thead><tbody>{dokumen.map((item) => <tr key={item.id}><td>{item.namaFileAsli ?? 'Foto SIM'}</td><td>{new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Makassar'}).format(new Date(item.createdAt))} WITA</td><td><button type="button" className={`${styles.tombol} ${styles.tombolKecil}`} onClick={() => void unduhBerkas(`/dokumen-saya/sim/${item.id}/berkas`, item.namaFileAsli ?? 'Foto SIM')}>Lihat Foto</button></td></tr>)}</tbody></table></div> : <p>Belum ada foto SIM yang diunggah.</p>}
    </Panel>
  </>;
}
