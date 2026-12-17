'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/follow-up/page.tsx
// FUNGSI: Siklus Follow Up sampai FIT tanpa dead-end
// Referensi: Bagian 4.7 alur-workflow-mcu-periodik-v3.md
// ==================================================

import Link from 'next/link';
import {
  AlarmClock,
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  ClipboardCheck,
  Eye,
  RefreshCw,
  Replace,
  Stethoscope,
  Timer,
  Trash2,
  Upload,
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
  ChipFilter,
  KaryawanSel,
  KartuStat,
  KotakCari,
  PaginasiMcu,
  Pil,
  barisWarna,
  hariSejak,
  tanggalPendek,
  type WarnaMcu,
} from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  mcuApi,
  unduhBerkas,
  namaPengunggah,
  type FollowUp,
  type HasilHalaman,
  type Klinik,
} from '@/lib/mcu-api';
import { useMcu } from '../layout';
import { compressImage } from '@/lib/compress-image';
import styles from '../mcu.module.css';

const UKURAN_HALAMAN = 20;

/** Status kasus FU untuk pil berwarna. */
function statusFu(item: FollowUp): { teks: string; warna: WarnaMcu } {
  switch (item.status) {
    case 'SELESAI':
      return { teks: 'Selesai', warna: 'hijau' };
    case 'TERLAKSANA':
      return { teks: 'Hasil masuk', warna: 'kuning' };
    case 'TERLAMBAT_RESCHEDULE':
      return { teks: 'Terlambat', warna: 'merah' };
    case 'TERJADWAL':
      return item.melewatiBatas ? { teks: 'Terlambat', warna: 'merah' } : { teks: 'Terjadwal', warna: 'biru' };
    default:
      return item.melewatiBatas ? { teks: 'Terlambat', warna: 'merah' } : { teks: 'Belum diajukan', warna: 'abu' };
  }
}

/** Tanggal (YYYY-MM-DD, WITA) hari ini ditambah n hari. */
function tanggalIsoHariIni(tambahHari: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(
    new Date(Date.now() + tambahHari * 86_400_000),
  );
}

/** Tanggal paling awal yang boleh dipilih untuk pelaksanaan FU. */
function minTanggalFu(item: FollowUp): string {
  const hariIni = tanggalIsoHariIni(0);
  const mulai = item.tanggalMulaiFu?.slice(0, 10);
  return mulai && mulai > hariIni ? mulai : hariIni;
}

/** Batas FU sudah lewat sehingga tidak ada tanggal yang bisa dipilih. */
function batasFuTerlewat(item: FollowUp): boolean {
  const batas = item.batasWaktuFu?.slice(0, 10);
  return Boolean(batas && batas < minTanggalFu(item));
}

/** Tanggal rentang: tanpa tahun bila tahun berjalan. */
function tglRentang(nilai: string): string {
  return tanggalPendek(nilai, nilai.slice(0, 4) === String(new Date().getFullYear()));
}

/** Persen rentang Dokter yang sudah terpakai (0-100) untuk bar sisa waktu. */
function persenRentang(item: FollowUp): number {
  if (!item.batasWaktuFu) return 0;
  if (item.status === 'SELESAI' || item.melewatiBatas) return 100;
  const mulai = item.tanggalMulaiFu ? hariSejak(item.tanggalMulaiFu) : 0;
  const sisa = item.sisaHariBatas ?? 0;
  const total = mulai + sisa;
  if (total <= 0) return 100;
  return Math.min(100, Math.max(4, Math.round((mulai / total) * 100)));
}

