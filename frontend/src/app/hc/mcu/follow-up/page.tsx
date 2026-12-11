'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/follow-up/page.tsx
// FUNGSI: Siklus Follow Up sampai FIT tanpa dead-end
// Referensi: Bagian 4.7 alur-workflow-mcu-periodik-v3.md
// ==================================================

import Link from 'next/link';
import {
  AlarmClock,
  ArrowLeft,
  CalendarCheck,
  ClipboardCheck,
  Download,
  FileUp,
  Repeat2,
  Timer,
  Trash2,
  Upload,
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
  NamaRiwayat,
} from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  formatWaktu,
  labelStatus,
  mcuApi,
  unduhBerkas,
  namaPengunggah,
  type FollowUp,
  type HasilHalaman,
  type Klinik,
} from '@/lib/mcu-api';
import { PaginationBar, hitungTotalHalaman } from '@/components/pagination/pagination-bar';
import { useMcu } from '../layout';
import { compressImage } from '@/lib/compress-image';
import styles from '../mcu.module.css';

const UKURAN_HALAMAN = 20;

export default function FollowUpPage() {
  const { punyaPeran } = useMcu();
  const lihatRiwayat = punyaPeran('HC', 'DOKTER', 'SHE', 'ADMIN_DEPT');
  const adalahHc = punyaPeran('HC');
  // Jadwal & klinik FU diajukan Admin Dept (HC cadangan) di dalam rentang
  // tanggal yang ditentukan Dokter.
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
      });

      setSukses(
        `Reminder terkirim ke Admin Dept untuk penjadwalan FU ulang ${dialogReminder.karyawan.nama}.`,
      );
      setDialogReminder(null);
      setInputCatatan('');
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
            <Repeat2 size={26} />
          </span>

          <div>
            <h1>Follow Up (FU)</h1>
            <p>
              Dokter menentukan rentang tanggal Follow Up saat rekomendasi.
              Admin Dept mengajukan tanggal &amp; klinik FU di dalam rentang itu,
              klinik dikabari lewat WA lalu mengupload hasilnya untuk direview
              ulang Dokter. Bila rentang terlewat, HC me-reminder Admin Dept
              sampai FIT tercapai.
            </p>
          </div>
        </div>

        <div className={styles.headActions}>
          <Link
            href="/hc/mcu"
            className={`${styles.tombol} ${styles.tombolNetral}`}
          >
            <ArrowLeft size={15} />
            Kembali
          </Link>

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

      <Panel
        judul="Daftar Kasus Follow Up"
        keterangan={`${totalDaftar} kasus, ditampilkan ${daftar.length} per halaman, ${jumlahTerlambat} melewati batas waktu.`}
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
            style={{ maxWidth: 230 }}
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            <option value="">Semua Status</option>
            <option value="MENUNGGU_TANGGAL">Menunggu Tanggal</option>
            <option value="TERJADWAL">Terjadwal</option>
            <option value="TERLAKSANA">Menunggu Review Dokter</option>
            <option value="TERLAMBAT_RESCHEDULE">
              Terlambat - Jadwal Ulang
            </option>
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
                {new Intl.DateTimeFormat('id-ID', {
                  month: 'long',
                }).format(new Date(2026, index, 1))}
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
                  <th>Biaya</th>
                  <th>Rentang dari Dokter</th>
                  <th>Jadwal FU</th>
                  <th>Status</th>
                  <th>Reminder</th>
                  <th>Hasil FU</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {daftar.map((item) => {
                  const hasilTerakhir =
                    item.hasilFollowUp[0] ?? null;

                  return (
                    <tr key={item.id}>
                      <td>
                        <div className={styles.tableNama}>
                          <NamaRiwayat karyawanId={item.karyawan.id} nama={item.karyawan.nama} aktif={lihatRiwayat} />
                          <span>
                            {item.karyawan.departemen.namaDepartemen}
                          </span>
                        </div>
                      </td>

                      <td>Ke-{item.siklusKe}</td>
                      <td>
                        {item.posBiaya === 'DITANGGUNG_HCGA' ? (
                          <BadgeStatus nilai="SELESAI" teks="Ditanggung Perusahaan" />
                        ) : (
                          <BadgeStatus nilai="netral" teks="Mandiri" />
                        )}
                      </td>

                      <td>
                        {item.batasWaktuFu ? (
                          <>
                            {item.tanggalMulaiFu ? `${formatTanggal(item.tanggalMulaiFu)} s/d ` : 's/d '}
                            {formatTanggal(item.batasWaktuFu)}
                            {item.tanggalMulaiFu ? (
                              <div style={{ fontSize: 10.5, color: '#4a5768' }}>
                                {Math.round(
                                  (new Date(item.batasWaktuFu).getTime() - new Date(item.tanggalMulaiFu).getTime()) /
                                    86_400_000,
                                ) + 1}{' '}
                                hari
                              </div>
                            ) : null}
                            <div
                              style={{
                                marginTop: 4,
                                fontSize: 10.5,
                                color: item.melewatiBatas
                                  ? '#b62b22'
                                  : '#4a5768',
                              }}
                            >
                              {item.melewatiBatas
                                ? `Lewat ${Math.abs(item.sisaHariBatas ?? 0)} hari`
                                : `${item.sisaHariBatas} hari lagi`}
                            </div>
                          </>
                        ) : (
                          <BadgeStatus
                            nilai="MENUNGGU"
                            teks="Belum ditetapkan"
                          />
                        )}
                      </td>

                      <td>
                        {item.tanggalPilihanKaryawan ? (
                          <div className={styles.tableNama}>
                            <span>{formatTanggal(item.tanggalPilihanKaryawan)}</span>
                            <span>{item.klinik?.namaKlinik ?? item.namaKlinikManual ?? '-'}</span>
                          </div>
                        ) : (
                          <BadgeStatus nilai="MENUNGGU" teks="Belum diajukan" />
                        )}
                      </td>

                      <td>
                        <BadgeStatus nilai={item.status} />
                      </td>

                      <td>
                        {item.jumlahReminderHc > 0
                          ? `${item.jumlahReminderHc}x`
                          : '-'}
                      </td>

                      <td>
                        {hasilTerakhir ? (
                          <div className={styles.tableNama}>
                            <span>{formatWaktu(hasilTerakhir.tanggalSubmit)}</span>
                            <span>
                              {namaPengunggah(hasilTerakhir.tipePengunggah, hasilTerakhir.diunggahOleh, item.klinik?.namaKlinik ?? item.namaKlinikManual)}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: '#4a5768' }}>Belum ada</span>
                        )}
                      </td>

                      <td>
                        <div className={styles.rowAksi}>
                          {adalahHc && item.status !== 'SELESAI' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolLembut} ${styles.tombolKecil}`}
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
                              <Timer size={12} />
                              Rentang
                            </button>
                          ) : null}

                          {bolehPilihTanggal &&
                          item.batasWaktuFu &&
                          item.status !== 'SELESAI' &&
                          item.status !== 'TERLAKSANA' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolKecil}`}
                              onClick={() => {
                                setDialogTanggal(item);
                                setInputTanggal(item.tanggalPilihanKaryawan ? item.tanggalPilihanKaryawan.slice(0, 10) : '');
                                setInputKlinik(
                                  item.klinik ? String(item.klinik.id) : item.namaKlinikManual ? 'manual' : '',
                                );
                                setInputKlinikManual(item.namaKlinikManual ?? '');
                              }}
                            >
                              <CalendarCheck size={12} />
                              {item.tanggalPilihanKaryawan ? 'Ubah Jadwal' : 'Ajukan Jadwal'}
                            </button>
                          ) : null}

                          {bolehUnggah && item.status !== 'SELESAI' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => {
                                setDialogUnggah(item);
                                setBerkas(null);
                              }}
                            >
                              <Upload size={12} />
                              Hasil
                            </button>
                          ) : null}

                          {adalahHc &&
                          item.melewatiBatas &&
                          item.status !== 'SELESAI' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolBahaya} ${styles.tombolKecil}`}
                              onClick={() => {
                                setDialogReminder(item);
                                setInputCatatan('');
                              }}
                            >
                              <AlarmClock size={12} />
                              Reminder
                            </button>
                          ) : null}

                          {adalahDokter && item.status === 'TERLAKSANA' ? (
                            <Link
                              href="/hc/mcu/rekomendasi"
                              className={`${styles.tombol} ${styles.tombolKecil}`}
                              title="Tentukan FIT atau Follow Up lagi dari hasil FU ini (Antrean Review Ulang Hasil Follow Up)"
                            >
                              <ClipboardCheck size={12} />
                              Review
                            </Link>
                          ) : null}

                          {bolehBukaFile && hasilTerakhir ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() =>
                                unduhHasilFu(hasilTerakhir.id)
                              }
                            >
                              <Download size={12} />
                            </button>
                          ) : null}

                          {bolehUnggah &&
                          hasilTerakhir &&
                          hasilTerakhir.statusReview !== 'SELESAI' &&
                          !hasilTerakhir.rekomendasiBaru ? (
                            <>
                              <label
                                className={`${styles.tombol} ${styles.tombolLembut} ${styles.tombolKecil}`}
                                title="Ganti file hasil Follow Up yang salah upload"
                                style={{ cursor: proses ? 'not-allowed' : 'pointer' }}
                              >
                                <FileUp size={12} />
                                Ganti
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
                                className={`${styles.tombol} ${styles.tombolBahaya} ${styles.tombolKecil}`}
                                onClick={() => void hapusHasilFu(hasilTerakhir.id)}
                                disabled={proses}
                                title="Hapus hasil Follow Up yang salah upload"
                              >
                                <Trash2 size={12} />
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

        <PaginationBar
          halaman={halaman}
          totalHalaman={hitungTotalHalaman(totalDaftar, UKURAN_HALAMAN)}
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
                min={inputMulai || undefined}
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
                disabled={proses || !inputTanggal || !inputKlinik || (klinikManual && !inputKlinikManual.trim())}
              >
                {proses ? 'Menyimpan...' : 'Ajukan & Kabari Klinik'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Tanggal Pelaksanaan FU (wajib)">
              <input
                className={styles.input}
                type="date"
                min={(() => {
                  const hariIni = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
                  const mulai = dialogTanggal.tanggalMulaiFu?.slice(0, 10);
                  return mulai && mulai > hariIni ? mulai : hariIni;
                })()}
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
            <input
              className={styles.input}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={async (event) => {
                const file = event.target.files?.[0] ?? null;
                if (file && file.type.startsWith('image/')) {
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
          keterangan={`Batas ${formatTanggal(dialogReminder.batasWaktuFu)} terlewat. Admin Dept akan diminta menjadwalkan FU ulang.`}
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
                disabled={proses}
              >
                {proses ? 'Mengirim...' : 'Kirim Reminder'}
              </button>
            </>
          }
        >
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
