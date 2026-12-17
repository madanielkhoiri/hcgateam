'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/rekomendasi/page.tsx
// FUNGSI: Review Dokter, rekomendasi FIT/FU, surat rujukan,
//         dan penerusan rekomendasi ke karyawan
// Referensi: Bagian 4.5 & 4.6 alur-workflow-mcu-periodik-v3.md
// ==================================================

import Link from 'next/link';
import {
  Check,
  ClipboardCheck,
  Download,
  FileText,
  Pencil,
  Send,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  Field,
  Kosong,
  Memuat,
  Panel,
  Pesan,
  PilihBerkas,
  UmurAntrean,
  ChipFilter,
  KaryawanSel,
  KotakCari,
  PaginasiMcu,
  Pil,
  TanggalKalender,
  TabMcu,
  barisWarna,
  hariSejak,
  tanggalPendek,
  warnaRekomendasi,
  warnaUmur,
  waktuPendek,
} from '@/components/mcu/mcu-ui';
import {
  labelStatus,
  mcuApi,
  unduhBerkas,
  type HasilHalaman,
  type Rekomendasi,
  type RekomendasiSaya,
  type StatusRekomendasi,
} from '@/lib/mcu-api';
import { useMcu } from '../layout';
import { compressImage } from '@/lib/compress-image';
import styles from '../mcu.module.css';

const UKURAN_HALAMAN = 20;

// ==================================================
// HALAMAN — pilih tampilan sesuai role akun.
// Petugas (HC/Admin Dept/Dokter) dapat konsol admin lengkap; Karyawan
// (dan role lain tanpa akses admin) dapat ringkasan status miliknya
// sendiri saja lewat endpoint /rekomendasi/saya.
// ==================================================

export default function RekomendasiPage() {
  const { punyaPeran } = useMcu();
  const adalahPetugas = punyaPeran('HC', 'ADMIN_DEPT', 'DOKTER');

  if (!adalahPetugas) {
    return <RekomendasiSayaPage />;
  }

  return <RekomendasiAdminPage />;
}

// ==================================================
// TAMPILAN KARYAWAN — status FIT/Follow Up miliknya sendiri beserta
// catatan & PDF rekomendasi Dokter (nama penyakit tetap HC & Dokter saja). Data dari GET /mcu/rekomendasi/saya, yang
// server-nya sudah membatasi ke karyawan pemilik akun (lihat
// McuRekomendasiService.rekomendasiKaryawan).
// ==================================================

function RekomendasiSayaPage() {
  const [data, setData] = useState<RekomendasiSaya | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    let aktif = true;

    mcuApi
      .ambil<RekomendasiSaya>('/rekomendasi/saya')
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
  }, []);

  async function unduhRujukan(item: RekomendasiSaya['rekomendasi'][number]) {
    setGalat(null);

    try {
      await unduhBerkas(`/rekomendasi/${item.id}/surat-rujukan`, 'Surat Rujukan MCU');
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  async function unduhPendukung(id: number, jenis: string) {
    setGalat(null);
    const nama =
      jenis === 'cof' ? 'COF MCU' : jenis === 'suk' ? 'SUK MCU' : `PDF Rekomendasi Dokter${jenis.replace('rekomendasi', '')}`;
    try {
      await unduhBerkas(`/rekomendasi/${id}/berkas/${jenis}`, nama);
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Rekomendasi Saya</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <Stethoscope size={26} />
          </span>

          <div>
            <h1>Rekomendasi MCU Saya</h1>
            <p>Keputusan Dokter atas hasil MCU Anda beserta catatan dan PDF-nya.</p>
          </div>
        </div>

      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      <Panel judul="Riwayat Rekomendasi">
        {memuat ? (
          <Memuat />
        ) : !data || data.rekomendasi.length === 0 ? (
          <Kosong
            judul="Belum ada rekomendasi"
            keterangan="Rekomendasi muncul di sini setelah HC meneruskan hasil review Dokter ke akun Anda."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Tanggal MCU</th>
                  <th>Status</th>
                  <th>Rekomendasi Dokter</th>
                  <th>Diteruskan</th>
                  <th>Berkas</th>
                </tr>
              </thead>

              <tbody>
                {data.rekomendasi.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <TanggalKalender
                        tanggal={item.hasilMcu.jadwalMcu.tanggalMcu}
                        sub={labelStatus(item.hasilMcu.jadwalMcu.jenisMcu)}
                      />
                    </td>

                    <td>
                      <Pil warna={warnaRekomendasi(item.status)}>{labelStatus(item.status)}</Pil>
                      <span className={styles.subKecil}>{item.siklusKe > 1 ? `FU ke-${item.siklusKe - 1}` : 'MCU'}</span>
                    </td>

                    <td style={{ maxWidth: 360 }}>
                      {item.catatanMedisTerbatas ? (
                        <div style={{ whiteSpace: 'pre-line', fontSize: 13 }}>{item.catatanMedisTerbatas}</div>
                      ) : (
                        <span style={{ color: '#4a5768' }}>Tidak ada catatan tertulis</span>
                      )}
                      {item.dokter ? (
                        <div style={{ fontSize: 11, color: '#4a5768', marginTop: 4 }}>Dokter: {item.dokter.name}</div>
                      ) : null}
                    </td>

                    <td>
                      {item.diteruskanKeKaryawanAt ? tanggalPendek(item.diteruskanKeKaryawanAt) : <span className={styles.redup}>-</span>}
                    </td>

                    <td>
                      {item.suratRujukanFu ||
                      item.fileCof ||
                      item.fileSuk ||
                      item.filePdfRekomendasi ||
                      (item.filePdfTambahan ?? []).length > 0 ||
                      (item.fileCofTambahan ?? []).length > 0 ||
                      (item.fileSukTambahan ?? []).length > 0 ? (
                        <div className={styles.rowAksi}>
                          {item.filePdfRekomendasi ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => unduhPendukung(item.id, 'rekomendasi')}
                            >
                              <Download size={12} />
                              PDF Rekomendasi
                            </button>
                          ) : null}
                          {(item.filePdfTambahan ?? []).map((_, index) => (
                            <button
                              key={index}
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => unduhPendukung(item.id, `rekomendasi-${index + 2}`)}
                            >
                              <Download size={12} />
                              PDF {index + 2}
                            </button>
                          ))}
                          {item.suratRujukanFu ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => unduhRujukan(item)}
                            >
                              <Download size={12} />
                              Surat Rujukan
                            </button>
                          ) : null}
                          {item.fileCof ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => unduhPendukung(item.id, 'cof')}
                            >
                              <Download size={12} />
                              COF
                            </button>
                          ) : null}
                          {(item.fileCofTambahan ?? []).map((_, index) => <button key={`cof-${index}`} type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => unduhPendukung(item.id, `cof-${index + 2}`)}><Download size={12}/> COF {index + 2}</button>)}
                          {item.fileSuk ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => unduhPendukung(item.id, 'suk')}
                            >
                              <Download size={12} />
                              SUK
                            </button>
                          ) : null}
                          {(item.fileSukTambahan ?? []).map((_, index) => <button key={`suk-${index}`} type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => unduhPendukung(item.id, `suk-${index + 2}`)}><Download size={12}/> SUK {index + 2}</button>)}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {data?.rekomendasi.some(
        (item) => item.status === 'FOLLOW_UP' && item.followUp?.status !== 'SELESAI',
      ) ? (
        <Pesan jenis="info">
          Anda memiliki Follow Up yang perlu ditindaklanjuti — silakan buka
          menu <strong>Follow Up</strong> untuk memilih tanggal pelaksanaan
          sesuai batas waktu dari HC.
        </Pesan>
      ) : null}
    </>
  );
}

