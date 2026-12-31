'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/induksi-ulang/page.tsx
// FUNGSI: Pengajuan, persetujuan & pelaksanaan induksi ulang K3 setelah FIT
// Referensi: Bagian 4.10 alur-workflow-mcu-periodik-v3.md
// Alur: Admin Dept ajukan tanggal (+lampiran) -> SHE setujui/tolak
//       -> Admin Dept upload bukti -> SHE verifikasi (Selesai) / tolak.
// ==================================================

import Link from 'next/link';
import {
  CalendarPlus,
  CheckCircle2,
  Download,
  FileText,
  GraduationCap,
  Plus,
  Send,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  Field,
  Kosong,
  Memuat,
  Panel,
  Pesan,
  PilihCari,
  ChipFilter,
  KaryawanSel,
  KotakCari,
  Pil,
  TabMcu,
  TahapStatus,
  barisWarna,
  tanggalPendek,
  waktuPendek,
  type WarnaMcu,
} from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  formatWaktu,
  mcuApi,
  unduhBerkas,
  type InduksiUlang,
  type Karyawan,
} from '@/lib/mcu-api';
import { compressImage } from '@/lib/compress-image';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

/** Tanggal hari ini (WITA) "YYYY-MM-DD" untuk batas minimal input tanggal. */
function hariIniLokal() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
}
function minimalH7() {
  const [y, m, d] = hariIniLokal().split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 7));
  return t.toISOString().slice(0, 10);
}
function jadwalValid(nilai: string) {
  if (!nilai || nilai < minimalH7()) return false;
  return [0, 2, 4].includes(new Date(`${nilai}T12:00:00Z`).getUTCDay());
}

type RekomFitMenunggu = {
  id: number;
  tanggalSubmit: string;
  siklusKe: number;
  hasilMcu: {
    jadwalMcu: {
      id: number;
      tanggalMcu: string;
      karyawan: { id: number; nik: string; nama: string; jabatan?: string | null };
      departemen: { id: number; namaDepartemen: string };
    };
  };
};

type DialogTolak = { item: InduksiUlang; jenis: 'jadwal' | 'bukti' };

const MENUNGGU_KEPUTUSAN = ['MENUNGGU', 'DIAJUKAN'];
const BOLEH_AJUKAN_ULANG = ['MENUNGGU', 'DIAJUKAN', 'DITOLAK', 'TERJADWAL'];

/** Tahap induksi: Diajukan → Disetujui SHE → Bukti diupload → Selesai. */
function tahapInduksi(status: string): { teks: string; warna: WarnaMcu; langkah: number } {
  switch (status) {
    case 'SELESAI':
      return { teks: 'Selesai', warna: 'hijau', langkah: 4 };
    case 'MENUNGGU_VERIFIKASI':
      return { teks: 'Verifikasi bukti', warna: 'kuning', langkah: 3 };
    case 'TERJADWAL':
      return { teks: 'Disetujui SHE', warna: 'biru', langkah: 2 };
    case 'DITOLAK':
      return { teks: 'Ditolak SHE', warna: 'merah', langkah: 0 };
    default:
      return { teks: 'Menunggu SHE', warna: 'abu', langkah: 1 };
  }
}

function berkasOperatorKurang(item: InduksiUlang) {
  if (!/\bOPERATOR\b/i.test(item.karyawan.jabatan ?? '')) return null;
  const labels = item.fileLampiranKeterangan ?? [];
  return ['SIM', 'JMO'].filter((jenis) => !labels.some((label) => new RegExp(`\\b${jenis}\\b`, 'i').test(label)));
}

