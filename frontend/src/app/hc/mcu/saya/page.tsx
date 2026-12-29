'use client';

import Link from 'next/link';
import { ArrowLeft, CalendarDays, Download, FileCheck2, FileImage, RefreshCw, Stethoscope, Upload, UserRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { BadgeStatus, Kosong, Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  labelStatus,
  mcuApi,
  unduhBerkas,
  type FollowUp,
  type HasilMcuSaya,
  type InduksiUlang,
  type JadwalMcu,
  type RekomendasiSaya,
} from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

function tanggalHariIniWita() {
  const bagian = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const nilai = Object.fromEntries(bagian.map((item) => [item.type, item.value]));
  return `${nilai.year}-${nilai.month}-${nilai.day}`;
}

export default function McuSayaPage() {
  const { profil } = useMcu();
  const [jadwal, setJadwal] = useState<JadwalMcu[]>([]);
  const [hasil, setHasil] = useState<HasilMcuSaya[]>([]);
  const [rekomendasi, setRekomendasi] = useState<RekomendasiSaya['rekomendasi']>([]);
  const [followUp, setFollowUp] = useState<FollowUp[]>([]);
  const [induksi, setInduksi] = useState<InduksiUlang[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [prosesFu, setProsesFu] = useState<number | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);
    try {
      const [daftarJadwal, daftarHasil, ringkasanRekomendasi, daftarFu, daftarInduksi] = await Promise.all([
        mcuApi.ambil<JadwalMcu[]>('/jadwal/saya'),
        mcuApi.ambil<HasilMcuSaya[]>('/hasil/saya'),
        mcuApi.ambil<RekomendasiSaya>('/rekomendasi/saya'),
        mcuApi.ambil<FollowUp[]>('/follow-up/saya'),
        mcuApi.ambil<InduksiUlang[]>('/induksi-ulang/saya'),
      ]);
      setJadwal(daftarJadwal);
      setHasil(daftarHasil);
      setRekomendasi(ringkasanRekomendasi.rekomendasi);
      setFollowUp(daftarFu);
      setInduksi(daftarInduksi);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => { void muat(); }, [muat]);

  async function unggahHasilFu(id: number, file: File | undefined) {
    if (!file) return;
    setProsesFu(id);
    setGalat(null);
    setSukses(null);
    try {
      await mcuApi.unggah(`/follow-up/${id}/unggah-hasil-saya`, file);
      setSukses('Hasil Follow Up pribadi berhasil dikirim untuk direview dokter.');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProsesFu(null);
    }
  }

  async function unduhRekomendasi(id: number, jenis: string, nama: string) {
    setGalat(null);
    try {
      await unduhBerkas(`/rekomendasi/${id}/berkas/${jenis}`, nama);
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  async function unduhRujukan(id: number) {
    setGalat(null);
    try {
      await unduhBerkas(`/rekomendasi/${id}/surat-rujukan`, 'Surat Rujukan MCU');
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  const karyawan = profil?.karyawan;
  if (!karyawan) {
    return <Pesan jenis="error">Akun ini belum tertaut ke data karyawan. Hubungi Admin HC agar data MCU pribadi dapat ditampilkan.</Pesan>;
  }

  return <>
    <div className={styles.breadcrumb}>
      <Link href="/hc/mcu">MCU Periodik</Link><span>/</span><strong>MCU Saya</strong>
    </div>
    <div className={styles.pageHead}>
      <div className={styles.pageTitle}>
        <span className={styles.pageIcon}><UserRound size={25} /></span>
        <div><h1>MCU Saya</h1><p>Jadwal dan proses MCU pribadi Anda. Akses pengelolaan MCU departemen tetap tersedia di menu Admin Dept.</p></div>
      </div>
      <Link href="/hc/mcu" className={`${styles.tombol} ${styles.tombolNetral}`}><ArrowLeft size={15} /> Kembali ke MCU</Link>
    </div>
    {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
    {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}
    <Panel judul={`${karyawan.nama} · ${karyawan.nik}`} keterangan={`${karyawan.departemen?.namaDepartemen ?? '-'} · ${karyawan.jabatan ?? 'Jabatan belum diisi'}`}>
      {memuat ? <Memuat /> : <div className={styles.mcuSayaGrid}>
        <section className={styles.mcuSayaSection}>
          <h2><CalendarDays size={17} /> Jadwal MCU</h2>
          {jadwal.length ? jadwal.map((item) => <article className={styles.mcuSayaRow} key={item.id}>
            <div><strong>{formatTanggal(item.tanggalMcu)}</strong><small>{item.jenisMcu} · {item.klinik?.namaKlinik ?? 'Klinik belum ditentukan'}</small>
              {item.ikutAntreanUmum ? <small>Antrean: ikut antrean umum</small> : item.nomorAntrian ? <small>Nomor antrean: {item.nomorAntrian}</small> : null}
            </div>
            <BadgeStatus nilai={labelStatus(item.statusPendaftaran)} />
          </article>) : <Kosong judul="Belum ada jadwal MCU" keterangan="Jadwal pribadi akan terlihat di sini setelah didaftarkan." />}
        </section>
        <section className={styles.mcuSayaSection}>
          <h2><FileCheck2 size={17} /> Hasil MCU</h2>
          {hasil.length ? hasil.map((item) => <article className={styles.mcuSayaRow} key={item.id}>
            <div><strong>{formatTanggal(item.jadwalMcu.tanggalMcu)}</strong><small>{item.namaFileAsli ?? 'Hasil MCU'}</small></div>
            <BadgeStatus nilai={labelStatus(item.statusReview)} />
          </article>) : <Kosong judul="Belum ada hasil MCU" keterangan="Hasil akan muncul setelah klinik mengirimkannya." />}
        </section>
        <section className={styles.mcuSayaSection}>
          <h2><Stethoscope size={17} /> Rekomendasi Dokter</h2>
          {rekomendasi.length ? rekomendasi.map((item) => <article className={styles.mcuSayaRecommendation} key={item.id}>
            <div className={styles.mcuSayaRow}>
              <div><strong>{labelStatus(item.status)} · Siklus {item.siklusKe}</strong><small>Diteruskan {formatTanggal(item.diteruskanKeKaryawanAt)}{item.dokter?.name ? ` · Dokter ${item.dokter.name}` : ''}</small></div>
            </div>
            {item.catatanMedisTerbatas ? <p className={styles.mcuSayaNote}>{item.catatanMedisTerbatas}</p> : null}
            <div className={styles.mcuSayaFiles}>
              {item.filePdfRekomendasi ? <button type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => void unduhRekomendasi(item.id, 'rekomendasi', 'PDF Rekomendasi MCU')}><Download size={13} /> Rekomendasi</button> : null}
              {(item.filePdfTambahan ?? []).map((_, index) => <button key={`pdf-${index}`} type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => void unduhRekomendasi(item.id, `rekomendasi-${index + 2}`, `PDF Rekomendasi ${index + 2}`)}><Download size={13} /> PDF {index + 2}</button>)}
              {item.suratRujukanFu ? <button type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => void unduhRujukan(item.id)}><Download size={13} /> Surat Rujukan</button> : null}
              {item.fileCof ? <button type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => void unduhRekomendasi(item.id, 'cof', 'COF MCU')}><Download size={13} /> COF</button> : null}
              {(item.fileCofTambahan ?? []).map((_, index) => <button key={`cof-${index}`} type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => void unduhRekomendasi(item.id, `cof-${index + 2}`, `COF ${index + 2}`)}><Download size={13} /> COF {index + 2}</button>)}
              {item.fileSuk ? <button type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => void unduhRekomendasi(item.id, 'suk', 'SUK MCU')}><Download size={13} /> SUK</button> : null}
              {(item.fileSukTambahan ?? []).map((_, index) => <button key={`suk-${index}`} type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => void unduhRekomendasi(item.id, `suk-${index + 2}`, `SUK ${index + 2}`)}><Download size={13} /> SUK {index + 2}</button>)}
            </div>
          </article>) : <Kosong judul="Belum ada rekomendasi" keterangan="Rekomendasi dokter akan tampil setelah hasil MCU direview." />}
        </section>
        <section className={styles.mcuSayaSection}>
          <h2><RefreshCw size={17} /> Follow Up</h2>
          {followUp.length ? followUp.map((item) => <article className={styles.mcuSayaRow} key={item.id}>
            <div><strong>FU siklus {item.siklusKe} · {labelStatus(item.status)}</strong><small>{item.tanggalPilihanKaryawan ? `Jadwal ${formatTanggal(item.tanggalPilihanKaryawan)}` : `Batas ${formatTanggal(item.batasWaktuFu)}`}</small></div>
            {item.status === 'TERJADWAL' && item.tanggalPilihanKaryawan ? (() => {
              const bisaUpload = item.tanggalPilihanKaryawan.slice(0, 10) <= tanggalHariIniWita();
              return bisaUpload ? <label className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}>
                <Upload size={14} /> {prosesFu === item.id ? 'Mengunggah...' : 'Upload hasil FU'}
                <input hidden type="file" accept=".pdf,image/*" disabled={prosesFu === item.id} onChange={(event) => { void unggahHasilFu(item.id, event.target.files?.[0]); event.currentTarget.value = ''; }} />
              </label> : <span className={styles.redup}>Upload tersedia mulai {formatTanggal(item.tanggalPilihanKaryawan)}</span>;
            })() : null}
          </article>) : <Kosong judul="Tidak ada Follow Up" keterangan="Kasus Follow Up pribadi akan tampil di sini jika ada." />}
        </section>
        <section className={styles.mcuSayaSection}>
          <h2><FileImage size={17} /> Re-induksi &amp; Berkas</h2>
          {induksi.length ? induksi.map((item) => <article className={styles.mcuSayaRow} key={item.id}>
            <div><strong>Pengajuan {formatTanggal(item.tanggalDaftar)}</strong><small>{labelStatus(item.status)}</small></div>
            {(/\bOPERATOR\b/i.test(item.karyawan.jabatan ?? '') && item.status !== 'SELESAI') || item.fileLampiran || (item.fileLampiranTambahan?.length ?? 0) > 0 ? <Link href="/hc/mcu/dokumen-saya" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}>
              {/\bOPERATOR\b/i.test(item.karyawan.jabatan ?? '') && item.status !== 'SELESAI' ? 'Lengkapi SIM/JMO' : 'Lihat berkas'}
            </Link> : null}
          </article>) : <Kosong judul="Belum ada pengajuan re-induksi" keterangan="Admin Departemen akan mendaftarkan re-induksi jika diperlukan." />}
        </section>
      </div>}
    </Panel>
  </>;
}