type AntreanHasil = {
  id: number;
  tanggalUpload: string;
  statusReview: string;
  jadwalMcu: {
    id: number;
    tanggalMcu: string;
    karyawan: { id: number; nik: string; nama: string };
    departemen: { id: number; namaDepartemen: string };
  };
};

type AntreanHasilFu = {
  id: number;
  tanggalSubmit: string;
  followUp: {
    id: number;
    siklusKe: number;
    karyawan: { id: number; nik: string; nama: string };
    rekomendasi: {
      id: number;
      siklusKe: number;
      hasilMcuId: number;
      catatanMedisTerbatas: string | null;
    };
  };
};

/** Tanggal hari ini (WITA) "YYYY-MM-DD" untuk batas minimal input tanggal. */
function hariIniLokal() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
}

function RekomendasiAdminPage() {
  const { punyaPeran } = useMcu();
  const lihatRiwayat = punyaPeran('HC', 'DOKTER', 'SHE', 'ADMIN_DEPT');
  const adalahDokter = punyaPeran('DOKTER');
  const bolehTeruskan = punyaPeran('ADMIN_DEPT', 'HC');
  // Nama penyakit = data medis: hanya HC & Dokter (backend juga mengosongkannya untuk peran lain).
  const bolehLihatPenyakit = punyaPeran('HC', 'DOKTER');
  // Dokter & HC boleh mengoreksi/menghapus rekomendasi yang salah input.
  const bolehKoreksi = punyaPeran('HC', 'DOKTER');
  const [rekomEdit, setRekomEdit] = useState<Rekomendasi | null>(null);

  const [rekomendasi, setRekomendasi] = useState<Rekomendasi[]>([]);
  const [antrean, setAntrean] = useState<AntreanHasil[]>([]);
  const [antreanFu, setAntreanFu] = useState<AntreanHasilFu[]>([]);

  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  // Dialog review: dipakai untuk review awal maupun review ulang hasil FU.
  const [reviewTerbuka, setReviewTerbuka] = useState(false);
  const [hasilMcuId, setHasilMcuId] = useState<number | null>(null);
  const [hasilFuAsalId, setHasilFuAsalId] = useState<number | null>(null);
  const [namaPasien, setNamaPasien] = useState('');

  const [status, setStatus] = useState<StatusRekomendasi>('FIT');
  const [catatan, setCatatan] = useState('');
  const [penyakit, setPenyakit] = useState('');
  // Rentang pelaksanaan Follow Up (dari - sampai tanggal) ditentukan Dokter.
  const [fuMulai, setFuMulai] = useState('');
  const [fuSampai, setFuSampai] = useState('');
  const hariFu =
    fuMulai && fuSampai
      ? Math.round((new Date(fuSampai).getTime() - new Date(fuMulai).getTime()) / 86_400_000) + 1
      : null;
  const rentangFuSalah = hariFu !== null && hariFu < 1;
  const [filePdfRekomendasi, setFilePdfRekomendasi] = useState<string | null>(
    null,
  );
  // PDF rekomendasi tambahan - jumlahnya tidak dibatasi.
  const [pdfTambahan, setPdfTambahan] = useState<Array<{ path: string; nama: string }>>([]);
  const [suratRujukanFu, setSuratRujukanFu] = useState<string | null>(null);
  const [fileCof, setFileCof] = useState<string | null>(null);
  const [fileSuk, setFileSuk] = useState<string | null>(null);
  const [cofTambahan, setCofTambahan] = useState<Array<{ path: string; nama: string }>>([]);
  const [sukTambahan, setSukTambahan] = useState<Array<{ path: string; nama: string }>>([]);
  const [mengunggah, setMengunggah] = useState<string | null>(null);

  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [filterTahun, setFilterTahun] = useState('');
  const [halaman, setHalaman] = useState(1);
  const [totalRekomendasi, setTotalRekomendasi] = useState(0);
  const [tab, setTab] = useState<'antrean' | 'ulang' | 'terbit'>(adalahDokter ? 'antrean' : 'terbit');
  const [jumlah, setJumlah] = useState<{ semua: number; fit: number; fu: number; unfit: number } | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'ulang') {
      queueMicrotask(() => setTab('ulang'));
    }
  }, []);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);

    try {
      const parameter = new URLSearchParams({
        halaman: String(halaman),
        ukuranHalaman: String(UKURAN_HALAMAN),
      });

      if (filterStatus) parameter.set('status', filterStatus);
      if (filterBulan) parameter.set('bulan', filterBulan);
      if (filterTahun) parameter.set('tahun', filterTahun);
      if (cari.trim()) parameter.set('cari', cari.trim());

      // Jumlah per keputusan (tombol pilihan), mengikuti filter lain.
      const hitung = (statusRekom?: string) => {
        const p = new URLSearchParams(parameter);
        p.delete('status');
        if (statusRekom) p.set('status', statusRekom);
        p.set('halaman', '1');
        p.set('ukuranHalaman', '1');
        return mcuApi.ambil<HasilHalaman<Rekomendasi>>(`/rekomendasi?${p.toString()}`).then((h) => h.total);
      };
      void Promise.all([hitung(), hitung('FIT'), hitung('FOLLOW_UP'), hitung('UNFIT')])
        .then(([semua, fit, fu, unfit]) => setJumlah({ semua, fit, fu, unfit }))
        .catch(() => setJumlah(null));

      const [hasilRekom, daftarAntrean, daftarAntreanFu] = await Promise.all([
        mcuApi.ambil<HasilHalaman<Rekomendasi>>(`/rekomendasi?${parameter.toString()}`),
        mcuApi.ambil<AntreanHasil[]>('/rekomendasi/antrean-review'),
        mcuApi.ambil<AntreanHasilFu[]>('/follow-up/antrean-review-ulang'),
      ]);

      setRekomendasi(hasilRekom.data);
      setTotalRekomendasi(hasilRekom.total);
      setAntrean(daftarAntrean);
      setAntreanFu(daftarAntreanFu);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [cari, filterStatus, filterBulan, filterTahun, halaman]);

  useEffect(() => {
    void muat();
  }, [muat]);

  // Balik ke halaman 1 tiap kali filter berubah.
  useEffect(() => {
    setHalaman(1);
  }, [cari, filterStatus, filterBulan, filterTahun]);

  const tahunTersedia = useMemo(() => {
    const tahunSekarang = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
  }, []);

  function bukaReview(
    idHasilMcu: number,
    nama: string,
    idHasilFuAsal?: number,
  ) {
    setRekomEdit(null);
    setHasilMcuId(idHasilMcu);
    setHasilFuAsalId(idHasilFuAsal ?? null);
    setNamaPasien(nama);
    setStatus('FIT');
    setCatatan('');
    setPenyakit('');
    setFuMulai('');
    setFuSampai('');
    setFilePdfRekomendasi(null);
    setPdfTambahan([]);
    setSuratRujukanFu(null);
    setFileCof(null);
    setFileSuk(null);
    setCofTambahan([]);
    setSukTambahan([]);
    setReviewTerbuka(true);
  }

  /** Upload beberapa PDF rekomendasi tambahan sekaligus (tanpa batas jumlah). */
  async function unggahTambahan(daftar: File[]) {
    setMengunggah('tambahan');
    setGalat(null);
    try {
      for (const fileDipilih of daftar) {
        const file = fileDipilih.type.startsWith('image/')
          ? await compressImage(fileDipilih).catch(() => fileDipilih)
          : fileDipilih;
        const hasil = await mcuApi.unggah<{ path: string }>('/dokumen/rekomendasi', file);
        setPdfTambahan((lama) => [...lama, { path: hasil.path, nama: fileDipilih.name }]);
      }
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMengunggah(null);
    }
  }

  async function unggahDokumen(
    kategori: 'rekomendasi' | 'surat-rujukan' | 'cof' | 'suk',
    fileDipilih: File,
  ) {
    setMengunggah(kategori);
    setGalat(null);

    try {
      const file = fileDipilih.type.startsWith('image/')
        ? await compressImage(fileDipilih).catch(() => fileDipilih)
        : fileDipilih;

      // COF & SUK disimpan di folder dokumen rekomendasi.
      const hasil = await mcuApi.unggah<{ path: string }>(
        `/dokumen/${kategori === 'surat-rujukan' ? 'surat-rujukan' : 'rekomendasi'}`,
        file,
      );

      if (kategori === 'rekomendasi') {
        setFilePdfRekomendasi(hasil.path);
      } else if (kategori === 'cof') {
        setFileCof(hasil.path);
      } else if (kategori === 'suk') {
        setFileSuk(hasil.path);
      } else {
        setSuratRujukanFu(hasil.path);
      }
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMengunggah(null);
    }
  }

  async function unggahSertifikat(jenis: 'cof' | 'suk', daftar: File[]) {
    setMengunggah(jenis); setGalat(null);
    try {
      const hasil: Array<{ path: string; nama: string }> = [];
      for (const asli of daftar) {
        const file = asli.type.startsWith('image/') ? await compressImage(asli).catch(() => asli) : asli;
        const unggahan = await mcuApi.unggah<{ path: string }>('/dokumen/rekomendasi', file);
        hasil.push({ path: unggahan.path, nama: asli.name });
      }
      const edit = Boolean(rekomEdit);
      const setTambahan = jenis === 'cof' ? setCofTambahan : setSukTambahan;
      const nilaiUtama = jenis === 'cof' ? fileCof : fileSuk;
      const setUtama = jenis === 'cof' ? setFileCof : setFileSuk;
      const utama = !edit && !nilaiUtama ? hasil[0] : undefined;
      const tambahan = utama ? hasil.slice(1) : hasil;
      if (utama) setUtama(utama.path);
      if (tambahan.length) setTambahan((lama) => [...lama, ...tambahan]);
    } catch (error) { setGalat((error as Error).message); }
    finally { setMengunggah(null); }
  }

  /** Buka dialog review dalam mode koreksi (status FIT/FU tidak bisa diganti). */
  function bukaEdit(item: Rekomendasi) {
    setRekomEdit(item);
    setHasilMcuId(item.hasilMcu.id);
    setHasilFuAsalId(null);
    setNamaPasien(item.hasilMcu.jadwalMcu.karyawan.nama);
    setStatus(item.status);
    setCatatan(item.catatanMedisTerbatas ?? '');
    setPenyakit(item.penyakit ?? '');
    setFuMulai('');
    setFuSampai('');
    // null = tetap memakai berkas lama; terisi = berkas pengganti yang baru diupload.
    setFilePdfRekomendasi(null);
    setPdfTambahan(
      (item.filePdfTambahan ?? []).map((path) => ({ path, nama: 'tersimpan' })),
    );
    setSuratRujukanFu(null);
    setFileCof(null);
    setFileSuk(null);
    setCofTambahan((item.fileCofTambahan ?? []).map((path) => ({ path, nama: 'tersimpan' })));
    setSukTambahan((item.fileSukTambahan ?? []).map((path) => ({ path, nama: 'tersimpan' })));
    setReviewTerbuka(true);
  }

  async function simpanEdit(item: Rekomendasi) {
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.ubah(`/rekomendasi/${item.id}`, {
        catatanMedisTerbatas: catatan.trim(),
        ...(item.status !== 'FIT' ? { penyakit: penyakit.trim() } : {}),
        ...(item.status === 'FOLLOW_UP' && fuMulai ? { fuMulai } : {}),
        ...(item.status === 'FOLLOW_UP' && fuSampai ? { fuSampai } : {}),
        ...(filePdfRekomendasi ? { filePdfRekomendasi } : {}),
        filePdfTambahan: pdfTambahan.map((berkas) => berkas.path),
        ...(item.status === 'FOLLOW_UP' && suratRujukanFu ? { suratRujukanFu } : {}),
        ...(item.status === 'FIT' && fileCof ? { fileCof } : {}),
        ...(item.status === 'FIT' && fileSuk ? { fileSuk } : {}),
        ...(item.status === 'FIT' ? { fileCofTambahan: cofTambahan.map((b) => b.path), fileSukTambahan: sukTambahan.map((b) => b.path) } : {}),
      });
      setSukses(`Rekomendasi ${namaPasien} berhasil dikoreksi.`);
      setReviewTerbuka(false);
      setRekomEdit(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function hapusRekomendasi(item: Rekomendasi) {
    if (
      !confirm(
        `Hapus rekomendasi ${labelStatus(item.status)} untuk ` +
          `${item.hasilMcu.jadwalMcu.karyawan.nama}? Hasilnya akan kembali ke antrean review Dokter ` +
          'sehingga bisa direkomendasikan ulang.',
      )
    ) {
      return;
    }
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.hapus(`/rekomendasi/${item.id}`);
      setSukses(`Rekomendasi ${item.hasilMcu.jadwalMcu.karyawan.nama} dihapus. Hasil kembali ke antrean review.`);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function submitRekomendasi() {
    if (rekomEdit) {
      await simpanEdit(rekomEdit);
      return;
    }
    if (!hasilMcuId) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(`/rekomendasi/hasil/${hasilMcuId}/submit`, {
        status,
        catatanMedisTerbatas: catatan.trim() || undefined,
        penyakit: status !== 'FIT' ? penyakit.trim() : undefined,
        fuMulai: status === 'FOLLOW_UP' ? fuMulai : undefined,
        fuSampai: status === 'FOLLOW_UP' ? fuSampai : undefined,
        filePdfRekomendasi: filePdfRekomendasi ?? undefined,
        filePdfTambahan: pdfTambahan.length ? pdfTambahan.map((berkas) => berkas.path) : undefined,
        suratRujukanFu: status === 'FOLLOW_UP' ? (suratRujukanFu ?? undefined) : undefined,
        fileCof: status === 'FIT' ? (fileCof ?? undefined) : undefined,
        fileSuk: status === 'FIT' ? (fileSuk ?? undefined) : undefined,
        fileCofTambahan: status === 'FIT' ? cofTambahan.map((b) => b.path) : undefined,
        fileSukTambahan: status === 'FIT' ? sukTambahan.map((b) => b.path) : undefined,
        hasilFollowUpAsalId: hasilFuAsalId ?? undefined,
      });

      setSukses(
        status === 'FIT'
          ? `Rekomendasi FIT untuk ${namaPasien} tersimpan. HC & Admin Dept sudah dinotifikasi.`
          : status === 'UNFIT'
            ? `${namaPasien} dinyatakan UNFIT dan otomatis masuk daftar Tidak Boleh Bekerja. HC & Admin Dept sudah dinotifikasi.`
            : `Rekomendasi Follow Up untuk ${namaPasien} tersimpan beserta surat rujukan.`,
      );

      setReviewTerbuka(false);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function teruskan(item: Rekomendasi) {
    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(`/rekomendasi/${item.id}/teruskan`);

      setSukses(
        `Rekomendasi diteruskan ke ${item.hasilMcu.jadwalMcu.karyawan.nama}. ` +
          'Karyawan melihat status, catatan & PDF rekomendasi Dokter (tanpa nama penyakit).',
      );

      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function unduhRujukan(item: Rekomendasi) {
    setGalat(null);

    try {
      await unduhBerkas(`/rekomendasi/${item.id}/surat-rujukan`, 'Surat Rujukan MCU');
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  /** Buka file hasil yang sedang direview (hasil MCU atau hasil FU). */
  async function bukaFileHasil(idHasilMcu: number, nama: string, idHasilFu?: number | null) {
    setGalat(null);
    try {
      await unduhBerkas(
        idHasilFu ? `/follow-up/hasil/${idHasilFu}/file` : `/hasil/${idHasilMcu}/file`,
        `${idHasilFu ? 'Hasil Follow Up' : 'Hasil MCU'} - ${nama}`,
      );
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  async function unduhPendukung(item: Rekomendasi, jenis: string) {
    setGalat(null);
    const nama =
      jenis === 'cof' ? 'COF MCU' : jenis === 'suk' ? 'SUK MCU' : `PDF Rekomendasi Dokter${jenis.replace('rekomendasi', '')}`;
    try {
      await unduhBerkas(`/rekomendasi/${item.id}/berkas/${jenis}`, `${nama} ${item.hasilMcu.jadwalMcu.karyawan.nama}`);
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Rekomendasi Dokter</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <ClipboardCheck size={26} />
          </span>

          <div>
            <h1>Rekomendasi Dokter</h1>
            <p>Review hasil MCU dan hasil Follow Up, lalu tetapkan FIT, Follow Up, atau UNFIT.</p>
          </div>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      <TabMcu
        tabs={[
          { kunci: 'antrean', label: 'Antrean Review', jumlah: antrean.length, merah: true },
          { kunci: 'ulang', label: 'Review Ulang Hasil FU', jumlah: antreanFu.length, merah: true },
          { kunci: 'terbit', label: 'Sudah Direkomendasi', jumlah: jumlah?.semua },
        ]}
        aktif={tab}
        onGanti={(kunci) => setTab(kunci as 'antrean' | 'ulang' | 'terbit')}
      />

      {tab === 'antrean' ? (
      <Panel>
        {memuat ? (
          <Memuat />
        ) : antrean.length === 0 ? (
          <Kosong
            judul="Antrean kosong"
            keterangan="Seluruh hasil MCU yang masuk sudah direview Dokter."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Tanggal MCU</th>
                  <th>Upload Hasil</th>
                  <th>Menunggu</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {[...antrean].sort((a, b) => a.tanggalUpload.localeCompare(b.tanggalUpload)).map((item) => {
                  const hari = hariSejak(item.tanggalUpload);
                  const warna = warnaUmur(hari);
                  return (
                  <tr key={item.id} {...barisWarna(warna)}>
                    <td>
                      <KaryawanSel
                        karyawanId={item.jadwalMcu.karyawan.id}
                        nama={item.jadwalMcu.karyawan.nama}
                        aktif={lihatRiwayat}
                        sub={`${item.jadwalMcu.karyawan.nik} · ${item.jadwalMcu.departemen.namaDepartemen}`}
                      />
                    </td>

                    <td>{tanggalPendek(item.jadwalMcu.tanggalMcu)}</td>
                    <td>{waktuPendek(item.tanggalUpload)}</td>

                    <td>
                      <Pil warna={warna}>{hari <= 0 ? 'Hari ini' : `${hari} hari`}</Pil>
                      {item.statusReview === 'DIREVIEW' ? <span className={styles.subKecil}>Sedang direview</span> : null}
                    </td>

                    <td>
                      <div className={styles.rowAksi}>
                      <button
                        type="button"
                        className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                        onClick={() => void bukaFileHasil(item.id, item.jadwalMcu.karyawan.nama)}
                        title="Lihat file hasil MCU"
                        aria-label="Lihat file hasil MCU"
                      >
                        <FileText size={14} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.tombol} ${styles.tombolKecil}`}
                        onClick={() =>
                          bukaReview(item.id, item.jadwalMcu.karyawan.nama)
                        }
                        disabled={!adalahDokter}
                      >
                        <Stethoscope size={14} />
                        Review &amp; Submit
                      </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      ) : null}

      {tab === 'ulang' ? (
      <Panel>
        {memuat ? (
          <Memuat />
        ) : antreanFu.length === 0 ? (
          <Kosong
            judul="Tidak ada hasil FU menunggu"
            keterangan="Hasil Follow Up yang diupload akan masuk antrean ini."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Siklus FU</th>
                  <th>Submit Hasil</th>
                  <th>Catatan Sebelumnya</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {[...antreanFu].sort((a, b) => a.tanggalSubmit.localeCompare(b.tanggalSubmit)).map((item) => (
                  <tr key={item.id} {...barisWarna('kuning')}>
                    <td>
                      <KaryawanSel
                        karyawanId={item.followUp.karyawan.id}
                        nama={item.followUp.karyawan.nama}
                        aktif={lihatRiwayat}
                        sub={item.followUp.karyawan.nik}
                      />
                    </td>

                    <td><Pil warna="ungu">FU ke-{item.followUp.siklusKe}</Pil></td>
                    <td>
                      {waktuPendek(item.tanggalSubmit)}
                      <span className={styles.subKecil}>
                        <UmurAntrean sejak={item.tanggalSubmit} />
                      </span>
                    </td>

                    <td
                      style={{
                        maxWidth: 280,
                        whiteSpace: 'normal',
                        color: '#56637a',
                      }}
                    >
                      {item.followUp.rekomendasi.catatanMedisTerbatas ?? '-'}
                    </td>

                    <td>
                      <div className={styles.rowAksi}>
                      <button
                        type="button"
                        className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                        onClick={() =>
                          void bukaFileHasil(item.followUp.rekomendasi.hasilMcuId, item.followUp.karyawan.nama, item.id)
                        }
                        title="Lihat file hasil Follow Up"
                        aria-label="Lihat file hasil Follow Up"
                      >
                        <FileText size={14} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.tombol} ${styles.tombolKecil}`}
                        onClick={() =>
                          bukaReview(
                            item.followUp.rekomendasi.hasilMcuId,
                            item.followUp.karyawan.nama,
                            item.id,
                          )
                        }
                        disabled={!adalahDokter}
                      >
                        <Stethoscope size={14} />
                        Review Ulang
                      </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      ) : null}

      {tab === 'terbit' ? (
      <Panel>
        <div className={styles.filterBar}>
          <KotakCari nilai={cari} onGanti={setCari} placeholder="Cari nama atau NIK…" />

          <select
            className={styles.select}
            value={filterBulan}
            onChange={(event) => setFilterBulan(event.target.value)}
          >
            <option value="">Semua Bulan</option>
            {Array.from({ length: 12 }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {new Intl.DateTimeFormat('id-ID', {
                  month: 'long',
                }).format(new Date(2026, index, 1))}
              </option>
            ))}
          </select>

          <select
            className={styles.select}
            value={filterTahun}
            onChange={(event) => setFilterTahun(event.target.value)}
          >
            <option value="">Semua Tahun</option>
            {tahunTersedia.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <ChipFilter
            nilai={filterStatus}
            onGanti={setFilterStatus}
            opsi={[
              { nilai: '', label: 'Semua', jumlah: jumlah?.semua },
              { nilai: 'FIT', label: 'FIT', jumlah: jumlah?.fit, warna: 'hijau' },
              { nilai: 'FOLLOW_UP', label: 'Follow Up', jumlah: jumlah?.fu, warna: 'kuning' },
              { nilai: 'UNFIT', label: 'UNFIT', jumlah: jumlah?.unfit, warna: 'merah' },
            ]}
          />
        </div>

        {memuat ? (
          <Memuat />
        ) : rekomendasi.length === 0 ? (
          <Kosong
            judul="Belum ada rekomendasi"
            keterangan="Rekomendasi muncul setelah Dokter menyelesaikan review hasil MCU."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Keputusan</th>
                  {bolehLihatPenyakit ? <th>Penyakit</th> : null}
                  <th>Dokter</th>
                  <th>Diteruskan</th>
                  <th>Berkas</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {rekomendasi.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <KaryawanSel
                        karyawanId={item.hasilMcu.jadwalMcu.karyawan.id}
                        nama={item.hasilMcu.jadwalMcu.karyawan.nama}
                        aktif={lihatRiwayat}
                        sub={item.hasilMcu.jadwalMcu.departemen.namaDepartemen}
                      />
                    </td>

                    <td>
                      <Pil warna={warnaRekomendasi(item.status)}>{labelStatus(item.status)}</Pil>
                      <span className={styles.subKecil}>{item.siklusKe > 1 ? `FU ke-${item.siklusKe - 1}` : 'MCU'}</span>
                    </td>

                    {bolehLihatPenyakit ? (
                      <td>{item.status !== 'FIT' && item.penyakit ? item.penyakit : <span className={styles.redup}>–</span>}</td>
                    ) : null}

                    <td>
                      {item.dokter.name}
                      <span className={styles.subKecil}>{tanggalPendek(item.tanggalSubmit)}</span>
                    </td>

                    <td>
                      {item.diteruskanKeKaryawanAt ? (
                        <Pil warna="hijau">
                          <Check size={13} /> {tanggalPendek(item.diteruskanKeKaryawanAt)}
                        </Pil>
                      ) : (
                        <Pil warna="kuning">Belum diteruskan</Pil>
                      )}
                    </td>

                    <td>
                      <div className={styles.rowAksi} style={{ flexWrap: 'wrap', maxWidth: 220, marginInline: 'auto' }}>
                        {item.filePdfRekomendasi ? (
                          <button
                            type="button"
                            className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`}
                            onClick={() => unduhPendukung(item, 'rekomendasi')}
                            title="PDF rekomendasi Dokter"
                          >
                            <FileText size={12} />
                            PDF
                          </button>
                        ) : null}
                        {(item.filePdfTambahan ?? []).map((_, index) => (
                          <button
                            key={index}
                            type="button"
                            className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`}
                            onClick={() => unduhPendukung(item, `rekomendasi-${index + 2}`)}
                            title={`PDF rekomendasi Dokter ke-${index + 2}`}
                          >
                            <FileText size={12} />
                            PDF {index + 2}
                          </button>
                        ))}
                        {item.suratRujukanFu ? (
                          <button
                            type="button"
                            className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`}
                            onClick={() => unduhRujukan(item)}
                            title="Surat rujukan Follow Up"
                          >
                            <FileText size={12} />
                            Rujukan
                          </button>
                        ) : null}
                        {item.fileCof ? (
                          <button
                            type="button"
                            className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`}
                            onClick={() => unduhPendukung(item, 'cof')}
                            title="Certificate of Fitness"
                          >
                            <FileText size={12} />
                            COF
                          </button>
                        ) : null}
                        {(item.fileCofTambahan ?? []).map((_, index) => <button key={`cof-${index}`} type="button" className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`} onClick={() => unduhPendukung(item, `cof-${index + 2}`)}><FileText size={12}/> COF {index + 2}</button>)}
                        {item.fileSuk ? (
                          <button
                            type="button"
                            className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`}
                            onClick={() => unduhPendukung(item, 'suk')}
                            title="Surat Keterangan"
                          >
                            <FileText size={12} />
                            SUK
                          </button>
                        ) : null}
                        {(item.fileSukTambahan ?? []).map((_, index) => <button key={`suk-${index}`} type="button" className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`} onClick={() => unduhPendukung(item, `suk-${index + 2}`)}><FileText size={12}/> SUK {index + 2}</button>)}
                        {!item.suratRujukanFu && !item.filePdfRekomendasi && !(item.filePdfTambahan ?? []).length && !item.fileCof && !item.fileSuk && !(item.fileCofTambahan ?? []).length && !(item.fileSukTambahan ?? []).length ? (
                          <span className={styles.redup}>–</span>
                        ) : null}
                      </div>
                    </td>

                    <td>
                      <div className={styles.rowAksi}>
                        {bolehTeruskan && !item.diteruskanKeKaryawanAt ? (
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolKecil}`}
                            onClick={() => teruskan(item)}
                            disabled={proses}
                          >
                            <Send size={14} />
                            Teruskan
                          </button>
                        ) : null}

                        {bolehKoreksi ? (
                          <>
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                              onClick={() => bukaEdit(item)}
                              disabled={proses}
                              title="Koreksi isi rekomendasi"
                              aria-label="Koreksi isi rekomendasi"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon} ${styles.tombolIkonBahaya}`}
                              onClick={() => void hapusRekomendasi(item)}
                              disabled={proses}
                              title="Hapus rekomendasi yang salah (mis. salah pilih FIT/Follow Up)"
                              aria-label="Hapus"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        ) : null}
                        {!(bolehTeruskan && !item.diteruskanKeKaryawanAt) && !bolehKoreksi ? (
                          <span className={styles.redup}>–</span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginasiMcu
          halaman={halaman}
          total={totalRekomendasi}
          ukuran={UKURAN_HALAMAN}
          satuan="rekomendasi"
          onGanti={setHalaman}
        />
      </Panel>
      ) : null}

      {reviewTerbuka ? (
        <Dialog
          judul={
            rekomEdit
              ? `Koreksi Rekomendasi - ${namaPasien}`
              : hasilFuAsalId
                ? `Review Ulang Hasil FU - ${namaPasien}`
                : `Review Hasil MCU - ${namaPasien}`
          }
          keterangan="Catatan & PDF rekomendasi ikut terlihat oleh karyawan bersangkutan di akunnya. Nama penyakit/diagnosis hanya untuk HC & Dokter."
          onTutup={() => setReviewTerbuka(false)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setReviewTerbuka(false)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={submitRekomendasi}
                disabled={
                  proses ||
                  (!rekomEdit && status === 'FOLLOW_UP' && !suratRujukanFu) ||
                  (status !== 'FIT' && !penyakit.trim()) ||
                  (!rekomEdit && status === 'FOLLOW_UP' && (!fuMulai || !fuSampai)) ||
                  (status === 'FOLLOW_UP' && rentangFuSalah) ||
                  mengunggah !== null
                }
              >
                {proses ? 'Menyimpan...' : rekomEdit ? 'Simpan Koreksi' : 'Submit Rekomendasi'}
              </button>
            </>
          }
        >
          {hasilMcuId ? (
            <div className={styles.rowAksi} style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => void bukaFileHasil(hasilMcuId, namaPasien, hasilFuAsalId)}
              >
                <FileText size={14} />
                {hasilFuAsalId ? 'Buka File Hasil Follow Up' : 'Buka File Hasil MCU'}
              </button>
              <span style={{ fontSize: 11, color: '#56637a' }}>File dibuka di tab baru.</span>
            </div>
          ) : null}

          <div className={styles.formGrid}>
            <Field label="Keputusan Dokter" lebar>
              <select
                className={styles.select}
                value={status}
                disabled={Boolean(rekomEdit)}
                title={rekomEdit ? 'Keputusan FIT/Follow Up/UNFIT tidak bisa diubah. Hapus rekomendasi lalu review ulang bila salah pilih.' : undefined}
                onChange={(event) =>
                  setStatus(event.target.value as StatusRekomendasi)
                }
              >
                <option value="FIT">FIT - lanjut ke induksi ulang K3</option>
                <option value="FOLLOW_UP">
                  Follow Up - perlu pemeriksaan lanjutan
                </option>
                <option value="UNFIT">UNFIT - tidak layak bekerja</option>
              </select>
            </Field>

            <Field label="Catatan / Rekomendasi Dokter (terlihat oleh karyawan)" lebar>
              <textarea
                className={styles.textarea}
                value={catatan}
                onChange={(event) => setCatatan(event.target.value)}
                placeholder="Ringkasan temuan yang perlu diketahui HC & Admin Dept"
              />
            </Field>

            <Field
              label={
                rekomEdit
                  ? 'PDF Rekomendasi Dokter (kosongkan bila tidak diganti)'
                  : 'PDF Rekomendasi Dokter (opsional)'
              }
              lebar
            >
              <PilihBerkas
                onPilih={([file]) => void unggahDokumen('rekomendasi', file)}
                status={mengunggah === 'rekomendasi' ? 'mengunggah' : filePdfRekomendasi ? 'terupload' : null}
                sudahAda={rekomEdit?.filePdfRekomendasi ? 'PDF lama tersimpan - pilih file untuk mengganti' : null}
              />
            </Field>

            <Field label="PDF Rekomendasi Tambahan (opsional, boleh lebih dari satu)" lebar>
              <PilihBerkas
                multiple
                onPilih={(daftar) => void unggahTambahan(daftar)}
                status={mengunggah === 'tambahan' ? 'mengunggah' : null}
                petunjuk={
                  pdfTambahan.length
                    ? `${pdfTambahan.length} PDF tambahan - klik untuk menambah lagi`
                    : 'PDF, JPG, atau PNG - boleh pilih beberapa sekaligus'
                }
              />
              {pdfTambahan.length ? (
                <div className={styles.berkasDaftar}>
                  {pdfTambahan.map((berkas, index) => (
                    <div key={berkas.path} className={styles.berkasItem}>
                      <FileText size={14} color="#2c3a4b" />
                      <span>
                        <b>PDF {index + 2}</b> · {berkas.nama}
                      </span>
                      <button
                        type="button"
                        className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                        onClick={() =>
                          setPdfTambahan((lama) => lama.filter((lain) => lain.path !== berkas.path))
                        }
                        title="Buang PDF ini"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </Field>

            {status === 'FIT'
              ? (['cof', 'suk'] as const).map((jenis) => {
                  const terisi = jenis === 'cof' ? fileCof : fileSuk;
                  const berkasTambahan = jenis === 'cof' ? cofTambahan : sukTambahan;
                  const sudahAda = rekomEdit ? (jenis === 'cof' ? rekomEdit.fileCof : rekomEdit.fileSuk) : null;
                  const judul = jenis === 'cof' ? 'COF - Certificate of Fitness' : 'SUK - Surat Keterangan';
                  return (
                    <Field
                      key={jenis}
                      label={`${judul} (opsional, jumlah bebas)`}
                    >
                      <PilihBerkas
                        multiple
                        accept="image/*,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff,.pdf"
                        onPilih={(files) => void unggahSertifikat(jenis, files)}
                        status={mengunggah === jenis ? 'mengunggah' : terisi || berkasTambahan.length ? 'terupload' : null}
                        sudahAda={sudahAda ? 'Berkas lama tersimpan; pilih lagi untuk menambah' : null}
                        petunjuk="Pilih beberapa berkas sekaligus atau tambah lagi; PDF dan foto didukung."
                      />
                      <label className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8, cursor: 'pointer' }}>
                        Ambil foto dengan kamera
                        <input
                          hidden
                          type="file"
                          accept="image/*,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff"
                          capture="environment"
                          onChange={(event) => {
                            const files = Array.from(event.currentTarget.files ?? []);
                            if (files.length) void unggahSertifikat(jenis, files);
                            event.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {berkasTambahan.length ? <div className={styles.berkasDaftar}>{berkasTambahan.map((b, i) => <div className={styles.berkasItem} key={b.path}><FileText size={14}/><span><b>{judul} {i + 2}</b> · {b.nama}</span><button type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => (jenis === 'cof' ? setCofTambahan : setSukTambahan)((lama) => lama.filter((lain) => lain.path !== b.path))}><Trash2 size={12}/></button></div>)}</div> : null}
                    </Field>
                  );
                })
              : null}

            {status !== 'FIT' ? (
              <Field label={status === 'UNFIT' ? 'Diagnosis / Alasan UNFIT (wajib)' : 'Nama Penyakit / Diagnosis (wajib)'} lebar>
                <input
                  className={styles.input}
                  value={penyakit}
                  onChange={(event) => setPenyakit(event.target.value)}
                  maxLength={300}
                  placeholder="Contoh: Hipertensi. Jika lebih dari satu, pisahkan dengan koma"
                />
                <span style={{ fontSize: 11, color: '#4a5768' }}>
                  Dipakai untuk rekap penyakit terbanyak di dashboard MCU.
                </span>
              </Field>
            ) : null}

            {status === 'FOLLOW_UP' ? (
              <>
                <Field label={rekomEdit ? 'Follow Up dari tanggal (kosongkan bila tidak diubah)' : 'Follow Up dari tanggal (wajib)'}>
                  <input
                    className={styles.input}
                    type="date"
                    min={rekomEdit ? undefined : hariIniLokal()}
                    value={fuMulai}
                    onChange={(event) => setFuMulai(event.target.value)}
                  />
                </Field>
                <Field label={rekomEdit ? 'Sampai tanggal (kosongkan bila tidak diubah)' : 'Sampai tanggal (wajib)'}>
                  <input
                    className={styles.input}
                    type="date"
                    min={fuMulai || hariIniLokal()}
                    value={fuSampai}
                    onChange={(event) => setFuSampai(event.target.value)}
                  />
                  {hariFu !== null ? (
                    <span style={{ fontSize: 11, color: rentangFuSalah ? '#b42318' : '#0b7a4b', fontWeight: 600 }}>
                      {rentangFuSalah ? 'Tanggal akhir sebelum tanggal mulai' : `Durasi Follow Up: ${hariFu} hari`}
                    </span>
                  ) : null}
                </Field>
              </>
            ) : null}

            {status === 'FOLLOW_UP' ? (
              <Field label={rekomEdit ? 'Surat Rujukan FU (kosongkan bila tidak diganti)' : 'Surat Rujukan FU dari Dokter (wajib)'} lebar>
                <PilihBerkas
                  onPilih={([file]) => void unggahDokumen('surat-rujukan', file)}
                  status={mengunggah === 'surat-rujukan' ? 'mengunggah' : suratRujukanFu ? 'terupload' : null}
                  sudahAda={rekomEdit?.suratRujukanFu ? 'Surat rujukan lama tersimpan - pilih file untuk mengganti' : null}
                />
              </Field>
            ) : null}
          </div>

          {status === 'UNFIT' ? (
            <div style={{ marginTop: 12 }}>
              <Pesan jenis="error">
                UNFIT berarti karyawan tidak layak bekerja: tidak ada Follow Up
                maupun induksi ulang. Karyawan otomatis masuk daftar Tidak Boleh
                Bekerja, dan HC &amp; Admin Dept mendapat notifikasi untuk tindak
                lanjut (mis. proses kepegawaian).
              </Pesan>
            </div>
          ) : null}

          {status === 'FOLLOW_UP' ? (
            <div style={{ marginTop: 12 }}>
              <Pesan jenis="info">
                Rekomendasi Follow Up otomatis membuat kasus FU dengan rentang
                tanggal di atas. Admin Dept karyawan mendapat WA untuk mengajukan
                tanggal &amp; klinik FU di dalam rentang tersebut; klinik lalu
                mengupload hasilnya untuk Anda review ulang.
              </Pesan>
            </div>
          ) : null}
        </Dialog>
      ) : null}
    </>
  );
}