export default function FollowUpPage() {
  const { punyaPeran } = useMcu();
  const lihatRiwayat = punyaPeran('HC', 'DOKTER', 'SHE', 'ADMIN_DEPT');
  const adalahHc = punyaPeran('HC');
  // Admin Dept menetapkan tanggal & klinik FU sesuai rentang Dokter; HC menjadi cadangan.
  const bolehPilihTanggal = punyaPeran('HC', 'ADMIN_DEPT');
  const bolehUnggah = punyaPeran('KARYAWAN', 'SHE', 'HC', 'ADMIN_DEPT', 'KLINIK');
  const bolehBukaFile = punyaPeran('HC', 'DOKTER');
  const adalahDokter = punyaPeran('DOKTER');

  const [daftar, setDaftar] = useState<FollowUp[]>([]);
  const [klinik, setKlinik] = useState<Klinik[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [filterTahun, setFilterTahun] = useState('');
  const [halaman, setHalaman] = useState(1);
  const [totalDaftar, setTotalDaftar] = useState(0);
  const [jumlahTerlambat, setJumlahTerlambat] = useState(0);
  const [jumlah, setJumlah] = useState<{
    semua: number;
    menunggu: number;
    terjadwal: number;
    terlambat: number;
    terlaksana: number;
    selesai: number;
  } | null>(null);

  const [dialogBatas, setDialogBatas] = useState<FollowUp | null>(null);
  const [dialogTanggal, setDialogTanggal] = useState<FollowUp | null>(null);
  const [dialogUnggah, setDialogUnggah] = useState<FollowUp | null>(null);
  const [dialogReminder, setDialogReminder] = useState<FollowUp | null>(null);

  const [inputTanggal, setInputTanggal] = useState('');
  const [inputMulai, setInputMulai] = useState('');
  const [inputKlinik, setInputKlinik] = useState('');
  // Klinik di luar daftar master: pilih "Lainnya" lalu ketik nama kliniknya.
  const [inputKlinikManual, setInputKlinikManual] = useState('');
  const klinikManual = inputKlinik === 'manual';
  const [inputPosBiaya, setInputPosBiaya] = useState<'MANDIRI' | 'DITANGGUNG_HCGA'>('MANDIRI');
  const [inputCatatan, setInputCatatan] = useState('');
  const [inputBatasBaru, setInputBatasBaru] = useState('');
  const [berkas, setBerkas] = useState<File | null>(null);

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

      // Jumlah per status (tombol pilihan & kartu), mengikuti filter lain.
      const hitung = (statusFuNilai?: string) => {
        const p = new URLSearchParams(parameter);
        p.delete('status');
        if (statusFuNilai) p.set('status', statusFuNilai);
        p.set('halaman', '1');
        p.set('ukuranHalaman', '1');
        return mcuApi.ambil<HasilHalaman<FollowUp>>(`/follow-up?${p.toString()}`).then((h) => h.total);
      };
      void Promise.all([
        hitung(),
        hitung('MENUNGGU_TANGGAL'),
        hitung('TERJADWAL'),
        hitung('TERLAMBAT_RESCHEDULE'),
        hitung('TERLAKSANA'),
        hitung('SELESAI'),
      ])
        .then(([semua, menunggu, terjadwal, terlambat, terlaksana, selesai]) =>
          setJumlah({ semua, menunggu, terjadwal, terlambat, terlaksana, selesai }),
        )
        .catch(() => setJumlah(null));

      // "Jumlah terlambat" dihitung terpisah (tanpa halaman) supaya tetap
      // benar untuk SELURUH data, bukan cuma yang sedang ditampilkan.
      const [hasilFu, daftarKlinik, daftarTerlambat] = await Promise.all([
        mcuApi.ambil<HasilHalaman<FollowUp>>(`/follow-up?${parameter.toString()}`),
        mcuApi.ambil<Klinik[]>('/klinik?hanyaAktif=true'),
        mcuApi.ambil<FollowUp[]>('/follow-up?terlambat=true'),
      ]);

      setDaftar(hasilFu.data);
      setTotalDaftar(hasilFu.total);
      setKlinik(daftarKlinik);
      setJumlahTerlambat(daftarTerlambat.length);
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

  async function simpanBatas() {
    if (!dialogBatas) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(`/follow-up/${dialogBatas.id}/batas-waktu`, {
        tanggalMulaiFu: inputMulai || undefined,
        batasWaktuFu: inputTanggal,
        klinikId: inputKlinik ? Number(inputKlinik) : undefined,
        posBiaya: inputPosBiaya,
      });

      setSukses(
        `Rentang FU ${dialogBatas.karyawan.nama} diperbarui. Karyawan sudah dinotifikasi.`,
      );
      setDialogBatas(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function simpanTanggal() {
    if (!dialogTanggal) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(`/follow-up/${dialogTanggal.id}/pilih-tanggal`, {
        tanggalPilihanKaryawan: inputTanggal,
        ...(klinikManual
          ? { namaKlinikManual: inputKlinikManual.trim() }
          : { klinikId: inputKlinik ? Number(inputKlinik) : undefined }),
      });

      setSukses(
        `Jadwal Follow Up ${dialogTanggal.karyawan.nama} tersimpan. Klinik tujuan & karyawan sudah dinotifikasi.`,
      );
      setDialogTanggal(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function unggahHasil() {
    if (!dialogUnggah || !berkas) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.unggah(`/follow-up/${dialogUnggah.id}/unggah-hasil`, berkas);

      setSukses(
        'Hasil Follow Up terupload dan masuk antrean review ulang Dokter.',
      );
      setDialogUnggah(null);
      setBerkas(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function kirimReminder() {
    if (!dialogReminder) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(`/follow-up/${dialogReminder.id}/reminder`, {
        catatan: inputCatatan.trim() || undefined,
        batasBaru: inputBatasBaru || undefined,
      });

      setSukses(
        `Reminder terkirim ke Admin Dept untuk penjadwalan FU ulang ${dialogReminder.karyawan.nama}.`,
      );
      setDialogReminder(null);
      setInputCatatan('');
      setInputBatasBaru('');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function tandaiSemuaTerlambat() {
    setProses(true);
    setGalat(null);

    try {
      const hasil = await mcuApi.kirim<{ diproses: number }>(
        '/follow-up/tandai-terlambat',
      );

      setSukses(
        `${hasil.diproses} kasus FU melewati batas ditandai dan Admin Dept sudah di-reminder.`,
      );
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  /** Ganti/hapus hasil FU salah upload - selama belum direview ulang Dokter. */
  async function gantiHasilFu(idHasil: number, file: File | undefined) {
    if (!file) return;
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.gantiFile(`/follow-up/hasil/${idHasil}/file`, file);
      setSukses('File hasil Follow Up berhasil diganti.');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function hapusHasilFu(idHasil: number) {
    if (!confirm('Hapus hasil Follow Up ini? Hasil bisa diupload ulang setelahnya.')) return;
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.hapus(`/follow-up/hasil/${idHasil}`);
      setSukses('Hasil Follow Up dihapus.');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function unduhHasilFu(idHasil: number) {
    setGalat(null);

    try {
      await unduhBerkas(`/follow-up/hasil/${idHasil}/file`, 'Hasil Follow Up MCU');
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Follow Up</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <RefreshCw size={26} />
          </span>

          <div>
            <h1>Follow Up</h1>
            <p>Ajukan jadwal &amp; klinik FU di dalam rentang tanggal dari Dokter.</p>
          </div>
        </div>

        <div className={styles.headActions}>
          {adalahHc ? (
            <button
              type="button"
              className={`${styles.tombol} ${styles.tombolBahaya}`}
              onClick={tandaiSemuaTerlambat}
              disabled={proses || jumlahTerlambat === 0}
            >
              <AlarmClock size={15} />
              Reminder Semua Terlambat ({jumlahTerlambat})
            </button>
          ) : null}
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      <div className={styles.statGrid}>
        <KartuStat ikon={<CalendarClock />} nilai={jumlah?.menunggu ?? '-'} label="Belum diajukan" warna="biru" />
        <KartuStat ikon={<RefreshCw />} nilai={jumlah?.terjadwal ?? '-'} label="Terjadwal" warna="kuning" />
        <KartuStat ikon={<AlertTriangle />} nilai={jumlahTerlambat} label="Terlambat" warna="merah" penting />
        <KartuStat ikon={<ClipboardCheck />} nilai={jumlah?.terlaksana ?? '-'} label="Hasil masuk" warna="hijau" />
      </div>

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
              { nilai: 'MENUNGGU_TANGGAL', label: 'Belum diajukan', jumlah: jumlah?.menunggu, warna: 'abu' },
              { nilai: 'TERJADWAL', label: 'Terjadwal', jumlah: jumlah?.terjadwal, warna: 'biru' },
              { nilai: 'TERLAMBAT_RESCHEDULE', label: 'Terlambat', jumlah: jumlah?.terlambat, warna: 'merah' },
              { nilai: 'TERLAKSANA', label: 'Hasil masuk', jumlah: jumlah?.terlaksana, warna: 'kuning' },
              { nilai: 'SELESAI', label: 'Selesai', jumlah: jumlah?.selesai, warna: 'hijau' },
            ]}
          />
        </div>

        {memuat ? (
          <Memuat />
        ) : daftar.length === 0 ? (
          <Kosong
            judul="Belum ada kasus Follow Up"
            keterangan="Kasus FU dibuat otomatis saat Dokter menerbitkan rekomendasi Follow Up."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Siklus</th>
                  <th>Rentang dari Dokter</th>
                  <th>Jadwal FU</th>
                  <th>Status</th>
                  <th>Hasil FU</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {daftar.map((item) => {
                  const hasilTerakhir =
                    item.hasilFollowUp[0] ?? null;
                  const status = statusFu(item);
                  const persen = persenRentang(item);
                  const terlambat = item.melewatiBatas && item.status !== 'SELESAI' && item.status !== 'TERLAKSANA';

                  return (
                    <tr key={item.id} {...barisWarna(terlambat ? 'merah' : null)}>
                      <td>
                        <KaryawanSel
                          karyawanId={item.karyawan.id}
                          nama={item.karyawan.nama}
                          aktif={lihatRiwayat}
                          sub={`${item.karyawan.nik} · ${item.karyawan.departemen.namaDepartemen}`}
                        />
                      </td>

                      <td><Pil warna="ungu">FU ke-{item.siklusKe}</Pil></td>

                      <td>
                        {item.batasWaktuFu ? (
                          <span className={styles.rentang}>
                            <b>
                              {item.tanggalMulaiFu ? `${tglRentang(item.tanggalMulaiFu)} – ` : 's/d '}
                              {tglRentang(item.batasWaktuFu)}
                            </b>
                            <span>
                              <i
                                style={{
                                  width: `${persen}%`,
                                  background:
                                    item.status === 'SELESAI' || item.status === 'TERLAKSANA'
                                      ? '#0f8f5f'
                                      : terlambat
                                        ? '#dc2f26'
                                        : persen > 60
                                          ? '#e3b008'
                                          : '#2f6fe4',
                                }}
                              />
                            </span>
                            <small className={styles.subKecil} style={terlambat ? { color: '#a8231b' } : undefined}>
                              {item.status === 'SELESAI'
                                ? 'Selesai'
                                : item.status === 'TERLAKSANA'
                                  ? 'Hasil sudah masuk'
                                  : item.melewatiBatas
                                  ? `Lewat ${Math.abs(item.sisaHariBatas ?? 0)} hari`
                                  : `${item.sisaHariBatas} hari lagi`}
                            </small>
                          </span>
                        ) : (
                          <Pil warna="abu">Belum ditetapkan</Pil>
                        )}
                      </td>

                      <td>
                        {item.tanggalPilihanKaryawan ? (
                          <>
                            <b>{tanggalPendek(item.tanggalPilihanKaryawan)}</b>
                            <span className={styles.subKecil}>
                              {item.klinik?.namaKlinik ?? (item.namaKlinikManual ? `${item.namaKlinikManual} (manual)` : '-')}
                            </span>
                          </>
                        ) : (
                          <span className={styles.redup}>Belum diajukan</span>
                        )}
                        <span className={styles.subKecil}>
                          Biaya: {item.posBiaya === 'DITANGGUNG_HCGA' ? 'Perusahaan' : 'Mandiri'}
                        </span>
                      </td>

                      <td>
                        <Pil warna={status.warna}>{status.teks}</Pil>
                        {item.jumlahReminderHc > 0 ? (
                          <span className={styles.subKecil} style={{ color: '#a8231b', fontWeight: 700 }}>
                            Reminder {item.jumlahReminderHc}x
                          </span>
                        ) : null}
                      </td>

                      <td>
                        {hasilTerakhir ? (
                          <>
                            {tanggalPendek(hasilTerakhir.tanggalSubmit)}
                            <span className={styles.subKecil}>
                              {namaPengunggah(hasilTerakhir.tipePengunggah, hasilTerakhir.diunggahOleh, item.klinik?.namaKlinik ?? item.namaKlinikManual)}
                            </span>
                          </>
                        ) : (
                          <span className={styles.redup}>–</span>
                        )}
                      </td>

                      <td>
                        <div className={styles.rowAksi}>
                          {adalahHc && item.status !== 'SELESAI' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                              title="Koreksi rentang FU & pembiayaan"
                              aria-label="Koreksi rentang FU"
                              onClick={() => {
                                setDialogBatas(item);
                                setInputMulai(item.tanggalMulaiFu ? item.tanggalMulaiFu.slice(0, 10) : '');
                                setInputTanggal(item.batasWaktuFu ? item.batasWaktuFu.slice(0, 10) : '');
                                setInputKlinik(
                                  item.klinik ? String(item.klinik.id) : '',
                                );
                                setInputPosBiaya(item.posBiaya);
                              }}
                            >
                              <Timer size={14} />
                            </button>
                          ) : null}

                          {bolehPilihTanggal &&
                          item.batasWaktuFu &&
                          item.status !== 'SELESAI' &&
                          item.status !== 'TERLAKSANA' ? (
                            <button
                              type="button"
                              className={
                                item.tanggalPilihanKaryawan
                                  ? `${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`
                                  : `${styles.tombol} ${styles.tombolKecil}`
                              }
                              title={item.tanggalPilihanKaryawan ? 'Ubah jadwal & klinik FU' : 'Ajukan jadwal & klinik FU'}
                              onClick={() => {
                                setDialogTanggal(item);
                                setInputTanggal(item.tanggalPilihanKaryawan ? item.tanggalPilihanKaryawan.slice(0, 10) : '');
                                setInputKlinik(
                                  item.klinik ? String(item.klinik.id) : item.namaKlinikManual ? 'manual' : '',
                                );
                                setInputKlinikManual(item.namaKlinikManual ?? '');
                              }}
                            >
                              <CalendarPlus size={14} />
                              {item.tanggalPilihanKaryawan ? null : 'Ajukan Jadwal'}
                            </button>
                          ) : null}

                          {bolehUnggah &&
                          item.status === 'TERJADWAL' &&
                          Boolean(item.tanggalPilihanKaryawan && item.tanggalPilihanKaryawan.slice(0, 10) <= tanggalIsoHariIni(0)) ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                              title="Upload hasil Follow Up"
                              aria-label="Upload hasil Follow Up"
                              onClick={() => {
                                setDialogUnggah(item);
                                setBerkas(null);
                              }}
                            >
                              <Upload size={14} />
                            </button>
                          ) : null}

                          {adalahHc &&
                          item.melewatiBatas &&
                          item.status !== 'SELESAI' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolBahaya} ${styles.tombolIkon}`}
                              title="Kirim reminder ke Admin Dept"
                              aria-label="Kirim reminder"
                              onClick={() => {
                                setDialogReminder(item);
                                setInputCatatan('');
                                setInputBatasBaru(tanggalIsoHariIni(14));
                              }}
                            >
                              <AlarmClock size={14} />
                            </button>
                          ) : null}

                          {adalahDokter && item.status === 'TERLAKSANA' ? (
                            <Link
                              href="/hc/mcu/rekomendasi?tab=ulang"
                              className={`${styles.tombol} ${styles.tombolKecil}`}
                              title="Tentukan FIT atau Follow Up lagi dari hasil FU ini (Antrean Review Ulang Hasil Follow Up)"
                            >
                              <Stethoscope size={14} />
                              Review
                            </Link>
                          ) : null}

                          {bolehBukaFile && hasilTerakhir ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                              title="Lihat file hasil Follow Up"
                              aria-label="Lihat file hasil Follow Up"
                              onClick={() =>
                                unduhHasilFu(hasilTerakhir.id)
                              }
                            >
                              <Eye size={14} />
                            </button>
                          ) : null}

                          {bolehUnggah &&
                          hasilTerakhir &&
                          hasilTerakhir.statusReview !== 'SELESAI' &&
                          !hasilTerakhir.rekomendasiBaru ? (
                            <>
                              <label
                                className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                                title="Ganti file hasil Follow Up yang salah upload"
                                aria-label="Ganti file hasil Follow Up"
                                style={{ cursor: proses ? 'not-allowed' : 'pointer' }}
                              >
                                <Replace size={14} />
                                <input
                                  type="file"
                                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                                  hidden
                                  disabled={proses}
                                  onChange={(event) => {
                                    void gantiHasilFu(hasilTerakhir.id, event.target.files?.[0]);
                                    event.target.value = '';
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon} ${styles.tombolIkonBahaya}`}
                                onClick={() => void hapusHasilFu(hasilTerakhir.id)}
                                disabled={proses}
                                title="Hapus hasil Follow Up yang salah upload"
                                aria-label="Hapus hasil Follow Up"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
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

        <PaginasiMcu
          halaman={halaman}
          total={totalDaftar}
          ukuran={UKURAN_HALAMAN}
          satuan="kasus"
          onGanti={setHalaman}
        />
      </Panel>

      {dialogBatas ? (
        <Dialog
          judul={`Koreksi Rentang FU - ${dialogBatas.karyawan.nama}`}
          keterangan="Rentang utama ditentukan Dokter saat rekomendasi. HC dapat mengoreksinya serta menetapkan pembiayaan."
          onTutup={() => setDialogBatas(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogBatas(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={simpanBatas}
                disabled={proses || !inputTanggal}
              >
                {proses ? 'Menyimpan...' : 'Simpan'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Dari tanggal">
              <input
                className={styles.input}
                type="date"
                value={inputMulai}
                onChange={(event) => setInputMulai(event.target.value)}
              />
            </Field>

            <Field label="Sampai tanggal">
              <input
                className={styles.input}
                type="date"
                min={inputMulai && inputMulai > tanggalIsoHariIni(0) ? inputMulai : tanggalIsoHariIni(0)}
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
              />
            </Field>

            <Field label="Klinik Rujukan (opsional)">
              <select
                className={styles.select}
                value={inputKlinik}
                onChange={(event) => setInputKlinik(event.target.value)}
              >
                <option value="">Bebas / belum ditentukan</option>
                {klinik.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.namaKlinik}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Pembiayaan Follow Up">
              <select
                className={styles.select}
                value={inputPosBiaya}
                onChange={(event) =>
                  setInputPosBiaya(event.target.value as 'MANDIRI' | 'DITANGGUNG_HCGA')
                }
              >
                <option value="MANDIRI">Mandiri oleh karyawan</option>
                <option value="DITANGGUNG_HCGA">Ditanggung Perusahaan</option>
              </select>
            </Field>
          </div>
        </Dialog>
      ) : null}

      {dialogTanggal ? (
        <Dialog
          judul={`Ajukan Jadwal FU - ${dialogTanggal.karyawan.nama}`}
          keterangan={`Rentang dari Dokter: ${dialogTanggal.tanggalMulaiFu ? `${formatTanggal(dialogTanggal.tanggalMulaiFu)} s/d ` : 'sampai '}${formatTanggal(dialogTanggal.batasWaktuFu)}. Klinik tujuan akan dikabari lewat WA.`}
          onTutup={() => setDialogTanggal(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogTanggal(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={simpanTanggal}
                disabled={
                  proses ||
                  batasFuTerlewat(dialogTanggal) ||
                  !inputTanggal ||
                  !inputKlinik ||
                  (klinikManual && !inputKlinikManual.trim())
                }
              >
                {proses ? 'Menyimpan...' : 'Ajukan & Kabari Klinik'}
              </button>
            </>
          }
        >
          {batasFuTerlewat(dialogTanggal) ? (
            <Pesan jenis="error">
              Batas FU {formatTanggal(dialogTanggal.batasWaktuFu)} sudah terlewat, jadi belum ada tanggal yang bisa
              dipilih. Minta HC menetapkan batas baru (Reminder FU Ulang / Koreksi rentang FU).
            </Pesan>
          ) : null}
          <div className={styles.formGrid}>
            <Field label="Tanggal Pelaksanaan FU (wajib)">
              <input
                className={styles.input}
                type="date"
                min={minTanggalFu(dialogTanggal)}
                max={dialogTanggal.batasWaktuFu?.slice(0, 10)}
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
              />
            </Field>

            <Field label="Klinik Tujuan (wajib)">
              <select
                className={styles.select}
                value={inputKlinik}
                onChange={(event) => setInputKlinik(event.target.value)}
              >
                <option value="">Pilih klinik...</option>
                {klinik.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.namaKlinik}
                  </option>
                ))}
                <option value="manual">Lainnya (ketik manual)...</option>
              </select>
            </Field>

            {klinikManual ? (
              <Field label="Nama Klinik (manual)">
                <input
                  className={styles.input}
                  maxLength={150}
                  placeholder="Ketik nama klinik / rumah sakit tujuan"
                  value={inputKlinikManual}
                  onChange={(event) => setInputKlinikManual(event.target.value)}
                />
                <span style={{ fontSize: 11, color: '#4a5768' }}>
                  Klinik di luar daftar tidak dikabari lewat WA; hasil FU diupload HC / Admin Dept.
                </span>
              </Field>
            ) : null}
          </div>

          <div style={{ marginTop: 12 }}>
            <Pesan jenis="info">
              Surat rujukan FU sudah diterbitkan Dokter pada tahap rekomendasi
              dan dapat diunduh dari halaman Rekomendasi. Pembiayaan mengikuti
              keputusan HC: {dialogTanggal.posBiaya === 'DITANGGUNG_HCGA'
                ? 'ditanggung perusahaan'
                : 'mandiri oleh karyawan'}.
            </Pesan>
          </div>
        </Dialog>
      ) : null}

      {dialogUnggah ? (
        <Dialog
          judul={`Upload Hasil FU - ${dialogUnggah.karyawan.nama}`}
          keterangan="Hasil diupload klinik tujuan; HC atau Admin Dept dapat mengupload bila klinik belum terkoneksi."
          onTutup={() => setDialogUnggah(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogUnggah(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={unggahHasil}
                disabled={proses || !berkas}
              >
                {proses ? 'Mengupload...' : 'Upload Hasil FU'}
              </button>
            </>
          }
        >
          <Field label="Berkas Hasil Follow Up" lebar>
            <PilihBerkas
              onPilih={async ([file]) => {
                if (file.type.startsWith('image/')) {
                  setBerkas(await compressImage(file).catch(() => file));
                  return;
                }
                setBerkas(file);
              }}
            />
          </Field>
        </Dialog>
      ) : null}

      {dialogReminder ? (
        <Dialog
          judul={`Reminder FU Ulang - ${dialogReminder.karyawan.nama}`}
          keterangan={`Batas ${formatTanggal(dialogReminder.batasWaktuFu)} terlewat. Tetapkan batas baru agar Admin Dept bisa menjadwalkan FU ulang.`}
          onTutup={() => setDialogReminder(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogReminder(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolBahaya}`}
                onClick={kirimReminder}
                disabled={proses || !inputBatasBaru}
              >
                {proses ? 'Mengirim...' : 'Kirim Reminder'}
              </button>
            </>
          }
        >
          <Field label="Batas FU baru (wajib)">
            <input
              className={styles.input}
              type="date"
              min={tanggalIsoHariIni(0)}
              value={inputBatasBaru}
              onChange={(event) => setInputBatasBaru(event.target.value)}
            />
          </Field>
          <Field label="Catatan HC (opsional)" lebar>
            <textarea
              className={styles.textarea}
              value={inputCatatan}
              onChange={(event) => setInputCatatan(event.target.value)}
              placeholder="Contoh: mohon dijadwalkan ulang minggu depan"
            />
          </Field>
        </Dialog>
      ) : null}
    </>
  );
}
