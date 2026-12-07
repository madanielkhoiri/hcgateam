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
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Download,
  Plus,
  ShieldCheck,
  Trash2,
  UploadCloud,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeStatus,
  Dialog,
  Field,
  Kosong,
  Memuat,
  Panel,
  Pesan,
  PilihCari,
  NamaRiwayat,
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

type RekomFitMenunggu = {
  id: number;
  tanggalSubmit: string;
  siklusKe: number;
  hasilMcu: {
    jadwalMcu: {
      id: number;
      tanggalMcu: string;
      karyawan: { id: number; nik: string; nama: string };
      departemen: { id: number; namaDepartemen: string };
    };
  };
};

type DialogTolak = { item: InduksiUlang; jenis: 'jadwal' | 'bukti' };

const MENUNGGU_KEPUTUSAN = ['MENUNGGU', 'DIAJUKAN'];
const BOLEH_AJUKAN_ULANG = ['MENUNGGU', 'DIAJUKAN', 'DITOLAK', 'TERJADWAL'];

export default function InduksiUlangPage() {
  const { punyaPeran, profil, user } = useMcu();
  const lihatRiwayat = punyaPeran('HC', 'DOKTER', 'SHE', 'ADMIN_DEPT');
  // Admin Dept mengajukan & mengupload bukti; SHE menyetujui/menolak.
  // HC menjadi cadangan untuk kedua sisi.
  const bolehAjukan = punyaPeran('ADMIN_DEPT', 'HC');
  const bolehPutus = punyaPeran('SHE', 'HC');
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
  const [dialogVerifikasi, setDialogVerifikasi] = useState<InduksiUlang | null>(null);
  const [dialogTolak, setDialogTolak] = useState<DialogTolak | null>(null);

  const [inputTanggal, setInputTanggal] = useState('');
  const [inputCatatan, setInputCatatan] = useState('');
  const [inputAlasan, setInputAlasan] = useState('');
  const [inputBerkas, setInputBerkas] = useState<string | null>(null);
  const [mengunggah, setMengunggah] = useState(false);

  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [filterTahun, setFilterTahun] = useState('');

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
      if (filterStatus && item.status !== filterStatus) {
        return false;
      }

      const tanggal = new Date(item.tanggalDaftar);

      if (filterBulan && tanggal.getMonth() + 1 !== Number(filterBulan)) {
        return false;
      }

      if (filterTahun && tanggal.getFullYear() !== Number(filterTahun)) {
        return false;
      }

      if (
        kataKunci &&
        !item.karyawan.nama.toLowerCase().includes(kataKunci) &&
        !item.karyawan.nik.toLowerCase().includes(kataKunci)
      ) {
        return false;
      }

      return true;
    });
  }, [induksi, filterStatus, filterBulan, filterTahun, cari]);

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
    setInputBerkas(null);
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

  async function unggahBerkas(fileDipilih: File) {
    setMengunggah(true);
    setGalat(null);
    try {
      const file = fileDipilih.type.startsWith('image/')
        ? await compressImage(fileDipilih).catch(() => fileDipilih)
        : fileDipilih;
      const hasil = await mcuApi.unggah<{ path: string }>('/dokumen/induksi-ulang', file);
      setInputBerkas(hasil.path);
    } catch (error) {
      setGalat((error as Error).message);
      setInputBerkas(null);
    } finally {
      setMengunggah(false);
    }
  }

  async function bukaBerkas(item: InduksiUlang, jenis: 'lampiran' | 'bukti') {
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

  function daftarkan() {
    if (!dialogDaftar) return;
    const nama = dialogDaftar.hasilMcu.jadwalMcu.karyawan.nama;
    void jalankan(
      () =>
        mcuApi.kirim(`/induksi-ulang/rekomendasi/${dialogDaftar.id}/daftarkan`, {
          tanggalPelaksanaan: inputTanggal,
          catatan: inputCatatan.trim() || undefined,
          fileLampiran: inputBerkas ?? undefined,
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
          fileLampiran: inputBerkas ?? undefined,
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
          fileLampiran: inputBerkas ?? undefined,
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
    if (!dialogBukti || !inputBerkas) return;
    const item = dialogBukti;
    void jalankan(
      () =>
        mcuApi.kirim(`/induksi-ulang/${item.id}/bukti`, {
          fileBukti: inputBerkas,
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
      <input
        className={styles.input}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void unggahBerkas(file);
        }}
      />
      {mengunggah ? (
        <span style={{ fontSize: 11, color: '#4a5768' }}>Mengupload...</span>
      ) : inputBerkas ? (
        <span style={{ fontSize: 11, color: '#0b7a4b' }}>
          <UploadCloud size={11} /> Terupload
        </span>
      ) : null}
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
        <strong>Re-Induksi K3</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <ShieldCheck size={26} />
          </span>

          <div>
            <h1>Induksi Ulang K3 (Setelah FIT)</h1>
            <p>
              Admin Dept mengajukan tanggal induksi ulang untuk karyawan FIT, SHE
              menyetujui atau menolak. Setelah dilaksanakan, Admin Dept
              mengupload bukti dan SHE memverifikasi; saat disetujui sistem
              menetapkan masa berlaku MCU baru sekaligus jadwal siklus
              berikutnya.
            </p>
          </div>
        </div>

        <div className={styles.headActions}>
          <Link href="/hc/mcu" className={`${styles.tombol} ${styles.tombolNetral}`}>
            <ArrowLeft size={15} />
            Kembali
          </Link>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}
      {!memuat && perluTindakan > 0 ? (
        <Pesan jenis="info">
          {perluTindakan} induksi ulang menunggu tindakan Anda (lihat kolom Aksi).
        </Pesan>
      ) : null}

      {bolehAjukan ? (
        <Panel
          judul="Rekomendasi FIT Menunggu Pengajuan"
          keterangan={`${menunggu.length} karyawan FIT belum diajukan induksi ulang.`}
        >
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
                        <div className={styles.tableNama}>
                          <NamaRiwayat karyawanId={item.hasilMcu.jadwalMcu.karyawan.id} nama={item.hasilMcu.jadwalMcu.karyawan.nama} aktif={lihatRiwayat} />
                          <span>{item.hasilMcu.jadwalMcu.karyawan.nik}</span>
                        </div>
                      </td>
                      <td>{item.hasilMcu.jadwalMcu.departemen.namaDepartemen}</td>
                      <td>{formatTanggal(item.hasilMcu.jadwalMcu.tanggalMcu)}</td>
                      <td>{formatWaktu(item.tanggalSubmit)}</td>
                      <td>
                        <button
                          type="button"
                          className={`${styles.tombol} ${styles.tombolKecil}`}
                          onClick={() => {
                            resetInput();
                            setDialogDaftar(item);
                          }}
                        >
                          <UserPlus size={12} />
                          Ajukan Jadwal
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

      <Panel
        judul="Daftar Induksi Ulang"
        keterangan={`${induksiTampil.length} dari ${induksi.length} pengajuan tercatat.`}
        aksi={
          bolehTambahan ? (
            <button
              type="button"
              className={styles.tombol}
              onClick={() => void bukaTambahan()}
              title="Induksi ulang tanpa MCU baru, mis. setelah MCU Khusus, kembali dari cuti panjang, atau pindah area kerja"
            >
              <Plus size={14} />
              Induksi Ulang Tambahan
            </button>
          ) : null
        }
      >
        <div className={styles.filterBar}>
          <input
            className={styles.input}
            style={{ maxWidth: 220 }}
            placeholder="Cari nama atau NIK karyawan..."
            value={cari}
            onChange={(event) => setCari(event.target.value)}
          />

          <select
            className={styles.select}
            style={{ maxWidth: 210 }}
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            <option value="">Semua Status</option>
            <option value="DIAJUKAN">Menunggu Persetujuan SHE</option>
            <option value="DITOLAK">Ditolak SHE</option>
            <option value="TERJADWAL">Terjadwal</option>
            <option value="MENUNGGU_VERIFIKASI">Menunggu Verifikasi Bukti</option>
            <option value="SELESAI">Selesai</option>
          </select>

          <select
            className={styles.select}
            style={{ maxWidth: 160 }}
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
            style={{ maxWidth: 130 }}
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
                  <th>Departemen</th>
                  <th>Tanggal Ajuan</th>
                  <th>Tanggal Pelaksanaan</th>
                  <th>PIC SHE</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {induksiTampil.map((item) => {
                  const sendiri = milikSendiri(item.karyawan.id);
                  const putus = bolehPutus && !sendiri;
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className={styles.tableNama}>
                          <NamaRiwayat karyawanId={item.karyawan.id} nama={item.karyawan.nama} aktif={lihatRiwayat} />
                          <span>{item.karyawan.nik}</span>
                          {item.tambahan ? (
                            <span
                              className={styles.badge}
                              style={{ marginTop: 3 }}
                              title={item.alasanTambahan ? `Alasan: ${item.alasanTambahan}` : undefined}
                            >
                              Tambahan{item.alasanTambahan ? ` - ${item.alasanTambahan}` : ''}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td>{item.departemen.namaDepartemen}</td>
                      <td>{formatWaktu(item.tanggalDaftar)}</td>
                      <td>{formatTanggal(item.tanggalPelaksanaan)}</td>
                      <td>{item.she?.name ?? '-'}</td>

                      <td>
                        <BadgeStatus nilai={item.status} />
                        {item.alasanTolak && (item.status === 'DITOLAK' || item.status === 'TERJADWAL') ? (
                          <div style={{ marginTop: 4, fontSize: 10.5, lineHeight: 1.4, color: '#b42318', maxWidth: 220 }}>
                            {item.status === 'DITOLAK' ? 'Alasan ditolak' : 'Bukti ditolak'}: {item.alasanTolak}
                          </div>
                        ) : null}
                        {item.status === 'SELESAI' && !item.tambahan && item.karyawan.tanggalMcuBerikutnya ? (
                          <div
                            style={{ marginTop: 4, fontSize: 10.5, lineHeight: 1.4, color: '#56637a', whiteSpace: 'nowrap' }}
                            title="Masa berlaku MCU yang tersimpan di Data Karyawan"
                          >
                            MCU berikutnya: {formatTanggal(item.karyawan.tanggalMcuBerikutnya)}
                            <br />
                            Berlaku s/d {formatTanggal(item.karyawan.tanggalMcuExpired ?? null)}
                          </div>
                        ) : null}
                      </td>

                      <td>
                        <div className={styles.rowAksi}>
                          {adalahShe && sendiri && item.status !== 'SELESAI' ? (
                            <span
                              className={styles.badge}
                              title="Induksi ulang Anda sendiri disetujui oleh petugas SHE lain atau Admin HC"
                            >
                              Milik Anda - diproses SHE lain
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
                                <CheckCircle2 size={12} />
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
                                <XCircle size={12} />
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
                              <CheckCircle2 size={12} />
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
                              <UploadCloud size={12} />
                              Upload Bukti
                            </button>
                          ) : null}

                          {/* Admin Dept: ajukan ulang / ubah tanggal */}
                          {bolehAjukan && BOLEH_AJUKAN_ULANG.includes(item.status) ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${item.status === 'DITOLAK' ? '' : styles.tombolLembut} ${styles.tombolKecil}`}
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
                              <CalendarPlus size={12} />
                              {item.status === 'DITOLAK' ? 'Ajukan Ulang' : 'Ubah Tanggal'}
                            </button>
                          ) : null}

                          {item.fileLampiran ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => void bukaBerkas(item, 'lampiran')}
                            >
                              <Download size={12} />
                              Lampiran
                            </button>
                          ) : null}
                          {item.fileBukti ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => void bukaBerkas(item, 'bukti')}
                            >
                              <Download size={12} />
                              Bukti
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
                disabled={proses || mengunggah || !inputTanggal}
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
                min={hariIniLokal()}
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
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
                disabled={proses || mengunggah || !tambahanKaryawanId || !inputTanggal || !tambahanAlasan.trim()}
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
                min={hariIniLokal()}
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
              />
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
                disabled={proses || mengunggah || !inputTanggal}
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
                min={hariIniLokal()}
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
              />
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
                disabled={proses || mengunggah || !inputBerkas}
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
