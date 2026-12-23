'use client';

import { useCallback, useEffect, useState } from 'react';
import { Camera, FileImage, Upload } from 'lucide-react';
import { Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import { formatTanggal, mcuApi, unduhBerkas, type InduksiUlang } from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

type JenisDokumen = 'SIM' | 'JMO';
const acceptFoto = 'image/*,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff';

function lampiran(item: InduksiUlang) {
  const semuaPath = [item.fileLampiran, ...(item.fileLampiranTambahan ?? [])];
  const labels = item.fileLampiranKeterangan ?? [];
  const labelsSejajar = labels.length === semuaPath.length;
  return semuaPath.flatMap((path, index) => path ? [{
    path,
    index,
    label: labelsSejajar ? labels[index]?.trim() ?? '' : index === 0 ? '' : labels[index - 1]?.trim() ?? '',
  }] : []);
}

export default function DokumenSayaPage() {
  const { punyaPeran } = useMcu();
  const [daftar, setDaftar] = useState<InduksiUlang[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [prosesId, setProsesId] = useState<number | null>(null);
  const [pesan, setPesan] = useState('');
  const [galat, setGalat] = useState('');
  const muat = useCallback(async () => {
    try { setDaftar(await mcuApi.ambil<InduksiUlang[]>('/induksi-ulang/saya')); }
    catch (e) { setGalat((e as Error).message); }
    finally { setMemuat(false); }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  async function unggah(item: InduksiUlang, jenis: JenisDokumen, files: File[]) {
    setProsesId(item.id); setGalat(''); setPesan('');
    try {
      for (const file of files) {
        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
          throw new Error(`${jenis} harus berupa foto, bukan PDF.`);
        }
        await mcuApi.unggah(`/induksi-ulang/${item.id}/berkas-operator/${jenis.toLowerCase()}`, file);
      }
      setPesan(`${files.length} foto ${jenis} berhasil ditambahkan ke berkas re-induksi.`);
      await muat();
    } catch (e) { setGalat((e as Error).message); }
    finally { setProsesId(null); }
  }

  if (!punyaPeran('KARYAWAN', 'ADMIN_DEPT')) return <Pesan jenis="error">Halaman ini hanya untuk karyawan yang memiliki pengajuan re-induksi pribadi.</Pesan>;
  return <>
    <div className={styles.pageHead}>
      <div className={styles.pageTitle}>
        <span className={styles.pageIcon}><FileImage size={24} /></span>
        <div><h1>SIM &amp; JMO Re-induksi</h1><p>Unggah foto setelah pengajuan re-induksi muncul. Lampiran langsung terlihat oleh Admin Departemen, OPD, dan SHE; tidak perlu diunggah ulang.</p></div>
      </div>
    </div>
    {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
    {pesan ? <Pesan jenis="sukses">{pesan}</Pesan> : null}
    <Panel judul="Pengajuan Re-induksi Saya" keterangan="SIM dan JMO boleh dilengkapi dari akun karyawan atau oleh Admin Departemen/OPD. Sertifikat tetap opsional.">
      {memuat ? <Memuat /> : daftar.length === 0 ? <p>Belum ada pengajuan re-induksi. Upload SIM/JMO tersedia setelah Admin Departemen mendaftarkan re-induksi.</p> : (
        <div style={{ display: 'grid', gap: 14 }}>
          {daftar.map((item) => {
            const files = lampiran(item);
            const labels = files.map((file) => file.label.toUpperCase());
            const adaSim = labels.some((label) => /\bSIM\b/.test(label));
            const adaJmo = labels.some((label) => /\bJMO\b/.test(label));
            const lengkap = adaSim && adaJmo;
            const operator = /\bOPERATOR\b/i.test(item.karyawan.jabatan ?? '');
            const aktif = item.status !== 'SELESAI';
            return <article key={item.id} style={{ padding: 16, border: '1px solid #dce6f2', borderRadius: 14, background: '#fff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <div><strong>{item.karyawan.nama}</strong><div style={{ color: '#667d99', fontSize: 12, marginTop: 4 }}>Pengajuan {formatTanggal(item.tanggalDaftar)} · Status {item.status.replaceAll('_', ' ')}</div></div>
                {operator ? <strong style={{ color: lengkap ? '#08783f' : '#a66000', fontSize: 12 }}>{lengkap ? 'SIM & JMO lengkap' : `Belum lengkap: ${[!adaSim && 'SIM', !adaJmo && 'JMO'].filter(Boolean).join(', ')}`}</strong> : null}
              </div>
              {files.length ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>{files.map((file) => <button key={`${file.path}-${file.index}`} type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => void unduhBerkas(`/induksi-ulang/${item.id}/berkas/lampiran-${file.index + 1}`, file.label || `Lampiran ${file.index + 1}`)}>{file.label || `Lampiran ${file.index + 1}`}</button>)}</div> : <p style={{ color: '#71819a', fontSize: 12, margin: '12px 0 0' }}>Belum ada lampiran.</p>}
              {operator && aktif ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                {(['SIM', 'JMO'] as const).filter((jenis) => jenis === 'SIM' ? !adaSim : !adaJmo).map((jenis) => <div key={jenis} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <label className={`${styles.tombol} ${styles.tombolNetral}`} style={{ cursor: prosesId === item.id ? 'wait' : 'pointer' }}><Upload size={14} /> Pilih foto {jenis}<input hidden type="file" multiple accept={acceptFoto} disabled={prosesId === item.id} onChange={(event) => { const filesDipilih = Array.from(event.target.files ?? []); if (filesDipilih.length) void unggah(item, jenis, filesDipilih); event.currentTarget.value = ''; }} /></label>
                  <label className={`${styles.tombol} ${styles.tombolNetral}`} style={{ cursor: prosesId === item.id ? 'wait' : 'pointer' }}><Camera size={14} /> Ambil foto {jenis}<input hidden type="file" accept={acceptFoto} capture="environment" disabled={prosesId === item.id} onChange={(event) => { const filesDipilih = Array.from(event.target.files ?? []); if (filesDipilih.length) void unggah(item, jenis, filesDipilih); event.currentTarget.value = ''; }} /></label>
                </div>)}
                {prosesId === item.id ? <span style={{ alignSelf: 'center', fontSize: 12 }}>Mengunggah...</span> : null}
              </div> : null}
            </article>;
          })}
        </div>
      )}
    </Panel>
  </>;
}
