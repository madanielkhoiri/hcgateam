'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/karyawan/page.tsx
// FUNGSI: Tracking MCU per karyawan (tanggal terakhir/expired, status
// kerja) + reminder H-3 bulan. Identitas karyawan (NIK, nama, kontak,
// departemen, jabatan) dikelola di card Database Karyawan - halaman
// ini hanya memilih karyawan yang sudah ada lalu mengatur data MCU-nya.
// Referensi: Bagian 4.1 & 4.11 alur-workflow-mcu-periodik-v3.md
// ==================================================

import Link from 'next/link';
import { ArrowLeft, BellRing, Database, FileUp, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeStatus,
  Dialog,
  Field,
  Kosong,
  Memuat,
  Panel,
  Pesan,
} from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  labelStatus,
  mcuApi,
  nilaiInputTanggal,
  type Departemen,
  type GenderKaryawan,
  type Karyawan,
} from '@/lib/mcu-api';
import { karyawanApi } from '@/lib/karyawan-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

type FormTambahKaryawan = {
  nik: string;
  nama: string;
  gender: GenderKaryawan | '';
  departemenId: string;
  jabatan: string;
  email: string;
  noTelepon: string;
};

const formTambahKosong: FormTambahKaryawan = {
  nik: '',
  nama: '',
  gender: '',
  departemenId: '',
  jabatan: '',
  email: '',
  noTelepon: '',
};

type FormMcuKaryawan = {
  tanggalMcuTerakhir: string;
  tanggalMcuExpired: string;
  statusKerja: 'AKTIF' | 'DIRUMAHKAN' | 'RESIGN';
  statusKesehatanDirumahkan: string;
};

/** Tanggal expired MCU berlaku 1 tahun sejak MCU terakhir (format YYYY-MM-DD). */
function tambahSatuTahun(tanggalIso: string): string {
  const [tahun, bulan, hari] = tanggalIso.split('-').map(Number);
  const tanggal = new Date(tahun + 1, bulan - 1, hari);

  const y = tanggal.getFullYear();
  const m = String(tanggal.getMonth() + 1).padStart(2, '0');
  const d = String(tanggal.getDate()).padStart(2, '0');

  return `${y}-${m}-${d}`;
}

const formKosong: FormMcuKaryawan = {
  tanggalMcuTerakhir: '',
  tanggalMcuExpired: '',
  statusKerja: 'AKTIF',
  statusKesehatanDirumahkan: '',
};

