'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Search, Users } from 'lucide-react';
import { Memuat, Pesan, Panel } from '@/components/mcu/mcu-ui';
import { mcuApi, type AkunPetugasInduksi } from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

export default function PetugasInduksiPage() {
  const { punyaPeran } = useMcu();
  const [akun, setAkun] = useState<AkunPetugasInduksi[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [kata, setKata] = useState('');
  const [galat, setGalat] = useState('');

  const muat = useCallback(async () => {
    setMemuat(true);
    try { setAkun(await mcuApi.ambil<AkunPetugasInduksi[]>('/petugas-induksi')); }
    catch (e) { setGalat((e as Error).message); }
    finally { setMemuat(false); }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  if (!punyaPeran('HC')) return <Pesan jenis="error">Halaman ini hanya untuk Admin HC.</Pesan>;
  const hasil = akun.filter((a) => `${a.name} ${a.nrp ?? ''} ${a.departemen ?? ''} ${a.jabatan ?? ''}`.toLowerCase().includes(kata.toLowerCase()));

  return <>
    <div className={styles.breadcrumb}><Link href="/hc/mcu"><ArrowLeft size={14} /> MCU Periodik</Link><span>/</span><strong>Petugas Induksi</strong></div>
    <div className={styles.pageHead}><div className={styles.pageTitle}><span className={styles.pageIcon}><Users size={24}/></span><div><h1>Petugas Induksi</h1><p>Admin Produksi mendaftarkan induksi ulang; Admin OPD mengunggah berkas Operator. Admin Plant menangani berkas karyawan Plant.</p></div></div></div>
    {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
    <Panel judul="Admin OPD / Admin Plant" keterangan="Penugasan unggah mengikuti jabatan akun dan departemen. Admin OPD mengelola berkas karyawan Produksi; Admin Plant mengelola berkas karyawan Plant. Operator/Mekanik adalah karyawan yang berkasnya dikelola.">
      <label style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '10px 12px', border: '1px solid #d6e0ed', borderRadius: 10, marginBottom: 14, maxWidth: 520 }}><Search size={15}/><input style={{ width: '100%', border: 0, outline: 0, background: 'transparent' }} value={kata} onChange={(e) => setKata(e.target.value)} placeholder="Cari nama, NRP, jabatan, atau departemen" /></label>
      {memuat ? <Memuat/> : <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Nama / NRP</th><th>Departemen</th><th>Jabatan</th><th>Akses MCU</th></tr></thead><tbody>
        {hasil.map((item) => <tr key={item.id}>
          <td><strong>{item.name}</strong><br/><small>{item.nrp ?? item.role}</small></td><td>{item.departemen}</td><td>{item.jabatan ?? '—'}</td>
          <td>Jadwal re-induksi &amp; unggah berkas</td>
        </tr>)}
        {!hasil.length ? <tr><td colSpan={4}>Tidak ada akun Admin OPD atau Admin Plant sesuai pencarian.</td></tr> : null}
      </tbody></table></div>}
    </Panel>
  </>;
}
