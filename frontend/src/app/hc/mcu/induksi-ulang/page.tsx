'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/induksi-ulang/page.tsx
// FUNGSI: Pendaftaran & pelaksanaan induksi ulang K3 setelah FIT
// Referensi: Bagian 4.10 alur-workflow-mcu-periodik-v3.md
// ==================================================

import Link from 'next/link';
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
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
} from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  formatWaktu,
  mcuApi,
  type InduksiUlang,
  type Karyawan,
} from '@/lib/mcu-api';
import { useMcu } from '../layout';

/** Tanggal hari ini (WITA) "YYYY-MM-DD" untuk batas minimal input tanggal. */
function hariIniLokal() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar' }).format(new Date());
}
import styles from '../mcu.module.css';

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

export default function InduksiUlangPage() {
  const { punyaPeran, profil, user } = useMcu();
  const bolehDaftarkan = punyaPeran('ADMIN_DEPT', 'HC');
  const adalahShe = punyaPeran('SHE');
  // SHE juga karyawan: induksi ulang miliknya sendiri diproses SHE lain /
  // Admin HC (backend juga menolak). Admin portal tetap boleh sebagai cadangan.
  const adminPortal = ['ADMIN', 'SUPER_ADMIN', 'GRUP_LEADER_COMBEN'].includes(user.role);
  const milikSendiri = (karyawanId: number) =>
    !adminPortal && profil?.karyawan?.id === karyawanId;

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

  const [dialogDaftar, setDialogDaftar] = useState<RekomFitMenunggu | null>(
    null,
  );
  const [dialogJadwal, setDialogJadwal] = useState<InduksiUlang | null>(null);
  const [dialogSelesai, setDialogSelesai] = useState<InduksiUlang | null>(null);

  const [inputTanggal, setInputTanggal] = useState('');
  const [inputCatatan, setInputCatatan] = useState('');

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
        mcuApi.ambil<RekomFitMenunggu[]>(
          '/induksi-ulang/menunggu-pendaftaran',
        ),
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

  async function daftarkan() {
    if (!dialogDaftar) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(
        `/induksi-ulang/rekomendasi/${dialogDaftar.id}/daftarkan`,
        {
          tanggalPelaksanaan: inputTanggal,
          catatan: inputCatatan.trim() || undefined,
        },
      );

      setSukses(
        `Induksi ulang ${dialogDaftar.hasilMcu.jadwalMcu.karyawan.nama} terdaftar untuk tanggal ${formatTanggal(inputTanggal)} dan diteruskan ke akun SHE.`,
      );
      setDialogDaftar(null);
      setInputTanggal('');
      setInputCatatan('');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function hapusInduksi(item: InduksiUlang) {
    if (
      !confirm(
        `Hapus pendaftaran induksi ulang ${item.karyawan.nama}? Rekomendasi FIT-nya bisa didaftarkan ulang.`,
      )
    ) {
      return;
    }
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.hapus(`/induksi-ulang/${item.id}`);
      setSukses(`Pendaftaran induksi ulang ${item.karyawan.nama} dihapus.`);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function bukaTambahan() {
    setTambahanKaryawanId('');
    setTambahanAlasan('');
    setInputTanggal('');
    setInputCatatan('');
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

  async function daftarkanTambahan() {
    const karyawanDipilih = daftarKaryawan?.find((item) => String(item.id) === tambahanKaryawanId);
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.kirim('/induksi-ulang/tambahan', {
        karyawanId: Number(tambahanKaryawanId),
        tanggalPelaksanaan: inputTanggal,
        alasan: tambahanAlasan.trim(),
        catatan: inputCatatan.trim() || undefined,
      });
      setSukses(
        `Induksi ulang tambahan ${karyawanDipilih?.nama ?? ''} terdaftar untuk tanggal ${formatTanggal(inputTanggal)} dan diteruskan ke akun SHE.`,
      );
      setDialogTambahan(false);
      setInputTanggal('');
      setInputCatatan('');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function jadwalkan() {
    if (!dialogJadwal) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(`/induksi-ulang/${dialogJadwal.id}/jadwalkan`, {
        tanggalPelaksanaan: inputTanggal,
        catatan: inputCatatan.trim() || undefined,
      });

      setSukses('Jadwal induksi ulang tersimpan dan karyawan dinotifikasi.');
      setDialogJadwal(null);
      setInputTanggal('');
      setInputCatatan('');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function selesaikan() {
    if (!dialogSelesai) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(`/induksi-ulang/${dialogSelesai.id}/selesaikan`, {
        catatan: inputCatatan.trim() || undefined,
      });

      setSukses(
        'Induksi ulang selesai. Masa berlaku MCU baru dan pemicu siklus H-3 bulan berikutnya sudah diperbarui.',
      );
      setDialogSelesai(null);
      setInputCatatan('');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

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
              Rekomendasi FIT memicu pendaftaran induksi ulang oleh Admin Dept.
              SHE menjadwalkan dan melaksanakannya. Saat status selesai, sistem
              menetapkan masa berlaku MCU baru sekaligus jadwal siklus
              berikutnya.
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
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      <Panel
        judul="Rekomendasi FIT Menunggu Pendaftaran"
        keterangan={`${menunggu.length} karyawan FIT belum didaftarkan induksi ulang.`}
      >
        {memuat ? (
          <Memuat />
        ) : menunggu.length === 0 ? (
          <Kosong
            judul="Tidak ada yang menunggu"
            keterangan="Seluruh karyawan berstatus FIT sudah didaftarkan induksi ulang."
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
                        <strong>
                          {item.hasilMcu.jadwalMcu.karyawan.nama}
                        </strong>
                        <span>{item.hasilMcu.jadwalMcu.karyawan.nik}</span>
                      </div>
                    </td>

                    <td>
                      {item.hasilMcu.jadwalMcu.departemen.namaDepartemen}
                    </td>
                    <td>{formatTanggal(item.hasilMcu.jadwalMcu.tanggalMcu)}</td>
                    <td>{formatWaktu(item.tanggalSubmit)}</td>

                    <td>
                      <button
                        type="button"
                        className={`${styles.tombol} ${styles.tombolKecil}`}
                        onClick={() => {
                          setDialogDaftar(item);
                          setInputTanggal('');
                          setInputCatatan('');
                        }}
                        disabled={!bolehDaftarkan}
                      >
                        <UserPlus size={12} />
                        Daftarkan
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        judul="Daftar Induksi Ulang"
        keterangan={`${induksiTampil.length} dari ${induksi.length} pendaftaran tercatat.`}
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
            style={{ maxWidth: 170 }}
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            <option value="">Semua Status</option>
            <option value="MENUNGGU">Menunggu</option>
            <option value="TERJADWAL">Terjadwal</option>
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
        ) : induksiTampil.length === 0 ? (
          <Kosong
            judul="Belum ada induksi ulang"
            keterangan="Pendaftaran induksi ulang akan muncul di sini setelah didaftarkan Admin Dept."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Departemen</th>
                  <th>Tanggal Daftar</th>
                  <th>Tanggal Pelaksanaan</th>
                  <th>PIC SHE</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {induksiTampil.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className={styles.tableNama}>
                        <strong>{item.karyawan.nama}</strong>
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
                        {adalahShe && item.status !== 'SELESAI' && milikSendiri(item.karyawan.id) ? (
                          <span
                            className={styles.badge}
                            title="Induksi ulang Anda sendiri dijadwalkan dan diselesaikan oleh petugas SHE lain atau Admin HC"
                          >
                            Milik Anda - diproses SHE lain
                          </span>
                        ) : null}
                        {adalahShe && item.status !== 'SELESAI' && !milikSendiri(item.karyawan.id) ? (
                          <>
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolLembut} ${styles.tombolKecil}`}
                              onClick={() => {
                                setDialogJadwal(item);
                                setInputTanggal(item.tanggalPelaksanaan ? item.tanggalPelaksanaan.slice(0, 10) : '');
                                setInputCatatan(item.catatan ?? '');
                              }}
                            >
                              <CalendarPlus size={12} />
                              {item.tanggalPelaksanaan ? 'Ubah jadwal' : 'Jadwalkan'}
                            </button>

                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolKecil}`}
                              onClick={() => {
                                setDialogSelesai(item);
                                setInputCatatan(item.catatan ?? '');
                              }}
                            >
                              <CheckCircle2 size={12} />
                              Selesai
                            </button>
                          </>
                        ) : null}

                        {(bolehDaftarkan || (adalahShe && !milikSendiri(item.karyawan.id))) && item.status !== 'SELESAI' ? (
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolBahaya} ${styles.tombolKecil}`}
                            onClick={() => void hapusInduksi(item)}
                            disabled={proses}
                            title="Hapus pendaftaran induksi yang salah"
                          >
                            <Trash2 size={12} />
                            Hapus
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {dialogDaftar ? (
        <Dialog
          judul="Daftarkan Induksi Ulang"
          keterangan={`${dialogDaftar.hasilMcu.jadwalMcu.karyawan.nama} dinyatakan FIT dan akan diteruskan ke akun SHE.`}
          onTutup={() => setDialogDaftar(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogDaftar(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={daftarkan}
                disabled={proses || !inputTanggal}
              >
                {proses ? 'Mendaftarkan...' : 'Daftarkan ke SHE'}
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

            <Field label="Catatan (opsional)" lebar>
              <textarea
                className={styles.textarea}
                value={inputCatatan}
                onChange={(event) => setInputCatatan(event.target.value)}
              />
            </Field>
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 11, color: '#56637a' }}>
            Induksi langsung berstatus Terjadwal. SHE masih bisa mengubah tanggalnya bila perlu.
          </p>
        </Dialog>
      ) : null}

      {dialogTambahan ? (
        <Dialog
          judul="Induksi Ulang Tambahan"
          keterangan="Induksi ulang tanpa MCU baru (mis. setelah MCU Khusus, kembali dari cuti panjang, pindah area kerja). Masa berlaku MCU karyawan tidak berubah."
          onTutup={() => setDialogTambahan(false)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogTambahan(false)}
                disabled={proses}
              >
                Batal
              </button>
              <button
                type="button"
                className={styles.tombol}
                onClick={daftarkanTambahan}
                disabled={proses || !tambahanKaryawanId || !inputTanggal || !tambahanAlasan.trim()}
              >
                {proses ? 'Mendaftarkan...' : 'Daftarkan ke SHE'}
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

      {dialogJadwal ? (
        <Dialog
          judul={`Jadwalkan Induksi - ${dialogJadwal.karyawan.nama}`}
          onTutup={() => setDialogJadwal(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogJadwal(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={jadwalkan}
                disabled={proses || !inputTanggal}
              >
                {proses ? 'Menyimpan...' : 'Simpan Jadwal'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Tanggal Pelaksanaan">
              <input
                className={styles.input}
                type="date"
                value={inputTanggal}
                onChange={(event) => setInputTanggal(event.target.value)}
              />
            </Field>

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

      {dialogSelesai ? (
        <Dialog
          judul={`Selesaikan Induksi - ${dialogSelesai.karyawan.nama}`}
          keterangan="Menyelesaikan induksi akan menetapkan masa berlaku MCU baru dan menghitung ulang jadwal reminder H-3 bulan."
          onTutup={() => setDialogSelesai(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogSelesai(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={selesaikan}
                disabled={proses}
              >
                {proses ? 'Memproses...' : 'Tandai Selesai'}
              </button>
            </>
          }
        >
          <Field label="Catatan Pelaksanaan (opsional)" lebar>
            <textarea
              className={styles.textarea}
              value={inputCatatan}
              onChange={(event) => setInputCatatan(event.target.value)}
            />
          </Field>

          {dialogSelesai.karyawan.statusKerja === 'DIRUMAHKAN' ? (
            <div style={{ marginTop: 12 }}>
              <Pesan jenis="info">
                Karyawan berstatus dirumahkan. Setelah induksi selesai (FIT MCU
                tahap 2), status kerja otomatis dikembalikan menjadi Aktif.
              </Pesan>
            </div>
          ) : null}
        </Dialog>
      ) : null}
    </>
  );
}
