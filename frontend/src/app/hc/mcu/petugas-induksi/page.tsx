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
  const [sukses, setSukses] = useState('');
  const [proses, setProses] = useState<number | null>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    try { setAkun(await mcuApi.ambil<AkunPetugasInduksi[]>('/petugas-induksi')); }
    catch (e) { setGalat((e as Error).message); }
    finally { setMemuat(false); }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  async function ubahHak(item: AkunPetugasInduksi, aktif: boolean) {
    setProses(item.id); setGalat(''); setSukses('');
    const body = { bisaUnggahBerkas: aktif };
    try {
      await mcuApi.put(`/petugas-induksi/${item.id}`, body);
      setAkun((lama) => lama.map((a) => a.id === item.id ? { ...a, hakInduksi: { bisaJadwalkan: false, ...body } } : a));
      setSukses(`Hak MCU ${item.name} berhasil diperbarui.`);
    } catch (e) { setGalat((e as Error).message); }
    finally { setProses(null); }
  }

  if (!punyaPeran('HC')) return <Pesan jenis="error">Halaman ini hanya untuk Admin HC.</Pesan>;
  const hasil = akun.filter((a) => `${a.name} ${a.nrp ?? ''} ${a.departemen ?? ''} ${a.jabatan ?? ''}`.toLowerCase().includes(kata.toLowerCase()));

  return <>
    <div className={styles.breadcrumb}><Link href="/hc/mcu"><ArrowLeft size={14} /> MCU Periodik</Link><span>/</span><strong>Petugas Induksi</strong></div>
    <div className={styles.pageHead}><div className={styles.pageTitle}><span className={styles.pageIcon}><Users size={24}/></span><div><h1>Petugas Induksi</h1><p>Admin Dept PRODUKSI mengajukan jadwal re-induksi. Akun OPD yang ditunjuk hanya mengunggah berkas pendukung.</p></div></div></div>
    {galat ? <Pesan jenis="error">{galat}</Pesan> : null}{sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}
    <Panel judul="Admin OPD — Unggah Berkas Induksi" keterangan="Hanya akun dengan jabatan Admin OPD di departemen PRODUKSI yang dapat dipilih. Admin Dept tetap mengajukan dan menentukan jadwal re-induksi.">
      <label style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '10px 12px', border: '1px solid #d6e0ed', borderRadius: 10, marginBottom: 14, maxWidth: 520 }}><Search size={15}/><input style={{ width: '100%', border: 0, outline: 0, background: 'transparent' }} value={kata} onChange={(e) => setKata(e.target.value)} placeholder="Cari nama, NRP, jabatan, atau departemen" /></label>
      {memuat ? <Memuat/> : <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Nama / NRP</th><th>Departemen</th><th>Jabatan</th><th>Unggah Berkas Induksi</th></tr></thead><tbody>
        {hasil.map((item) => <tr key={item.id}>
          <td><strong>{item.name}</strong><br/><small>{item.nrp ?? item.role}</small></td><td>{item.departemen}</td><td>{item.jabatan ?? '–'}</td>
          <td><label><input type="checkbox" checked={item.hakInduksi.bisaUnggahBerkas} disabled={proses === item.id} onChange={(e) => void ubahHak(item, e.target.checked)}/> Diizinkan mengunggah lampiran</label></td>
        </tr>)}
        {!hasil.length ? <tr><td colSpan={4}>Tidak ada akun sesuai pencarian.</td></tr> : null}
      </tbody></table></div>}
    </Panel>
  </>;
}
