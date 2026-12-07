'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/klinik/page.tsx
// FUNGSI: Master klinik provider MCU (terkoneksi & non-terkoneksi)
// Referensi: Bagian 4.8 alur-workflow-mcu-periodik-v3.md
// ==================================================

import Link from 'next/link';
import { ArrowLeft, Building2, CalendarDays, Link2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeStatus,
  Dialog,
  Field,
  Kosong,
  Memuat,
  Panel,
  Pesan,
} from '@/components/mcu/mcu-ui';
import { mcuApi, type AkunKlinik, type Klinik } from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

type FormKlinik = {
  namaKlinik: string;
  alamat: string;
  picKlinik: string;
  terkoneksi: boolean;
  akunId: string;
  statusAktif: boolean;
};

const formKosong: FormKlinik = {
  namaKlinik: '',
  alamat: '',
  picKlinik: '',
  terkoneksi: false,
  akunId: '',
  statusAktif: true,
};

export default function KlinikMcuPage() {
  const { punyaPeran } = useMcu();
  const adalahHc = punyaPeran('HC');

  const [klinik, setKlinik] = useState<Klinik[]>([]);
  const [akunKlinik, setAkunKlinik] = useState<AkunKlinik[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const [dialogTerbuka, setDialogTerbuka] = useState(false);
  const [idDiedit, setIdDiedit] = useState<number | null>(null);
  const [form, setForm] = useState<FormKlinik>(formKosong);

  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterTipe, setFilterTipe] = useState('');

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);

    try {
      const [daftarKlinik, daftarAkun] = await Promise.all([
        mcuApi.ambil<Klinik[]>('/klinik'),
        mcuApi.ambil<AkunKlinik[]>('/klinik/akun-tersedia').catch(() => []),
      ]);
      setKlinik(daftarKlinik);
      setAkunKlinik(daftarAkun);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const klinikTampil = useMemo(() => {
    const kataKunci = cari.trim().toLowerCase();

    return klinik.filter((item) => {
      if (filterStatus === 'AKTIF' && !item.statusAktif) {
        return false;
      }

      if (filterStatus === 'NONAKTIF' && item.statusAktif) {
        return false;
      }

      if (filterTipe === 'TERKONEKSI' && !item.terkoneksi) {
        return false;
      }

      if (filterTipe === 'NON_TERKONEKSI' && item.terkoneksi) {
        return false;
      }

      if (
        kataKunci &&
        !item.namaKlinik.toLowerCase().includes(kataKunci) &&
        !(item.picKlinik ?? '').toLowerCase().includes(kataKunci)
      ) {
        return false;
      }

      return true;
    });
  }, [klinik, filterStatus, filterTipe, cari]);

  const jumlahTerkoneksi = klinik.filter((item) => item.terkoneksi).length;
  const totalJadwal = klinik.reduce((total, item) => total + (item._count?.jadwalMcu ?? 0), 0);

  function bukaTambah() {
    setIdDiedit(null);
    setForm(formKosong);
    setDialogTerbuka(true);
  }

  function bukaEdit(item: Klinik) {
    setIdDiedit(item.id);
    setForm({
      namaKlinik: item.namaKlinik,
      alamat: item.alamat ?? '',
      picKlinik: item.picKlinik ?? '',
      terkoneksi: item.terkoneksi,
      akunId: item.akunId ? String(item.akunId) : '',
      statusAktif: item.statusAktif,
    });
    setDialogTerbuka(true);
  }

  async function simpan() {
    setProses(true);
    setGalat(null);

    const muatan = {
      namaKlinik: form.namaKlinik.trim(),
      alamat: form.alamat.trim() || undefined,
      picKlinik: form.picKlinik.trim() || undefined,
      terkoneksi: form.terkoneksi,
      akunId: form.akunId ? Number(form.akunId) : undefined,
      statusAktif: form.statusAktif,
    };

    try {
      type HasilSimpan = { akunBaru: { username: string; passwordAwal: string } | null };
      const hasil = idDiedit
        ? await mcuApi.ubah<HasilSimpan>(`/klinik/${idDiedit}`, muatan)
        : await mcuApi.kirim<HasilSimpan>('/klinik', muatan);
      const teksAkun = hasil?.akunBaru
        ? ` Akun login klinik dibuat otomatis: username "${hasil.akunBaru.username}", password "${hasil.akunBaru.passwordAwal}". Kirimkan ke PIC klinik.`
        : '';
      setSukses(
        `${idDiedit ? 'Data klinik berhasil diperbarui.' : 'Klinik baru berhasil ditambahkan.'}${teksAkun}`,
      );

      setDialogTerbuka(false);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function hapus(item: Klinik) {
    if (
      !confirm(
        `Yakin ingin menghapus klinik "${item.namaKlinik}"? Data yang dihapus tidak bisa dikembalikan.`,
      )
    ) {
      return;
    }

    setProses(true);
    setGalat(null);
    setSukses(null);

    try {
      await mcuApi.hapus(`/klinik/${item.id}`);
      setSukses(`Klinik "${item.namaKlinik}" berhasil dihapus`);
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
        <strong>Master Klinik Provider</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <Building2 size={26} />
          </span>

          <div>
            <h1>Master Klinik Provider</h1>
            <p>
              Klinik terkoneksi memiliki akun dan dapat submit hasil MCU/FU
              sendiri. Klinik non-terkoneksi hasilnya diupload HC atau Admin
              Dept.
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
              className={styles.tombol}
              onClick={bukaTambah}
            >
              <Plus size={15} />
              Tambah Klinik
            </button>
          ) : null}
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      <div className={styles.statGrid}>
        <div className={styles.statCard}>
          <span className={styles.statIcon}><Building2 size={18} /></span>
          <div><strong>{klinik.length}</strong><p>Total klinik</p></div>
        </div>
        <div className={`${styles.statCard} ${styles.statHijau}`}>
          <span className={styles.statIcon}><Link2 size={18} /></span>
          <div><strong>{jumlahTerkoneksi}</strong><p>Terkoneksi (punya akun)</p></div>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statIcon}><CalendarDays size={18} /></span>
          <div><strong>{totalJadwal}</strong><p>Jadwal MCU memakai klinik</p></div>
        </div>
      </div>

      <Panel
        judul="Daftar Klinik"
        keterangan={`${klinikTampil.length} dari ${klinik.length} klinik ditampilkan.`}
      >
        <div className={styles.filterBar}>
          <input
            className={styles.input}
            style={{ maxWidth: 300 }}
            placeholder="Cari nama klinik atau PIC..."
            value={cari}
            onChange={(event) => setCari(event.target.value)}
          />

          <div className={styles.segmen} role="group" aria-label="Filter tipe klinik">
            {[
              { nilai: '', label: 'Semua', jumlah: klinik.length },
              { nilai: 'TERKONEKSI', label: 'Terkoneksi', jumlah: jumlahTerkoneksi },
              { nilai: 'NON_TERKONEKSI', label: 'Non-terkoneksi', jumlah: klinik.length - jumlahTerkoneksi },
            ].map((opsi) => (
              <button
                key={opsi.nilai || 'semua'}
                type="button"
                aria-pressed={filterTipe === opsi.nilai}
                onClick={() => setFilterTipe(opsi.nilai)}
              >
                {opsi.label}
                <span>{opsi.jumlah}</span>
              </button>
            ))}
          </div>

          <select
            className={styles.select}
            style={{ maxWidth: 170 }}
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            <option value="">Semua status</option>
            <option value="AKTIF">Aktif</option>
            <option value="NONAKTIF">Nonaktif</option>
          </select>
        </div>

        {memuat ? (
          <Memuat />
        ) : klinikTampil.length === 0 ? (
          <Kosong
            judul="Belum ada klinik"
            keterangan="Tambahkan klinik agar dapat dipilih saat penjadwalan MCU."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Klinik</th>
                  <th>PIC</th>
                  <th>Akun login klinik</th>
                  <th className={styles.angka}>Jadwal terpakai</th>
                  <th>Status</th>
                  {adalahHc ? <th>Aksi</th> : null}
                </tr>
              </thead>

              <tbody>
                {klinikTampil.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className={styles.tableNama}>
                        <strong>{item.namaKlinik}</strong>
                        <span style={{ whiteSpace: 'normal', maxWidth: 280 }}>{item.alamat ?? 'Alamat belum diisi'}</span>
                      </div>
                    </td>
                    <td>{item.picKlinik ?? <span style={{ color: '#4a5768' }}>Belum diisi</span>}</td>

                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                        <BadgeStatus
                          nilai={item.terkoneksi ? 'FIT' : 'netral'}
                          teks={item.terkoneksi ? 'Terkoneksi' : 'Non-terkoneksi'}
                        />
                        <span style={{ color: '#2c3a4b' }}>
                          {item.terkoneksi
                            ? item.akun
                              ? item.akun.username
                                ? `@${item.akun.username}`
                                : item.akun.name
                              : 'Akun belum ditautkan'
                            : 'Hasil diupload HC / Admin Dept'}
                        </span>
                      </div>
                    </td>

                    <td className={styles.angka}>
                      <strong>{item._count?.jadwalMcu ?? 0}</strong>
                    </td>

                    <td>
                      <BadgeStatus
                        nilai={item.statusAktif ? 'AKTIF' : 'netral'}
                        teks={item.statusAktif ? 'Aktif' : 'Nonaktif'}
                      />
                    </td>

                    {adalahHc ? (
                      <td>
                        <div className={styles.rowAksi}>
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                            onClick={() => bukaEdit(item)}
                            aria-label={`Edit ${item.namaKlinik}`}
                            title="Edit klinik"
                          >
                            <Pencil size={15} />
                          </button>

                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon} ${styles.tombolIkonBahaya}`}
                            onClick={() => void hapus(item)}
                            disabled={proses}
                            aria-label={`Hapus ${item.namaKlinik}`}
                            title="Hapus klinik"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {dialogTerbuka ? (
        <Dialog
          judul={idDiedit ? 'Edit Klinik' : 'Tambah Klinik'}
          keterangan="Klinik terkoneksi punya akun login sendiri untuk submit hasil MCU. Bila belum ada akun, sistem membuatkannya otomatis (username dari nama klinik, password 123456)."
          onTutup={() => setDialogTerbuka(false)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogTerbuka(false)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={simpan}
                disabled={
                  proses ||
                  !form.namaKlinik.trim()
                }
              >
                {proses ? 'Menyimpan...' : 'Simpan'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Nama Klinik" lebar>
              <input
                className={styles.input}
                value={form.namaKlinik}
                onChange={(event) =>
                  setForm({ ...form, namaKlinik: event.target.value })
                }
              />
            </Field>

            <Field label="PIC Klinik">
              <input
                className={styles.input}
                value={form.picKlinik}
                onChange={(event) =>
                  setForm({ ...form, picKlinik: event.target.value })
                }
              />
            </Field>

            <Field label="Status Aktif">
              <select
                className={styles.select}
                value={form.statusAktif ? '1' : '0'}
                onChange={(event) =>
                  setForm({
                    ...form,
                    statusAktif: event.target.value === '1',
                  })
                }
              >
                <option value="1">Aktif</option>
                <option value="0">Nonaktif</option>
              </select>
            </Field>

            <Field label="Alamat" lebar>
              <textarea
                className={styles.textarea}
                value={form.alamat}
                onChange={(event) =>
                  setForm({ ...form, alamat: event.target.value })
                }
              />
            </Field>

            <Field label="Klinik Terkoneksi">
              <select
                className={styles.select}
                value={form.terkoneksi ? '1' : '0'}
                onChange={(event) =>
                  setForm({
                    ...form,
                    terkoneksi: event.target.value === '1',
                  })
                }
              >
                <option value="0">Tidak (upload manual oleh HC)</option>
                <option value="1">Ya (klinik submit sendiri)</option>
              </select>
            </Field>

            {form.terkoneksi ? (
              <Field label="Akun Login Klinik" lebar>
                <select
                  className={styles.select}
                  value={form.akunId}
                  onChange={(event) =>
                    setForm({ ...form, akunId: event.target.value })
                  }
                >
                  <option value="">Buat akun baru otomatis</option>
                  {akunKlinik.map((akun) => {
                    const dipakaiLain =
                      akun.klinikTertaut !== null &&
                      akun.klinikTertaut.id !== idDiedit;

                    return (
                      <option key={akun.id} value={akun.id} disabled={dipakaiLain}>
                        {akun.name}
                        {akun.username ? ` (@${akun.username})` : ''}
                        {dipakaiLain
                          ? ` — sudah dipakai ${akun.klinikTertaut?.namaKlinik}`
                          : ''}
                      </option>
                    );
                  })}
                </select>
                {!form.akunId ? (
                  <div className={styles.notice}>
                    <span>
                    Akun dibuat saat disimpan: username{' '}
                    <strong>
                      {form.namaKlinik.trim()
                        ? form.namaKlinik
                            .trim()
                            .toLowerCase()
                            .normalize('NFKD')
                            .replace(/[^a-z0-9]+/g, '.')
                            .replace(/^\.+|\.+$/g, '') || 'klinik'
                        : '(nama klinik)'}
                    </strong>{' '}
                    (ditambah angka bila sudah dipakai), password <strong>123456</strong>.
                    </span>
                  </div>
                ) : null}
              </Field>
            ) : null}
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