export default function InduksiUlangPage() {
  const { punyaPeran, profil, user } = useMcu();
  const hakJadwal = Boolean(profil?.hakInduksi?.bisaJadwalkan);
  const hakBerkas = Boolean(profil?.hakInduksi?.bisaUnggahBerkas);
  const lihatRiwayat = punyaPeran('HC', 'DOKTER', 'SHE', 'ADMIN_DEPT') || hakJadwal || hakBerkas;
  // Admin Dept mengajukan & mengupload bukti; SHE menyetujui/menolak.
  // HC menjadi cadangan untuk kedua sisi.
  const bolehAjukan = hakJadwal || punyaPeran('HC');
  const bolehPutus = Boolean(profil?.hakInduksi?.bisaMemutus) || punyaPeran('SHE', 'HC');
  const adalahShe = punyaPeran('SHE');
  // SHE juga karyawan: induksi ulang miliknya sendiri diproses SHE lain /
  // Admin HC (backend juga menolak). Admin portal tetap boleh sebagai cadangan.
  const adminPortal = ['ADMIN', 'SUPER_ADMIN', 'GRUP_LEADER_COMBEN'].includes(user.role);
  const milikSendiri = (karyawanId: number) =>
    !adminPortal && !punyaPeran('HC') && profil?.karyawan?.id === karyawanId;

  const [induksi, setInduksi] = useState<InduksiUlang[]>([]);
  const [menunggu, setMenunggu] = useState<RekomFitMenunggu[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  // Induksi ulang tambahan (tanpa MCU baru) - khusus Admin HC & Admin Utama.
  const bolehTambahan = punyaPeran('HC');
  const [dialogTambahan, setDialogTambahan] = useState(false);
  const [daftarKaryawan, setDaftarKaryawan] = useState<Karyawan[] | null>(null);
  const [tambahanKaryawanId, setTambahanKaryawanId] = useState('');
  const [tambahanAlasan, setTambahanAlasan] = useState('');
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const [dialogDaftar, setDialogDaftar] = useState<RekomFitMenunggu | null>(null);
  const [dialogAjukanUlang, setDialogAjukanUlang] = useState<InduksiUlang | null>(null);
  const [dialogBukti, setDialogBukti] = useState<InduksiUlang | null>(null);
  const [dialogBerkas, setDialogBerkas] = useState<InduksiUlang | null>(null);
  const [dialogVerifikasi, setDialogVerifikasi] = useState<InduksiUlang | null>(null);
  const [dialogTolak, setDialogTolak] = useState<DialogTolak | null>(null);

  const [inputTanggal, setInputTanggal] = useState('');
  const [inputCatatan, setInputCatatan] = useState('');
  const [inputAlasan, setInputAlasan] = useState('');
  const [inputBerkas, setInputBerkas] = useState<string[]>([]);
  const [inputKeteranganBerkas, setInputKeteranganBerkas] = useState<string[]>([]);
  const [mengunggah, setMengunggah] = useState(false);

  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [filterTahun, setFilterTahun] = useState('');
  const [filterJabatan, setFilterJabatan] = useState('');
  const [tab, setTab] = useState<'siap' | 'pengajuan'>('siap');
  const hitungStatus = (status: string) => induksi.filter((item) => item.status === status).length;

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);

    try {
      const [daftarInduksi, daftarMenunggu] = await Promise.all([
        mcuApi.ambil<InduksiUlang[]>('/induksi-ulang'),
        mcuApi.ambil<RekomFitMenunggu[]>('/induksi-ulang/menunggu-pendaftaran'),
      ]);

      setInduksi(daftarInduksi);
      setMenunggu(daftarMenunggu);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const tahunTersedia = useMemo(() => {
    const tahunSekarang = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
  }, []);

  const induksiTampil = useMemo(() => {
    const kataKunci = cari.trim().toLowerCase();

    return induksi.filter((item) => {
      if (filterStatus && item.status !== filterStatus && !(filterStatus === 'DIAJUKAN' && item.status === 'MENUNGGU')) {
        return false;
      }

      const tanggal = new Date(item.tanggalDaftar);

      if (filterBulan && tanggal.getMonth() + 1 !== Number(filterBulan)) {
        return false;
      }

      if (filterTahun && tanggal.getFullYear() !== Number(filterTahun)) {
        return false;
      }
      if (filterJabatan && (item.karyawan.jabatan ?? '') !== filterJabatan) return false;

      if (
        kataKunci &&
        !item.karyawan.nama.toLowerCase().includes(kataKunci) &&
        !item.karyawan.nik.toLowerCase().includes(kataKunci)
      ) {
        return false;
      }

      return true;
    });
  }, [induksi, filterStatus, filterBulan, filterTahun, filterJabatan, cari]);

  const perluTindakan = useMemo(
    () =>
      induksi.filter((item) =>
        bolehPutus && !milikSendiri(item.karyawan.id)
          ? MENUNGGU_KEPUTUSAN.includes(item.status) || item.status === 'MENUNGGU_VERIFIKASI'
          : bolehAjukan && (item.status === 'DITOLAK' || item.status === 'TERJADWAL'),
      ).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [induksi, bolehPutus, bolehAjukan],
  );

  function resetInput() {
    setInputTanggal('');
    setInputCatatan('');
    setInputAlasan('');
    setInputBerkas([]);
    setInputKeteranganBerkas([]);
  }

  async function jalankan(aksi: () => Promise<unknown>, pesanSukses: string, tutup: () => void) {
    setProses(true);
    setGalat(null);
    setSukses(null);
    try {
      await aksi();
      setSukses(pesanSukses);
      tutup();
      resetInput();
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function unggahBerkas(fileDipilih: File[]) {
    setMengunggah(true);
    setGalat(null);
    try {
      const paths: string[] = [];
      for (const fileAsli of fileDipilih) {
        const file = fileAsli.type.startsWith('image/')
          ? await compressImage(fileAsli).catch(() => fileAsli)
          : fileAsli;
        const hasil = await mcuApi.unggah<{ path: string }>('/dokumen/induksi-ulang', file);
        paths.push(hasil.path);
      }
      setInputBerkas((lama) => [...lama, ...paths]);
      setInputKeteranganBerkas((lama) => [...lama, ...paths.map(() => '')]);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMengunggah(false);
    }
  }

  async function unggahBerkasBerlabel(fileDipilih: File[], label: string) {
    setMengunggah(true);
    setGalat(null);
    try {
      const paths: string[] = [];
      for (const fileAsli of fileDipilih) {
        const file = fileAsli.type.startsWith('image/')
          ? await compressImage(fileAsli).catch(() => fileAsli)
          : fileAsli;
        const hasil = await mcuApi.unggah<{ path: string }>('/dokumen/induksi-ulang', file);
        paths.push(hasil.path);
      }
      setInputBerkas((lama) => [...lama, ...paths]);
      setInputKeteranganBerkas((lama) => [...lama, ...paths.map(() => label)]);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMengunggah(false);
    }
  }

  async function bukaBerkas(item: InduksiUlang, jenis: string) {
    setGalat(null);
    try {
      await unduhBerkas(
        `/induksi-ulang/${item.id}/berkas/${jenis}`,
        `${jenis === 'lampiran' ? 'Lampiran Pengajuan' : 'Bukti Induksi'} ${item.karyawan.nama}`,
      );
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  async function bukaSertifikat(item: InduksiUlang, jenis: string) {
    const rekomendasiId = item.rekomendasiPemic?.id;
    if (!rekomendasiId) return;
    try { await unduhBerkas(`/rekomendasi/${rekomendasiId}/berkas/${jenis}`, `${jenis.toUpperCase()} ${item.karyawan.nama}`); }
    catch (error) { setGalat((error as Error).message); }
  }

  function simpanBerkasTambahan() {
    if (!dialogBerkas || !inputBerkas.length || inputKeteranganBerkas.length !== inputBerkas.length) return;
    const item = dialogBerkas;
    void jalankan(
      () => mcuApi.kirim(`/induksi-ulang/${item.id}/berkas`, { paths: inputBerkas, keterangan: inputKeteranganBerkas }),
      `${inputBerkas.length} berkas ditambahkan untuk ${item.karyawan.nama}.`,
      () => setDialogBerkas(null),
    );
  }

  function daftarkan() {
    if (!dialogDaftar) return;
    const nama = dialogDaftar.hasilMcu.jadwalMcu.karyawan.nama;
    void jalankan(
      () =>
        mcuApi.kirim(`/induksi-ulang/rekomendasi/${dialogDaftar.id}/daftarkan`, {
          tanggalPelaksanaan: inputTanggal,
          catatan: inputCatatan.trim() || undefined,
          fileLampiran: inputBerkas[0],
          fileLampiranTambahan: inputBerkas.slice(1),
          fileLampiranKeterangan: inputKeteranganBerkas,
        }),
      `Pengajuan induksi ulang ${nama} tanggal ${formatTanggal(inputTanggal)} terkirim ke SHE untuk disetujui.`,
      () => setDialogDaftar(null),
    );
  }

  async function hapusInduksi(item: InduksiUlang) {
    if (
      !confirm(
        `Hapus pengajuan induksi ulang ${item.karyawan.nama}? Rekomendasi FIT-nya bisa diajukan ulang.`,
      )
    ) {
      return;
    }
    await jalankan(
      () => mcuApi.hapus(`/induksi-ulang/${item.id}`),
      `Pengajuan induksi ulang ${item.karyawan.nama} dihapus.`,
      () => undefined,
    );
  }

  async function bukaTambahan() {
    setTambahanKaryawanId('');
    setTambahanAlasan('');
    resetInput();
    setDialogTambahan(true);
    if (daftarKaryawan === null) {
      try {
        const semua = await mcuApi.ambil<Karyawan[]>('/karyawan');
        setDaftarKaryawan(semua.filter((item) => item.statusKerja !== 'RESIGN'));
      } catch (error) {
        setGalat((error as Error).message);
        setDaftarKaryawan([]);
      }
    }
  }

  function daftarkanTambahan() {
    const karyawanDipilih = daftarKaryawan?.find((item) => String(item.id) === tambahanKaryawanId);
    void jalankan(
      () =>
        mcuApi.kirim('/induksi-ulang/tambahan', {
          karyawanId: Number(tambahanKaryawanId),
          tanggalPelaksanaan: inputTanggal,
          alasan: tambahanAlasan.trim(),
          catatan: inputCatatan.trim() || undefined,
          fileLampiran: inputBerkas[0],
          fileLampiranTambahan: inputBerkas.slice(1),
        }),
      `Pengajuan induksi ulang tambahan ${karyawanDipilih?.nama ?? ''} tanggal ${formatTanggal(inputTanggal)} terkirim ke SHE.`,
      () => setDialogTambahan(false),
    );
  }

  function ajukanUlang() {
    if (!dialogAjukanUlang) return;
    const item = dialogAjukanUlang;
    void jalankan(
      () =>
        mcuApi.kirim(`/induksi-ulang/${item.id}/ajukan-ulang`, {
          tanggalPelaksanaan: inputTanggal,
          catatan: inputCatatan.trim() || undefined,
          fileLampiran: inputBerkas[0],
          fileLampiranTambahan: inputBerkas.slice(1),
        }),
      `Pengajuan induksi ulang ${item.karyawan.nama} tanggal ${formatTanggal(inputTanggal)} dikirim ulang ke SHE.`,
      () => setDialogAjukanUlang(null),
    );
  }

  async function setujuiJadwal(item: InduksiUlang) {
    if (
      !confirm(
        `Setujui jadwal induksi ulang ${item.karyawan.nama} pada ${formatTanggal(item.tanggalPelaksanaan)}?`,
      )
    ) {
      return;
    }
    await jalankan(
      () => mcuApi.kirim(`/induksi-ulang/${item.id}/setujui-jadwal`),
      `Jadwal induksi ulang ${item.karyawan.nama} disetujui. Admin Dept & karyawan sudah dinotifikasi.`,
      () => undefined,
    );
  }

  function tolak() {
    if (!dialogTolak) return;
    const { item, jenis } = dialogTolak;
    void jalankan(
      () =>
        mcuApi.kirim(`/induksi-ulang/${item.id}/${jenis === 'jadwal' ? 'tolak-jadwal' : 'tolak-bukti'}`, {
          alasan: inputAlasan.trim(),
        }),
      jenis === 'jadwal'
        ? `Pengajuan jadwal ${item.karyawan.nama} ditolak. Admin Dept sudah dinotifikasi untuk mengajukan ulang.`
        : `Bukti induksi ${item.karyawan.nama} ditolak. Admin Dept sudah dinotifikasi untuk upload ulang.`,
      () => {
        setDialogTolak(null);
        setDialogVerifikasi(null);
      },
    );
  }

  function kirimBukti() {
    if (!dialogBukti || !inputBerkas.length) return;
    const item = dialogBukti;
    void jalankan(
      () =>
        mcuApi.kirim(`/induksi-ulang/${item.id}/bukti`, {
          fileBukti: inputBerkas[0],
          fileBuktiTambahan: inputBerkas.slice(1),
          catatan: inputCatatan.trim() || undefined,
        }),
      `Bukti induksi ulang ${item.karyawan.nama} terkirim ke SHE untuk diverifikasi.`,
      () => setDialogBukti(null),
    );
  }

  function selesaikan() {
    if (!dialogVerifikasi) return;
    const item = dialogVerifikasi;
    void jalankan(
      () =>
        mcuApi.kirim(`/induksi-ulang/${item.id}/selesaikan`, {
          catatan: inputCatatan.trim() || undefined,
        }),
      item.tambahan
        ? `Induksi ulang tambahan ${item.karyawan.nama} selesai.`
        : `Induksi ulang ${item.karyawan.nama} selesai. Masa berlaku MCU baru dan pemicu siklus H-3 bulan berikutnya sudah diperbarui.`,
      () => setDialogVerifikasi(null),
    );
  }

  const sudahLewat = (tanggal: string | null) =>
    !tanggal || tanggal.slice(0, 10) <= hariIniLokal();

  const inputUnggah = (label: string) => (
    <Field label={label} lebar>
      <div style={{ display: 'grid', gap: 10 }}>
        <label className={styles.input}>Pilih foto atau PDF <input type="file" multiple accept="image/*,.heic,.heif,.avif,.pdf" onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) void unggahBerkas(files); e.currentTarget.value = ''; }} /></label>
        <label className={styles.input}>Ambil foto dari kamera <input type="file" accept="image/*,.heic,.heif,.avif" capture="environment" onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) void unggahBerkas(files); e.currentTarget.value = ''; }} /></label>
        <small>{mengunggah ? 'Mengunggah berkas...' : `${inputBerkas.length} berkas siap dikirim. Bisa pilih banyak sekaligus.`}</small>
      </div>
    </Field>
  );

  const tombolBatal = (tutup: () => void) => (
    <button
      type="button"
      className={`${styles.tombol} ${styles.tombolNetral}`}
      onClick={tutup}
      disabled={proses}
    >
      Batal
    </button>
  );

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Induksi Ulang</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <GraduationCap size={26} />
          </span>

          <div>
            <h1>Induksi Ulang</h1>
            <p>Karyawan FIT diajukan induksi ulang, disetujui dan diselesaikan oleh SHE.</p>
          </div>
        </div>

        {bolehTambahan ? (
          <div className={styles.headActions}>
            <button
              type="button"
              className={`${styles.tombol} ${styles.tombolNetral}`}
              onClick={() => void bukaTambahan()}
              title="Induksi ulang tanpa MCU baru, mis. setelah MCU Khusus, kembali dari cuti panjang, atau pindah area kerja"
            >
              <Plus size={15} />
              Induksi Tambahan
            </button>
          </div>
        ) : null}
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}
      {!memuat && perluTindakan > 0 ? (
        <Pesan jenis="info">
          {perluTindakan} induksi ulang menunggu tindakan Anda (lihat kolom Aksi).
        </Pesan>
      ) : null}

      {bolehAjukan ? (
        <TabMcu
          tabs={[
            { kunci: 'siap', label: 'Siap Diajukan', jumlah: menunggu.length, merah: true },
            { kunci: 'pengajuan', label: 'Pengajuan', jumlah: induksi.length },
          ]}
          aktif={tab}
          onGanti={(kunci) => setTab(kunci as 'siap' | 'pengajuan')}
        />
      ) : null}

      {bolehAjukan && tab === 'siap' ? (
        <Panel>
          {memuat ? (
            <Memuat />
          ) : menunggu.length === 0 ? (
            <Kosong
              judul="Tidak ada yang menunggu"
              keterangan="Seluruh karyawan berstatus FIT sudah diajukan induksi ulang."
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Karyawan</th>
                    <th>Departemen</th>
                    <th>Tanggal MCU</th>
                    <th>Rekomendasi FIT</th>
                    <th>Aksi</th>
                  </tr>
                </thead>

                <tbody>
                  {menunggu.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <KaryawanSel
                          karyawanId={item.hasilMcu.jadwalMcu.karyawan.id}
                          nama={item.hasilMcu.jadwalMcu.karyawan.nama}
                          aktif={lihatRiwayat}
                          sub={`NIK ${item.hasilMcu.jadwalMcu.karyawan.nik}`}
                        />
                      </td>
                      <td>{item.hasilMcu.jadwalMcu.departemen.namaDepartemen}</td>
                      <td>{tanggalPendek(item.hasilMcu.jadwalMcu.tanggalMcu)}</td>
                      <td>
                        <Pil warna="hijau">FIT · {tanggalPendek(item.tanggalSubmit)}</Pil>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`${styles.tombol} ${styles.tombolKecil}`}
                          onClick={() => {
                            resetInput();
                            setDialogDaftar(item);
                          }}
                        >
                          <Send size={14} />
                          Ajukan Induksi
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ) : null}

      {!bolehAjukan || tab === 'pengajuan' ? (
      <Panel judul={bolehAjukan ? undefined : 'Daftar Induksi Ulang'}>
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
                {new Intl.DateTimeFormat('id-ID', { month: 'long' }).format(new Date(2026, index, 1))}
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

          <select className={styles.select} value={filterJabatan} onChange={(event) => setFilterJabatan(event.target.value)}>
            <option value="">Semua Jabatan</option>
            {[...new Set(induksi.map((item) => item.karyawan.jabatan).filter((jabatan): jabatan is string => Boolean(jabatan)))].sort().map((jabatan) => <option key={jabatan} value={jabatan}>{jabatan}</option>)}
          </select>

          <ChipFilter
            nilai={filterStatus}
            onGanti={setFilterStatus}
            opsi={[
              { nilai: '', label: 'Semua', jumlah: induksi.length },
              { nilai: 'DIAJUKAN', label: 'Menunggu SHE', jumlah: hitungStatus('DIAJUKAN') + hitungStatus('MENUNGGU'), warna: 'abu' },
              { nilai: 'TERJADWAL', label: 'Disetujui', jumlah: hitungStatus('TERJADWAL'), warna: 'biru' },
              { nilai: 'MENUNGGU_VERIFIKASI', label: 'Verifikasi bukti', jumlah: hitungStatus('MENUNGGU_VERIFIKASI'), warna: 'kuning' },
              { nilai: 'DITOLAK', label: 'Ditolak', jumlah: hitungStatus('DITOLAK'), warna: 'merah' },
              { nilai: 'SELESAI', label: 'Selesai', jumlah: hitungStatus('SELESAI'), warna: 'hijau' },
            ]}
          />
        </div>

        {memuat ? (
          <Memuat />
        ) : induksiTampil.length === 0 ? (
          <Kosong
            judul="Belum ada induksi ulang"
            keterangan="Pengajuan induksi ulang akan muncul di sini setelah diajukan Admin Dept."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Tanggal Ajuan</th>
                  <th>Tanggal Pelaksanaan</th>
                  <th>PIC SHE</th>
                  <th>Tahap</th>
                  <th>Berkas</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {induksiTampil.map((item) => {
                  const sendiri = milikSendiri(item.karyawan.id);
                  const putus = bolehPutus && !sendiri;
                  const tahap = tahapInduksi(item.status);
                  const berkasKurang = berkasOperatorKurang(item);
                  return (
                    <tr key={item.id} {...barisWarna(item.status === 'DITOLAK' ? 'merah' : null)}>
                      <td>
                        <KaryawanSel
                          karyawanId={item.karyawan.id}
                          nama={item.karyawan.nama}
                          aktif={lihatRiwayat}
                          sub={`${item.karyawan.nik} · ${item.departemen.namaDepartemen}`}
                        />
                        {item.tambahan ? (
                          <div style={{ marginTop: 4 }} title={item.alasanTambahan ? `Alasan: ${item.alasanTambahan}` : undefined}>
                            <Pil warna="ungu">Tambahan{item.alasanTambahan ? ` - ${item.alasanTambahan}` : ''}</Pil>
                          </div>
                        ) : null}
                      </td>

                      <td>{waktuPendek(item.tanggalDaftar)}</td>
                      <td>{item.tanggalPelaksanaan ? <>{tanggalPendek(item.tanggalPelaksanaan)}<br/><small>13.30 WITA</small></> : <span className={styles.redup}>–</span>}</td>
                      <td>{item.she?.name ?? <span className={styles.redup}>–</span>}</td>

                      <td>
                        <Pil warna={tahap.warna}>{tahap.teks}</Pil>
                        {tahap.langkah ? (
                          <>
                            <br />
                            <TahapStatus langkah={tahap.langkah} />
                          </>
                        ) : null}
                        {item.alasanTolak && (item.status === 'DITOLAK' || item.status === 'TERJADWAL') ? (
                          <div style={{ marginTop: 4, fontSize: 11.5, lineHeight: 1.4, color: '#b42318', maxWidth: 220, marginInline: 'auto', whiteSpace: 'normal' }}>
                            {item.status === 'DITOLAK' ? 'Alasan ditolak' : 'Bukti ditolak'}: {item.alasanTolak}
                          </div>
                        ) : null}
                        {item.status === 'SELESAI' && !item.tambahan && item.karyawan.tanggalMcuBerikutnya ? (
                          <div
                            style={{ marginTop: 4, fontSize: 11.5, lineHeight: 1.4, color: '#56637a', whiteSpace: 'nowrap' }}
                            title="Masa berlaku MCU yang tersimpan di Data Karyawan"
                          >
                            MCU berikutnya: {tanggalPendek(item.karyawan.tanggalMcuBerikutnya)}
                            <br />
                            Berlaku s/d {tanggalPendek(item.karyawan.tanggalMcuExpired ?? null)}
                          </div>
                        ) : null}
                      </td>

                      <td>
                        <div className={styles.rowAksi}>
                          {item.fileLampiran ? (
                            <button
                              type="button"
                              className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`}
                              onClick={() => void bukaBerkas(item, 'lampiran')}
                              title={item.fileLampiranKeterangan?.length === 1 + (item.fileLampiranTambahan?.length ?? 0) && item.fileLampiranKeterangan[0]
                                ? item.fileLampiranKeterangan[0]
                                : 'Lampiran pengajuan'}
                            >
                              <FileText size={12} />
                              {item.fileLampiranKeterangan?.length === 1 + (item.fileLampiranTambahan?.length ?? 0) && item.fileLampiranKeterangan[0]
                                ? item.fileLampiranKeterangan[0]
                                : 'Lampiran'}
                            </button>
                          ) : null}
                          {item.fileLampiranTambahan?.map((_, index) => {
                            const labelIndex = item.fileLampiranKeterangan?.length === (item.fileLampiran ? 1 : 0) + (item.fileLampiranTambahan?.length ?? 0)
                              ? index + (item.fileLampiran ? 1 : 0)
                              : index;
                            const label = item.fileLampiranKeterangan?.[labelIndex]?.trim() || `Lampiran ${index + 2}`;
                            return <button key={`lampiran-${index}`} type="button" title={label} className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`} onClick={() => void bukaBerkas(item, `lampiran-${index + 2}`)}><FileText size={12}/> {label}</button>;
                          })}
                          {item.fileBukti ? (
                            <button
                              type="button"
                              className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`}
                              onClick={() => void bukaBerkas(item, 'bukti')}
                              title="Bukti pelaksanaan induksi"
                            >
                              <FileText size={12} />
                              Bukti
                            </button>
                          ) : null}
                          {item.fileBuktiTambahan?.map((_, index) => <button key={`bukti-${index}`} type="button" className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`} onClick={() => void bukaBerkas(item, `bukti-${index + 2}`)}><FileText size={12}/> Bukti {index + 2}</button>)}
                          {berkasKurang ? <span style={{ alignSelf: 'center', color: berkasKurang.length ? '#b45309' : '#08783f', fontSize: 11, fontWeight: 700 }}>{berkasKurang.length ? `Berkas operator belum lengkap: ${berkasKurang.join(', ')}` : 'Berkas operator lengkap: SIM & JMO'} · sertifikat opsional</span> : null}
                          {item.rekomendasiPemic?.fileCof ? <button type="button" className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`} onClick={() => void bukaSertifikat(item, 'cof')}>COF</button> : null}
                          {item.rekomendasiPemic?.fileCofTambahan?.map((_, index) => <button key={`cof-${index}`} type="button" className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`} onClick={() => void bukaSertifikat(item, `cof-${index + 2}`)}>COF {index + 2}</button>)}
                          {item.rekomendasiPemic?.fileSuk ? <button type="button" className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`} onClick={() => void bukaSertifikat(item, 'suk')}>SUK</button> : null}
                          {item.rekomendasiPemic?.fileSukTambahan?.map((_, index) => <button key={`suk-${index}`} type="button" className={`${styles.pil} ${styles.pil_abu} ${styles.pilTombol}`} onClick={() => void bukaSertifikat(item, `suk-${index + 2}`)}>SUK {index + 2}</button>)}
                          {!item.fileLampiran && !item.fileBukti && !item.fileLampiranTambahan?.length && !item.fileBuktiTambahan?.length && !item.rekomendasiPemic?.fileCof && !item.rekomendasiPemic?.fileSuk && !item.rekomendasiPemic?.fileCofTambahan?.length && !item.rekomendasiPemic?.fileSukTambahan?.length ? <span className={styles.redup}>–</span> : null}
                          {hakBerkas && item.status !== 'SELESAI' ? <button type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`} onClick={() => { resetInput(); setDialogBerkas(item); }}><UploadCloud size={13}/> Tambah Berkas</button> : null}
                        </div>
                      </td>

                      <td>
                        <div className={styles.rowAksi}>
                          {adalahShe && sendiri && item.status !== 'SELESAI' ? (
                            <span title="Induksi ulang Anda sendiri disetujui oleh petugas SHE lain atau Admin HC">
                              <Pil warna="abu">Milik Anda - diproses SHE lain</Pil>
                            </span>
                          ) : null}

                          {/* SHE: putuskan jadwal yang diajukan */}
                          {putus && MENUNGGU_KEPUTUSAN.includes(item.status) ? (
                            <>
                              <button
                                type="button"
                                className={`${styles.tombol} ${styles.tombolKecil}`}
                                onClick={() => void setujuiJadwal(item)}
                                disabled={proses || !item.tanggalPelaksanaan}
                              >
                                <CheckCircle2 size={14} />
                                Setujui
                              </button>
                              <button
                                type="button"
                                className={`${styles.tombol} ${styles.tombolBahaya} ${styles.tombolKecil}`}
                                onClick={() => {
                                  resetInput();
                                  setDialogTolak({ item, jenis: 'jadwal' });
                                }}
                                disabled={proses}
                              >
                                <XCircle size={14} />
                                Tolak
                              </button>
                            </>
                          ) : null}

                          {/* SHE: verifikasi bukti pelaksanaan */}
                          {putus && item.status === 'MENUNGGU_VERIFIKASI' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolKecil}`}
                              onClick={() => {
                                resetInput();
                                setInputCatatan(item.catatan ?? '');
                                setDialogVerifikasi(item);
                              }}
                            >
                              <CheckCircle2 size={14} />
                              Verifikasi Bukti
                            </button>
                          ) : null}

                          {/* Admin Dept: upload bukti setelah pelaksanaan */}
                          {bolehAjukan && item.status === 'TERJADWAL' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolKecil}`}
                              onClick={() => {
                                resetInput();
                                setInputCatatan(item.catatan ?? '');
                                setDialogBukti(item);
                              }}
                              disabled={!sudahLewat(item.tanggalPelaksanaan)}
                              title={
                                sudahLewat(item.tanggalPelaksanaan)
                                  ? 'Upload bukti pelaksanaan induksi (absensi/foto)'
                                  : `Bukti dapat diupload mulai ${formatTanggal(item.tanggalPelaksanaan)}`
                              }
                            >
                              <UploadCloud size={14} />
                              Upload Bukti
                            </button>
                          ) : null}

                          {/* Admin Dept: ajukan ulang / ubah tanggal */}
                          {bolehAjukan && BOLEH_AJUKAN_ULANG.includes(item.status) ? (
                            <button
                              type="button"
                              className={
                                item.status === 'DITOLAK'
                                  ? `${styles.tombol} ${styles.tombolKecil}`
                                  : `${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`
                              }
                              aria-label={item.status === 'DITOLAK' ? undefined : 'Ubah tanggal'}
                              onClick={() => {
                                resetInput();
                                setInputTanggal(
                                  item.status === 'DITOLAK' || !item.tanggalPelaksanaan
                                    ? ''
                                    : item.tanggalPelaksanaan.slice(0, 10),
                                );
                                setInputCatatan(item.catatan ?? '');
                                setDialogAjukanUlang(item);
                              }}
                              title={
                                item.status === 'TERJADWAL'
                                  ? 'Ubah tanggal - perlu persetujuan SHE lagi'
                                  : 'Ajukan tanggal baru ke SHE'
                              }
                            >
                              <CalendarPlus size={14} />
                              {item.status === 'DITOLAK' ? 'Ajukan Ulang' : null}
                            </button>
                          ) : null}

                          {(bolehAjukan || putus) && item.status !== 'SELESAI' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon} ${styles.tombolIkonBahaya}`}
                              onClick={() => void hapusInduksi(item)}
                              disabled={proses}
                              title="Hapus pengajuan induksi yang salah"
                              aria-label="Hapus"
                            >
                              <Trash2 size={14} />
                            </button>
                          ) : null}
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

      {dialogDaftar ? (
        <Dialog
          judul="Ajukan Jadwal Induksi Ulang"
          keterangan={`${dialogDaftar.hasilMcu.jadwalMcu.karyawan.nama} dinyatakan FIT. Pengajuan dikirim ke SHE untuk disetujui atau ditolak.`}
          onTutup={() => setDialogDaftar(null)}
          aksi={
            <>
              {tombolBatal(() => setDialogDaftar(null))}
              <button
                type="button"
                className={styles.tombol}
                onClick={daftarkan}
                disabled={proses || mengunggah || !jadwalValid(inputTanggal)}
              >
                {proses ? 'Mengirim...' : 'Ajukan ke SHE'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Tanggal Pelaksanaan Induksi (wajib)">
              <input
                className={styles.input}
                type="date"
                min={minimalH7()}
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
              />
              <small>Hanya Selasa, Kamis, atau Minggu · pukul 13.30 WITA · pendaftaran minimal H-7.</small>
            </Field>
            {/\bOPERATOR\b/i.test(dialogDaftar.hasilMcu.jadwalMcu.karyawan.jabatan ?? '') ? (
              <>
                <Field label="SIM Operator (opsional)" lebar>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <label className={styles.input}>Pilih foto/PDF SIM (boleh beberapa sisi) <input type="file" multiple accept="image/*,.heic,.heif,.avif,.pdf" onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) void unggahBerkasBerlabel(files, 'SIM'); event.currentTarget.value = ''; }} /></label>
                    <label className={styles.input}>Ambil foto SIM <input type="file" accept="image/*,.heic,.heif,.avif" capture="environment" onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) void unggahBerkasBerlabel(files, 'SIM'); event.currentTarget.value = ''; }} /></label>
                  </div>
                </Field>
                <Field label="JMO Operator (opsional)" lebar>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <label className={styles.input}>Pilih foto JMO <input type="file" multiple accept="image/*,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff" onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) void unggahBerkasBerlabel(files, 'JMO'); event.currentTarget.value = ''; }} /></label>
                    <label className={styles.input}>Ambil foto JMO <input type="file" accept="image/*,.heic,.heif,.avif" capture="environment" onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) void unggahBerkasBerlabel(files, 'JMO'); event.currentTarget.value = ''; }} /></label>
                  </div>
                </Field>
                <Field label="Sertifikat (opsional; bisa lebih dari satu)" lebar>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <label className={styles.input}>Pilih foto/PDF sertifikat <input type="file" multiple accept="image/*,.heic,.heif,.avif,.pdf" onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) void unggahBerkasBerlabel(files, 'Sertifikat'); event.currentTarget.value = ''; }} /></label>
                    <label className={styles.input}>Ambil foto sertifikat <input type="file" accept="image/*,.heic,.heif,.avif" capture="environment" onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) void unggahBerkasBerlabel(files, 'Sertifikat'); event.currentTarget.value = ''; }} /></label>
                    <small>{mengunggah ? 'Mengunggah berkas...' : `${inputBerkas.length} berkas siap dikirim.`}</small>
                  </div>
                </Field>
              </>
            ) : inputUnggah('Lampiran (opsional)')}
            <Field label="Catatan (opsional)" lebar>
              <textarea
                className={styles.textarea}
                value={inputCatatan}
                onChange={(event) => setInputCatatan(event.target.value)}
              />
            </Field>
          </div>
        </Dialog>
      ) : null}

      {dialogTambahan ? (
        <Dialog
          judul="Induksi Ulang Tambahan"
          keterangan="Induksi ulang tanpa MCU baru (mis. setelah MCU Khusus, kembali dari cuti panjang, pindah area kerja). Diajukan ke SHE; masa berlaku MCU karyawan tidak berubah."
          onTutup={() => setDialogTambahan(false)}
          aksi={
            <>
              {tombolBatal(() => setDialogTambahan(false))}
              <button
                type="button"
                className={styles.tombol}
                onClick={daftarkanTambahan}
                disabled={proses || mengunggah || !tambahanKaryawanId || !jadwalValid(inputTanggal) || !tambahanAlasan.trim()}
              >
                {proses ? 'Mengirim...' : 'Ajukan ke SHE'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Karyawan" lebar>
              <PilihCari
                nilai={tambahanKaryawanId}
                onPilih={setTambahanKaryawanId}
                disabled={daftarKaryawan === null}
                placeholder={daftarKaryawan === null ? 'Memuat daftar karyawan...' : 'Ketik nama, NIK, atau departemen karyawan...'}
                kosong="Karyawan tidak ditemukan"
                opsi={(daftarKaryawan ?? []).map((item) => ({
                  value: String(item.id),
                  label: item.nama,
                  keterangan: `NIK ${item.nik} · ${item.departemen.namaDepartemen}`,
                }))}
              />
            </Field>

            <Field label="Tanggal Pelaksanaan Induksi (wajib)">
              <input
                className={styles.input}
                type="date"
                min={minimalH7()}
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
              />
              <small>Hanya Selasa, Kamis, atau Minggu · pukul 13.30 WITA · pendaftaran minimal H-7.</small>
            </Field>

            <Field label="Alasan (wajib)" lebar>
              <input
                className={styles.input}
                value={tambahanAlasan}
                maxLength={500}
                onChange={(event) => setTambahanAlasan(event.target.value)}
                placeholder="Contoh: Setelah MCU Khusus / kembali dari cuti panjang / pindah area kerja"
              />
            </Field>

            {inputUnggah('Lampiran (opsional)')}

            <Field label="Catatan (opsional)" lebar>
              <textarea
                className={styles.textarea}
                value={inputCatatan}
                onChange={(event) => setInputCatatan(event.target.value)}
              />
            </Field>
          </div>
        </Dialog>
      ) : null}

      {dialogAjukanUlang ? (
        <Dialog
          judul={`${dialogAjukanUlang.status === 'DITOLAK' ? 'Ajukan Ulang' : 'Ubah Tanggal'} Induksi - ${dialogAjukanUlang.karyawan.nama}`}
          keterangan="Tanggal baru dikirim ke SHE dan perlu disetujui lagi."
          onTutup={() => setDialogAjukanUlang(null)}
          aksi={
            <>
              {tombolBatal(() => setDialogAjukanUlang(null))}
              <button
                type="button"
                className={styles.tombol}
                onClick={ajukanUlang}
                disabled={proses || mengunggah || !jadwalValid(inputTanggal)}
              >
                {proses ? 'Mengirim...' : 'Ajukan ke SHE'}
              </button>
            </>
          }
        >
          {dialogAjukanUlang.alasanTolak && dialogAjukanUlang.status === 'DITOLAK' ? (
            <div style={{ marginBottom: 12 }}>
              <Pesan jenis="error">Alasan ditolak SHE: {dialogAjukanUlang.alasanTolak}</Pesan>
            </div>
          ) : null}
          <div className={styles.formGrid}>
            <Field label="Tanggal Pelaksanaan Baru (wajib)">
              <input
                className={styles.input}
                type="date"
                min={minimalH7()}
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
              />
              <small>Hanya Selasa, Kamis, atau Minggu · pukul 13.30 WITA · pendaftaran minimal H-7.</small>
            </Field>
            {inputUnggah(
              dialogAjukanUlang.fileLampiran
                ? 'Lampiran (sudah ada; pilih file untuk mengganti)'
                : 'Lampiran (opsional)',
            )}
            <Field label="Catatan" lebar>
              <textarea
                className={styles.textarea}
                value={inputCatatan}
                onChange={(event) => setInputCatatan(event.target.value)}
              />
            </Field>
          </div>
        </Dialog>
      ) : null}

      {dialogBukti ? (
        <Dialog
          judul={`Upload Bukti Induksi - ${dialogBukti.karyawan.nama}`}
          keterangan={`Induksi ulang dilaksanakan ${formatTanggal(dialogBukti.tanggalPelaksanaan)}. Upload absensi / foto pelaksanaan; SHE akan memverifikasi.`}
          onTutup={() => setDialogBukti(null)}
          aksi={
            <>
              {tombolBatal(() => setDialogBukti(null))}
              <button
                type="button"
                className={styles.tombol}
                onClick={kirimBukti}
                disabled={proses || mengunggah || !inputBerkas.length}
              >
                {proses ? 'Mengirim...' : 'Kirim ke SHE'}
              </button>
            </>
          }
        >
          {dialogBukti.alasanTolak ? (
            <div style={{ marginBottom: 12 }}>
              <Pesan jenis="error">Bukti sebelumnya ditolak SHE: {dialogBukti.alasanTolak}</Pesan>
            </div>
          ) : null}
          <div className={styles.formGrid}>
            {inputUnggah('Bukti Pelaksanaan (wajib)')}
            <Field label="Catatan (opsional)" lebar>
              <textarea
                className={styles.textarea}
                value={inputCatatan}
                onChange={(event) => setInputCatatan(event.target.value)}
              />
            </Field>
          </div>
        </Dialog>
      ) : null}

      {dialogBerkas ? (
        <Dialog
          judul={`Tambah Berkas - ${dialogBerkas.karyawan.nama}`}
          keterangan="Unggah berkas pendukung atau sertifikat tambahan. Bisa memilih beberapa foto/PDF atau mengambil foto langsung dari kamera."
          onTutup={() => setDialogBerkas(null)}
          aksi={<>{tombolBatal(() => setDialogBerkas(null))}<button type="button" className={styles.tombol} onClick={simpanBerkasTambahan} disabled={proses || mengunggah || !inputBerkas.length || inputKeteranganBerkas.length !== inputBerkas.length}>{proses ? 'Menyimpan...' : 'Simpan Berkas'}</button></>}
        >
          <div className={styles.formGrid}>{inputUnggah('Berkas / Sertifikat (bisa lebih dari satu)')}</div>
          {inputBerkas.map((path, index) => <Field key={`${path}-${index}`} label={`Keterangan berkas ${index + 1} (opsional)`} lebar>
            <input
              type="text"
              value={inputKeteranganBerkas[index] ?? ''}
              onChange={(event) => setInputKeteranganBerkas((lama) => lama.map((nilai, i) => i === index ? event.target.value : nilai))}
              placeholder="Contoh: SIM, COF, SUK, sertifikat MCU"
              maxLength={120}
              style={{ width: '100%', minHeight: 40, padding: '9px 11px', border: '1px solid #d6e0ed', borderRadius: 9, background: '#fff' }}
            />
          </Field>)}
        </Dialog>
      ) : null}

      {dialogVerifikasi ? (
        <Dialog
          judul={`Verifikasi Bukti Induksi - ${dialogVerifikasi.karyawan.nama}`}
          keterangan={
            dialogVerifikasi.tambahan
              ? 'Induksi ulang tambahan: masa berlaku MCU tidak berubah.'
              : 'Menyetujui bukti akan menyelesaikan induksi, menetapkan masa berlaku MCU baru dan menghitung ulang jadwal reminder H-3 bulan.'
          }
          onTutup={() => setDialogVerifikasi(null)}
          aksi={
            <>
              {tombolBatal(() => setDialogVerifikasi(null))}
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolBahaya}`}
                onClick={() => {
                  setInputAlasan('');
                  setDialogTolak({ item: dialogVerifikasi, jenis: 'bukti' });
                }}
                disabled={proses}
              >
                <XCircle size={14} />
                Tolak Bukti
              </button>
              <button type="button" className={styles.tombol} onClick={selesaikan} disabled={proses}>
                <CheckCircle2 size={14} />
                {proses ? 'Memproses...' : 'Setujui & Selesai'}
              </button>
            </>
          }
        >
          <div className={styles.rowAksi} style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={`${styles.tombol} ${styles.tombolNetral}`}
              onClick={() => void bukaBerkas(dialogVerifikasi, 'bukti')}
            >
              <Download size={14} />
              Buka Bukti Pelaksanaan
            </button>
            <span style={{ fontSize: 11, color: '#56637a' }}>
              Dilaksanakan {formatTanggal(dialogVerifikasi.tanggalPelaksanaan)}
              {dialogVerifikasi.buktiDiunggahAt ? ` · diupload ${formatWaktu(dialogVerifikasi.buktiDiunggahAt)}` : ''}
            </span>
          </div>

          <Field label="Catatan Pelaksanaan (opsional)" lebar>
            <textarea
              className={styles.textarea}
              value={inputCatatan}
              onChange={(event) => setInputCatatan(event.target.value)}
            />
          </Field>

          {dialogVerifikasi.karyawan.statusKerja === 'DIRUMAHKAN' ? (
            <div style={{ marginTop: 12 }}>
              <Pesan jenis="info">
                Karyawan berstatus dirumahkan. Setelah induksi selesai (FIT MCU
                tahap 2), status kerja otomatis dikembalikan menjadi Aktif.
              </Pesan>
            </div>
          ) : null}
        </Dialog>
      ) : null}

      {dialogTolak ? (
        <Dialog
          judul={`Tolak ${dialogTolak.jenis === 'jadwal' ? 'Jadwal' : 'Bukti'} - ${dialogTolak.item.karyawan.nama}`}
          keterangan={
            dialogTolak.jenis === 'jadwal'
              ? 'Admin Dept akan menerima notifikasi WA untuk mengajukan tanggal baru.'
              : 'Admin Dept akan menerima notifikasi WA untuk mengupload ulang bukti.'
          }
          onTutup={() => setDialogTolak(null)}
          aksi={
            <>
              {tombolBatal(() => setDialogTolak(null))}
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolBahaya}`}
                onClick={tolak}
                disabled={proses || !inputAlasan.trim()}
              >
                {proses ? 'Mengirim...' : 'Tolak'}
              </button>
            </>
          }
        >
          <Field label="Alasan Penolakan (wajib)" lebar>
            <textarea
              className={styles.textarea}
              value={inputAlasan}
              maxLength={500}
              onChange={(event) => setInputAlasan(event.target.value)}
              placeholder={
                dialogTolak.jenis === 'jadwal'
                  ? 'Contoh: Tanggal bentrok dengan jadwal induksi karyawan baru, mohon pilih tanggal lain'
                  : 'Contoh: Foto absensi tidak terbaca'
              }
            />
          </Field>
        </Dialog>
      ) : null}
    </>
  );
}
