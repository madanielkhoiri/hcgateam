'use client';

import Link from 'next/link';
import { ArrowLeft, Building2, Users, UserCog } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeStatus, Dialog, Field, Kosong, Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import { mcuApi, type Departemen } from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

type KandidatPic = {
  id: number;
  name: string;
  nrp: string | null;
  departemen: string | null;
  jabatan: string | null;
  role: string;
};

function kunciDepartemen(nilai: string | null | undefined): string {
  const dasar = (nilai ?? '').trim().toLocaleUpperCase('id-ID').replace(/[^A-Z0-9]+/g, '');
  const alias: Record<string, string> = {
    ENG: 'ENGINEERING', ENGINEER: 'ENGINEERING', PRO: 'PRODUKSI', OPD: 'PRODUKSI',
    PLT: 'PLANT', HCG: 'HCGA', COE: 'ICTMD', MD: 'ICTMD', FLO: 'SCMFAW', FAW: 'SCMFAW',
  };
  return alias[dasar] ?? dasar;
}

export default function PicMcuPage() {
  const { punyaPeran } = useMcu();
  const adalahHc = punyaPeran('HC');
  const [departemen, setDepartemen] = useState<Departemen[]>([]);
  const [kandidatPic, setKandidatPic] = useState<KandidatPic[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [dialogDept, setDialogDept] = useState(false);
  const [namaDept, setNamaDept] = useState('');
  const [departemenPic, setDepartemenPic] = useState<Departemen | null>(null);
  const [akunPicDipilih, setAkunPicDipilih] = useState<number[]>([]);
  const [cariPic, setCariPic] = useState('');

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);
    try {
      const [daftarDept, daftarAkun] = await Promise.all([
        mcuApi.ambil<Departemen[]>('/departemen'),
        adalahHc ? mcuApi.ambil<KandidatPic[]>('/departemen/pic-mcu/akun') : Promise.resolve([]),
      ]);
      setDepartemen(daftarDept);
      setKandidatPic(daftarAkun);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [adalahHc]);

  useEffect(() => { void muat(); }, [muat]);

  async function tambahDepartemen() {
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.kirim('/departemen', { namaDepartemen: namaDept.trim() });
      setSukses('Departemen baru berhasil ditambahkan.');
      setDialogDept(false);
      setNamaDept('');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function simpanPicMcu() {
    if (!departemenPic) return;
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.put(`/departemen/${departemenPic.id}/pic-mcu`, { akunIds: akunPicDipilih });
      setSukses(`PIC MCU ${departemenPic.namaDepartemen} berhasil diperbarui.`);
      setDepartemenPic(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  const departemenMcu = useMemo(
    () => departemen.filter((item) => !['MANAGEMENT', 'FLEET OPERATIONS'].includes(item.namaDepartemen.trim().toLocaleUpperCase('id-ID'))),
    [departemen],
  );
  const kandidatPicTampil = useMemo(() => {
    const q = cariPic.trim().toLocaleLowerCase('id-ID');
    const departemenTujuan = kunciDepartemen(departemenPic?.namaDepartemen);
    return kandidatPic.filter((akun) => {
      const sudahDipilih = akunPicDipilih.includes(akun.id);
      const departemenSesuai = kunciDepartemen(akun.departemen) === departemenTujuan;
      const sesuaiCari = !q || `${akun.name} ${akun.nrp ?? ''} ${akun.departemen ?? ''} ${akun.jabatan ?? ''}`.toLocaleLowerCase('id-ID').includes(q);
      return (departemenSesuai || sudahDipilih) && sesuaiCari;
    });
  }, [kandidatPic, cariPic, departemenPic, akunPicDipilih]);

  return (
    <>
      <div className={styles.breadcrumb}><Link href="/hc/mcu">MCU Periodik</Link><span>/</span><strong>PIC MCU</strong></div>
      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}><UserCog size={26} /></span>
          <div><h1>Pengaturan PIC MCU</h1><p>Tunjuk satu atau beberapa PIC untuk setiap departemen. PIC mendapat akses pengelolaan MCU sesuai departemen yang ditugaskan.</p></div>
        </div>
        <div className={styles.headActions}><Link href="/hc/mcu" className={`${styles.tombol} ${styles.tombolNetral}`}><ArrowLeft size={15} />Kembali</Link></div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}
      {!adalahHc ? <Pesan jenis="info">Pengaturan PIC MCU hanya dapat diubah oleh Admin HC.</Pesan> : null}

      <Panel
        judul="PIC MCU per Departemen"
        keterangan={`${departemenMcu.length} departemen MCU. Setiap departemen dapat memiliki lebih dari satu PIC.`}
        aksi={adalahHc ? <button type="button" className={styles.tombol} onClick={() => setDialogDept(true)}><Building2 size={15} />Tambah Departemen</button> : undefined}
      >
        {memuat ? <Memuat /> : departemenMcu.length === 0 ? (
          <Kosong judul="Belum ada departemen" keterangan="Tambahkan departemen agar dapat dipilih saat mengisi data karyawan." />
        ) : (
          <div className={styles.tableWrap}>
            <table className={`${styles.table} ${styles.picDepartemenTable}`}>
              <thead><tr><th>Nama Departemen</th><th>Admin Dept</th><th>PIC MCU Tambahan</th><th>Jumlah Karyawan</th><th>Status</th></tr></thead>
              <tbody>{departemenMcu.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.namaDepartemen}</strong></td>
                  <td>{item.adminDept?.length ? item.adminDept.map((akun) => akun.name).join(', ') : '-'}</td>
                  <td>
                    <div className={styles.picDepartemenCell}>
                      <div className={styles.picChipList}>
                        {item.picMcu?.length ? item.picMcu.map((akun) => <span className={styles.picChip} key={akun.id}>{akun.name}</span>) : <span className={styles.picBelumAda}>Belum ada PIC tambahan</span>}
                      </div>
                      {adalahHc ? <button type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.picAturButton}`} onClick={() => { setDepartemenPic(item); setAkunPicDipilih(item.picMcu?.map((akun) => akun.id) ?? []); setCariPic(''); }}>
                        <Users size={14} />{item.picMcu?.length ? 'Ubah PIC' : 'Pilih PIC'}{item.picMcu?.length ? <span className={styles.picCount}>{item.picMcu.length}</span> : null}
                      </button> : null}
                    </div>
                  </td>
                  <td>{item._count?.karyawan ?? 0}</td>
                  <td><BadgeStatus nilai={item.aktif ? 'AKTIF' : 'RESIGN'} teks={item.aktif ? 'Aktif' : 'Nonaktif'} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      {departemenPic ? <Dialog
        judul={`Pilih PIC MCU · ${departemenPic.namaDepartemen}`}
        keterangan="Pilih satu atau beberapa PIC dari departemen ini. Akses MCU mereka hanya berlaku untuk departemen yang ditugaskan."
        lebar onTutup={() => setDepartemenPic(null)}
        aksi={<><button type="button" className={`${styles.tombol} ${styles.tombolNetral}`} onClick={() => setDepartemenPic(null)} disabled={proses}>Batal</button><button type="button" className={styles.tombol} onClick={() => void simpanPicMcu()} disabled={proses}>{proses ? 'Menyimpan...' : `Simpan ${akunPicDipilih.length} PIC`}</button></>}
      >
        <div className={styles.picPickerToolbar}><input className={styles.input} placeholder="Cari nama, NRP, departemen, atau jabatan..." value={cariPic} onChange={(event) => setCariPic(event.target.value)} /><span className={styles.picSelectedCount}>{akunPicDipilih.length} dipilih</span></div>
        <div className={styles.picPickerList}>
          {kandidatPicTampil.length ? kandidatPicTampil.map((akun) => {
            const checked = akunPicDipilih.includes(akun.id);
            return <label key={akun.id} className={`${styles.picPickerOption} ${checked ? styles.picPickerOptionSelected : ''}`}>
              <input type="checkbox" checked={checked} onChange={() => setAkunPicDipilih((current) => checked ? current.filter((id) => id !== akun.id) : [...current, akun.id])} />
              <span className={styles.picPickerIdentity}><strong>{akun.name}</strong><small style={{ color: '#64748b' }}>{[akun.nrp, akun.jabatan, akun.departemen].filter(Boolean).join(' · ') || akun.role}</small></span>
            </label>;
          }) : <Kosong judul="Akun tidak ditemukan" keterangan="Cari akun karyawan atau Group Leader yang aktif." />}
        </div>
      </Dialog> : null}

      {dialogDept ? <Dialog judul="Tambah Departemen" onTutup={() => setDialogDept(false)} aksi={<><button type="button" className={`${styles.tombol} ${styles.tombolNetral}`} onClick={() => setDialogDept(false)} disabled={proses}>Batal</button><button type="button" className={styles.tombol} onClick={() => void tambahDepartemen()} disabled={proses || !namaDept.trim()}>{proses ? 'Menyimpan...' : 'Simpan'}</button></>}>
        <div className={styles.formGrid}><Field label="Nama Departemen" lebar><input className={styles.input} value={namaDept} onChange={(event) => setNamaDept(event.target.value)} /></Field></div>
      </Dialog> : null}
    </>
  );
}