export default function KaryawanMcuPage() {
  const { punyaPeran } = useMcu();
  const bolehKelola = punyaPeran('HC');
  const bolehUbahExpired = punyaPeran('HC', 'ADMIN_DEPT');
  const adminDeptTerbatas = punyaPeran('ADMIN_DEPT') && !punyaPeran('HC');

  const [karyawan, setKaryawan] = useState<Karyawan[]>([]);
  const [departemen, setDepartemen] = useState<Departemen[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [proses, setProses] = useState(false);

  const [cari, setCari] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [hanyaJatuhTempo, setHanyaJatuhTempo] = useState(false);

  const [karyawanDiedit, setKaryawanDiedit] = useState<Karyawan | null>(null);
  const [form, setForm] = useState<FormMcuKaryawan>(formKosong);
  const [expiredDiedit, setExpiredDiedit] = useState<Karyawan | null>(null);
  const [tanggalExpiredEdit, setTanggalExpiredEdit] = useState('');

  const [tambahTerbuka, setTambahTerbuka] = useState(false);
  const [formTambah, setFormTambah] =
    useState<FormTambahKaryawan>(formTambahKosong);
  const fileImportRef = useRef<HTMLInputElement>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);

    try {
      const parameter = new URLSearchParams();

      if (filterDept) {
        parameter.set('departemenId', filterDept);
      }

      if (filterStatus) {
        parameter.set('statusKerja', filterStatus);
      }

      if (cari.trim()) {
        parameter.set('cari', cari.trim());
      }

      const kueri = parameter.toString();

      const [daftarKaryawan, daftarDept] = await Promise.all([
        mcuApi.ambil<Karyawan[]>(`/karyawan${kueri ? `?${kueri}` : ''}`),
        mcuApi.ambil<Departemen[]>('/departemen'),
      ]);

      setKaryawan(daftarKaryawan);
      setDepartemen(daftarDept);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [cari, filterDept, filterStatus]);

  useEffect(() => {
    void muat();
  }, [muat]);

  const tampil = useMemo(
    () =>
      hanyaJatuhTempo
        ? karyawan.filter((item) => item.sudahJatuhTempo)
        : karyawan,
    [karyawan, hanyaJatuhTempo],
  );

  const jumlahJatuhTempo = useMemo(
    () => karyawan.filter((item) => item.sudahJatuhTempo).length,
    [karyawan],
  );

  function bukaEdit(item: Karyawan) {
    setKaryawanDiedit(item);
    setForm({
      tanggalMcuTerakhir: nilaiInputTanggal(item.tanggalMcuTerakhir),
      tanggalMcuExpired: nilaiInputTanggal(item.tanggalMcuExpired),
      statusKerja: item.statusKerja,
      statusKesehatanDirumahkan: item.statusKesehatanDirumahkan ?? '',
    });
  }

  function bukaEditExpired(item: Karyawan) {
    setExpiredDiedit(item);
    setTanggalExpiredEdit(nilaiInputTanggal(item.tanggalMcuExpired));
  }

  async function simpanExpired() {
    if (!expiredDiedit || !tanggalExpiredEdit) {
      setGalat('Pilih tanggal Expired Permit terlebih dahulu');
      return;
    }

    setProses(true);
    setGalat(null);
    setSukses(null);
    try {
      await mcuApi.ubah(`/karyawan/${expiredDiedit.id}/expired-permit`, {
        tanggalMcuExpired: tanggalExpiredEdit,
      });
      setSukses(`Expired Permit ${expiredDiedit.nama} berhasil diperbarui`);
      setExpiredDiedit(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  function bukaTambah() {
    setFormTambah({
      ...formTambahKosong,
      departemenId: departemen[0] ? String(departemen[0].id) : '',
    });
    setGalat(null);
    setTambahTerbuka(true);
  }

  /**
   * Tambah karyawan baru langsung dari modul MCU — memanggil endpoint yang
   * sama persis dengan card Database Karyawan (satu tabel, satu sumber
   * data), supaya tidak perlu bolak-balik modul cuma untuk daftarkan
   * karyawan baru yang mau dijadwalkan MCU-nya.
   */
  async function simpanTambah() {
    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim('/karyawan', {
        nik: formTambah.nik.trim(),
        nama: formTambah.nama.trim(),
        gender: formTambah.gender || undefined,
        departemenId: Number(formTambah.departemenId),
        jabatan: formTambah.jabatan.trim() || undefined,
        email: formTambah.email.trim() || undefined,
        noTelepon: formTambah.noTelepon.trim() || undefined,
      });

      setSukses('Karyawan baru berhasil ditambahkan');
      setTambahTerbuka(false);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function importExcel(file: File) {
    if (!confirm('Impor format lengkap menambahkan/memperbarui master karyawan. Jika hanya berisi NRP, NAMA, dan EXPIRED PERMIT, impor hanya memperbarui tanggal expired untuk NRP yang sudah ada; NRP yang tidak ditemukan akan dilewati dan baris lain tetap diproses. Tanggal expired kosong tidak menghapus data lama. Lanjutkan?')) return;
    setProses(true);
    setGalat(null);
    setSukses(null);
    try {
      const hasil = await karyawanApi.importExcel(file);
      setSukses(hasil.mode === 'EXPIRED_PERMIT_ONLY'
        ? `Impor Expired Permit selesai: ${hasil.expiredUpdated ?? 0} tanggal diperbarui, ${hasil.unchanged} tidak berubah${hasil.notFound ? `, ${hasil.notFound} NRP tidak ditemukan dan dilewati` : ''}${hasil.skipped ? `, ${hasil.skipped} baris NRP duplikat dilewati` : ''}.`
        : `Impor selesai: ${hasil.inserted} karyawan baru, ${hasil.updated} data diperbarui, ${hasil.expiredUpdated ?? 0} tanggal expired MCU diperbarui, ${hasil.unchanged} tidak berubah${hasil.notFound ? `, ${hasil.notFound} NRP tidak ditemukan dan dilewati` : ''}${hasil.skipped ? `, ${hasil.skipped} baris NRP duplikat dilewati` : ''}.`);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function simpan() {
    if (!karyawanDiedit) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.ubah(`/karyawan/${karyawanDiedit.id}`, {
        tanggalMcuTerakhir: form.tanggalMcuTerakhir || undefined,
        tanggalMcuExpired: form.tanggalMcuExpired || undefined,
        statusKerja: form.statusKerja,
        statusKesehatanDirumahkan:
          form.statusKerja === 'DIRUMAHKAN' && form.statusKesehatanDirumahkan
            ? form.statusKesehatanDirumahkan
            : undefined,
      });

      setSukses('Data MCU karyawan berhasil diperbarui');
      setKaryawanDiedit(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function hapus(item: Karyawan) {
    if (
      !confirm(
        `Hapus "${item.nama}" dari daftar karyawan aktif? Akunnya akan dinonaktifkan, tetapi riwayat MCU tetap disimpan.`,
      )
    ) {
      return;
    }

    setProses(true);
    setGalat(null);
    setSukses(null);

    try {
      await mcuApi.hapus(`/karyawan/${item.id}`);
      setSukses(`Karyawan "${item.nama}" dihapus dari daftar aktif. Riwayat MCU tetap tersimpan.`);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function kirimReminder() {
    setProses(true);
    setGalat(null);

    try {
      const hasil = await mcuApi.kirim<{ dikirim: number; karyawan: number }>(
        '/karyawan/kirim-reminder',
      );

      setSukses(
        `Reminder H-3 bulan terkirim untuk ${hasil.karyawan} karyawan ` +
          `(${hasil.dikirim} notifikasi ke Admin Dept & HC).`,
      );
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
        <strong>Data Karyawan &amp; Masa MCU</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <Users size={26} />
          </span>

          <div>
            <h1>Data Karyawan &amp; Masa MCU</h1>
            <p>
              Karyawan diambil dari card{' '}
              <Link href="/hc/karyawan" style={{ color: 'inherit', fontWeight: 800 }}>
                Database Karyawan
              </Link>{' '}
              (nama &amp; NIK). Tanggal expired otomatis 1 tahun dari MCU
              terakhir dan sisa harinya dihitung otomatis setiap hari sejak
              karyawan terdaftar. Pengingat WA dikirim saat memasuki periode
              pengingat tanpa membatasi kapan jadwal dapat dibuat.
            </p>
          </div>
        </div>

        <div className={styles.headActions}>
          {bolehKelola ? (
            <>
              <input
                ref={fileImportRef}
                type="file"
                accept=".xlsx,.xls"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void importExcel(file);
                  event.currentTarget.value = '';
                }}
              />
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => fileImportRef.current?.click()}
                disabled={proses}
              >
                <FileUp size={15} />
                Import Manpower Excel
              </button>
            </>
          ) : null}

          <Link
            href="/hc/mcu"
            className={`${styles.tombol} ${styles.tombolNetral}`}
          >
            <ArrowLeft size={15} />
            Kembali
          </Link>

          {!adminDeptTerbatas ? (
            <Link
              href="/hc/karyawan"
              className={`${styles.tombol} ${styles.tombolNetral}`}
            >
              <Database size={15} />
              Buka Database Karyawan
            </Link>
          ) : null}

          {bolehKelola ? (
            <Link
              href="/hc/karyawan/daftar"
              className={styles.tombol}
            >
              <Plus size={15} />
              Tambah di Database Karyawan
            </Link>
          ) : null}

          {bolehKelola ? (
            <button
              type="button"
              className={`${styles.tombol} ${styles.tombolLembut}`}
              onClick={kirimReminder}
              disabled={proses || jumlahJatuhTempo === 0}
            >
              <BellRing size={15} />
              Kirim Reminder ({jumlahJatuhTempo})
            </button>
          ) : null}
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      {karyawan.length === 0 && !memuat ? (
        <Pesan jenis="info">
          Belum ada karyawan terdaftar. Tambahkan data karyawan terlebih
          dahulu di card Database Karyawan sebelum mengatur data MCU-nya.
        </Pesan>
      ) : null}

      <Panel
        judul="Daftar Karyawan"
        keterangan={`${tampil.length} karyawan ditampilkan, ${jumlahJatuhTempo} sudah jatuh tempo MCU.`}
      >
        <div className={styles.filterBar}>
          <input
            className={styles.input}
            style={{ maxWidth: 240 }}
            placeholder="Cari nama atau NIK..."
            value={cari}
            onChange={(event) => setCari(event.target.value)}
          />

          {!adminDeptTerbatas ? (
            <select
              className={styles.select}
              style={{ maxWidth: 200 }}
              value={filterDept}
              onChange={(event) => setFilterDept(event.target.value)}
            >
              <option value="">Semua Departemen</option>
              {departemen.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.namaDepartemen}
                </option>
              ))}
            </select>
          ) : null}

          <select
            className={styles.select}
            style={{ maxWidth: 170 }}
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            <option value="">Aktif &amp; Dirumahkan</option>
            <option value="AKTIF">Aktif</option>
            <option value="DIRUMAHKAN">Dirumahkan</option>
            <option value="RESIGN">Resign</option>
          </select>

          <button
            type="button"
            className={`${styles.tombol} ${
              hanyaJatuhTempo ? '' : styles.tombolNetral
            }`}
            onClick={() => setHanyaJatuhTempo((nilai) => !nilai)}
          >
            <BellRing size={14} />
            Hanya Jatuh Tempo
          </button>
        </div>

        {memuat ? (
          <Memuat />
        ) : tampil.length === 0 ? (
          <Kosong
            judul="Belum ada data karyawan"
            keterangan="Tambahkan karyawan di card Database Karyawan untuk mulai menjalankan siklus MCU periodik."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Departemen</th>
                  <th>MCU Terakhir</th>
                  <th>Expired</th>
                  <th>Jadwal Reminder</th>
                  <th>Status Kerja</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {tampil.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className={styles.tableNama}>
                        <strong>{item.nama}</strong>
                        <span>
                          {item.nik}
                          {item.jabatan ? ` - ${item.jabatan}` : ''}
                        </span>
                      </div>
                    </td>

                    <td>{item.departemen.namaDepartemen}</td>
                    <td>{formatTanggal(item.tanggalMcuTerakhir)}</td>

                    <td>
                      {formatTanggal(item.tanggalMcuExpired)}
                      {item.sisaHariExpired !== null ? (
                        <div style={{ marginTop: 4, fontSize: 11, color: '#4a5768' }}>
                          {item.sisaHariExpired >= 0
                            ? `${item.sisaHariExpired} hari lagi`
                            : `Lewat ${Math.abs(item.sisaHariExpired)} hari`}
                        </div>
                      ) : null}
                      {item.mcuKedaluwarsa ? (
                        <div style={{ marginTop: 4 }}>
                          <BadgeStatus nilai="DIBATALKAN" teks="Kedaluwarsa" />
                        </div>
                      ) : null}
                    </td>

                    <td>
                      {formatTanggal(item.tanggalMcuBerikutnya)}
                      {item.sudahJatuhTempo ? (
                        <div style={{ marginTop: 4 }}>
                          <BadgeStatus
                            nilai="MENUNGGU"
                            teks="Perlu dijadwalkan"
                          />
                        </div>
                      ) : null}
                    </td>

                    <td>
                      <BadgeStatus nilai={item.statusKerja} />
                      {item.statusKesehatanDirumahkan ? (
                        <div style={{ marginTop: 4 }}>
                          <BadgeStatus
                            nilai={item.statusKesehatanDirumahkan}
                          />
                        </div>
                      ) : null}
                    </td>

                    <td>
                      <div className={styles.rowAksi}>
                        <Link
                          href={`/hc/mcu/history?karyawanId=${item.id}`}
                          className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                        >
                          History
                        </Link>

                        {bolehUbahExpired ? (
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolLembut} ${styles.tombolKecil}`}
                            onClick={() => bolehKelola ? bukaEdit(item) : bukaEditExpired(item)}
                          >
                            <Pencil size={12} />
                            {bolehKelola ? 'Data MCU' : 'Expired Permit'}
                          </button>
                        ) : null}

                        {bolehKelola ? (
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon} ${styles.tombolIkonBahaya}`}
                            onClick={() => void hapus(item)}
                            disabled={proses}
                              aria-label="Hapus"
                              title="Hapus"
                            >
                            <Trash2 size={14} />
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

      {karyawanDiedit ? (
        <Dialog
          judul={`Data MCU - ${karyawanDiedit.nama}`}
          keterangan="Identitas karyawan dikelola di card Database Karyawan. Tanggal expired otomatis terisi 1 tahun dari MCU terakhir (bisa diubah manual), dan sisa hari selalu dihitung otomatis sejak data didaftarkan."
          onTutup={() => setKaryawanDiedit(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setKaryawanDiedit(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={simpan}
                disabled={proses}
              >
                {proses ? 'Menyimpan...' : 'Simpan'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Tanggal MCU Terakhir">
              <input
                className={styles.input}
                type="date"
                value={form.tanggalMcuTerakhir}
                onChange={(event) => {
                  const nilai = event.target.value;
                  setForm((current) => ({
                    ...current,
                    tanggalMcuTerakhir: nilai,
                    tanggalMcuExpired: nilai
                      ? tambahSatuTahun(nilai)
                      : current.tanggalMcuExpired,
                  }));
                }}
              />
            </Field>

            <Field label="Tanggal MCU Expired (otomatis +1 tahun, bisa diubah)">
              <input
                className={styles.input}
                type="date"
                value={form.tanggalMcuExpired}
                onChange={(event) =>
                  setForm({ ...form, tanggalMcuExpired: event.target.value })
                }
              />
            </Field>

            <Field label="Status Kerja">
              <select
                className={styles.select}
                value={form.statusKerja}
                onChange={(event) =>
                  setForm({
                    ...form,
                    statusKerja: event.target
                      .value as FormMcuKaryawan['statusKerja'],
                  })
                }
              >
                <option value="AKTIF">Aktif</option>
                <option value="DIRUMAHKAN">Dirumahkan</option>
                <option value="RESIGN">Resign</option>
              </select>
            </Field>

            {form.statusKerja === 'DIRUMAHKAN' ? (
              <Field label="Status Kesehatan (dirumahkan)">
                <select
                  className={styles.select}
                  value={form.statusKesehatanDirumahkan}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      statusKesehatanDirumahkan: event.target.value,
                    })
                  }
                >
                  <option value="">Pilih status</option>
                  <option value="SAKIT">
                    {labelStatus('SAKIT')} (belum FIT tahap 1)
                  </option>
                  <option value="FIT_SAKIT">
                    {labelStatus('FIT_SAKIT')} (lanjut MCU lengkap)
                  </option>
                </select>
              </Field>
            ) : null}
          </div>
        </Dialog>
      ) : null}

      {expiredDiedit ? (
        <Dialog
          judul={`Ubah Expired Permit - ${expiredDiedit.nama}`}
          keterangan="Tanggal ini berasal dari kolom Expired Mine Permit saat impor. Tanggal reminder MCU H-3 bulan akan dihitung ulang otomatis."
          onTutup={() => setExpiredDiedit(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setExpiredDiedit(null)}
                disabled={proses}
              >
                Batal
              </button>
              <button
                type="button"
                className={styles.tombol}
                onClick={() => void simpanExpired()}
                disabled={proses || !tanggalExpiredEdit}
              >
                {proses ? 'Menyimpan...' : 'Simpan Tanggal'}
              </button>
            </>
          }
        >
          <Field label="Tanggal Expired Permit">
            <input
              className={styles.input}
              type="date"
              value={tanggalExpiredEdit}
              onChange={(event) => setTanggalExpiredEdit(event.target.value)}
            />
          </Field>
        </Dialog>
      ) : null}

      {tambahTerbuka ? (
        <Dialog
          judul="Tambah Karyawan"
          keterangan="Identitas & kontak dasar karyawan - sama persis dengan card Database Karyawan (satu tabel, satu sumber data), jadi begitu tersimpan langsung muncul juga di sana."
          onTutup={() => setTambahTerbuka(false)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setTambahTerbuka(false)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={simpanTambah}
                disabled={
                  proses ||
                  !formTambah.nik.trim() ||
                  !formTambah.nama.trim() ||
                  !formTambah.departemenId
                }
              >
                {proses ? 'Menyimpan...' : 'Simpan'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="NIK">
              <input
                className={styles.input}
                value={formTambah.nik}
                onChange={(event) =>
                  setFormTambah({ ...formTambah, nik: event.target.value })
                }
              />
            </Field>

            <Field label="Nama Lengkap">
              <input
                className={styles.input}
                value={formTambah.nama}
                onChange={(event) =>
                  setFormTambah({ ...formTambah, nama: event.target.value })
                }
              />
            </Field>

            <Field label="Gender (otomatis sapaan Bapak/Ibu di notifikasi WA)">
              <select
                className={styles.select}
                value={formTambah.gender}
                onChange={(event) =>
                  setFormTambah({
                    ...formTambah,
                    gender: event.target.value as FormTambahKaryawan['gender'],
                  })
                }
              >
                <option value="">Belum diisi</option>
                <option value="LAKI_LAKI">Laki-laki</option>
                <option value="PEREMPUAN">Perempuan</option>
              </select>
            </Field>

            <Field label="Departemen">
              <select
                className={styles.select}
                value={formTambah.departemenId}
                onChange={(event) =>
                  setFormTambah({
                    ...formTambah,
                    departemenId: event.target.value,
                  })
                }
              >
                <option value="">Pilih departemen</option>
                {departemen.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.namaDepartemen}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Jabatan">
              <input
                className={styles.input}
                value={formTambah.jabatan}
                onChange={(event) =>
                  setFormTambah({ ...formTambah, jabatan: event.target.value })
                }
              />
            </Field>

            <Field label="No. Telepon">
              <input
                className={styles.input}
                placeholder="08xxxxxxxxxx"
                value={formTambah.noTelepon}
                onChange={(event) =>
                  setFormTambah({
                    ...formTambah,
                    noTelepon: event.target.value,
                  })
                }
              />
            </Field>

            <Field label="Email">
              <input
                className={styles.input}
                type="email"
                value={formTambah.email}
                onChange={(event) =>
                  setFormTambah({ ...formTambah, email: event.target.value })
                }
              />
            </Field>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
