'use client';

// ==================================================
// FILE: frontend/src/app/hc/karyawan/daftar/page.tsx
// FUNGSI: Daftar & pengelolaan (tambah/edit/cek WA) data Karyawan -
// terpisah dari dashboard/page.tsx (yang hanya statistik + grafik).
// ==================================================

import {
  AlertCircle,
  CheckCircle2,
  Database,
  Inbox,
  Info,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  karyawanApi,
  type Departemen,
  type GenderKaryawan,
  type HasilHalaman,
  type Karyawan,
  type StatusKerja,
} from '@/lib/karyawan-api';
import { PaginationBar, hitungTotalHalaman } from '@/components/pagination/pagination-bar';
import { useKaryawan } from '../layout';
import styles from '../karyawan.module.css';

const UKURAN_HALAMAN = 20;

type FormKaryawan = {
  nik: string;
  nama: string;
  gender: GenderKaryawan | '';
  departemenId: string;
  jabatan: string;
  email: string;
  noTelepon: string;
  statusKerja: StatusKerja;
};

const formKosong: FormKaryawan = {
  nik: '',
  nama: '',
  gender: '',
  departemenId: '',
  jabatan: '',
  email: '',
  noTelepon: '',
  statusKerja: 'AKTIF',
};

const LABEL_GENDER: Record<GenderKaryawan, string> = {
  LAKI_LAKI: 'Laki-laki',
  PEREMPUAN: 'Perempuan',
};

function Pesan({
  jenis,
  children,
}: {
  jenis: 'error' | 'sukses' | 'info';
  children: ReactNode;
}) {
  const kelas =
    jenis === 'error'
      ? styles.noticeError
      : jenis === 'sukses'
        ? styles.noticeSukses
        : styles.noticeInfo;

  const Ikon =
    jenis === 'error' ? AlertCircle : jenis === 'sukses' ? CheckCircle2 : Info;

  return (
    <div className={`${styles.notice} ${kelas}`}>
      <Ikon size={16} style={{ flexShrink: 0, marginTop: 1 }} />
      <span>{children}</span>
    </div>
  );
}

function Field({
  label,
  lebar,
  children,
}: {
  label: string;
  lebar?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.field} ${lebar ? styles.lebar : ''}`}>
      <label>{label}</label>
      {children}
    </div>
  );
}

export default function DaftarKaryawanPage() {
  const { user } = useKaryawan();

  const [karyawan, setKaryawan] = useState<Karyawan[]>([]);
  const [departemen, setDepartemen] = useState<Departemen[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [proses, setProses] = useState(false);
  const [idCekWa, setIdCekWa] = useState<number | null>(null);
  const [errorCekWa, setErrorCekWa] = useState<Record<number, string>>({});
  const [fileImport, setFileImport] = useState<HTMLInputElement | null>(null);

  const [cari, setCari] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [halaman, setHalaman] = useState(1);
  const [totalKaryawan, setTotalKaryawan] = useState(0);

  const [dialogTerbuka, setDialogTerbuka] = useState(false);
  const [idDiedit, setIdDiedit] = useState<number | null>(null);
  const [form, setForm] = useState<FormKaryawan>(formKosong);

  const bolehKelola =
    user.role === 'HC' ||
    user.role === 'ADMIN' ||
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SECTION_HEAD';

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);

    try {
      const parameter = new URLSearchParams();

      if (filterDept) {
        parameter.set('departemenId', filterDept);
      }

      if (cari.trim()) {
        parameter.set('cari', cari.trim());
      }

      parameter.set('halaman', String(halaman));
      parameter.set('ukuranHalaman', String(UKURAN_HALAMAN));

      const [hasil, daftarDept] = await Promise.all([
        karyawanApi.ambil<HasilHalaman<Karyawan>>(`?${parameter.toString()}`),
        karyawanApi.ambil<Departemen[]>('/departemen'),
      ]);

      setKaryawan(hasil.data);
      setTotalKaryawan(hasil.total);
      setDepartemen(daftarDept);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [cari, filterDept, halaman]);

  useEffect(() => {
    void muat();
  }, [muat]);

  // Balik ke halaman 1 tiap kali pencarian/filter berubah, supaya tidak
  // "nyangkut" di halaman yang mungkin sudah tidak ada untuk hasil barunya.
  useEffect(() => {
    setHalaman(1);
  }, [cari, filterDept]);

  async function cekWa(id: number) {
    setIdCekWa(id);
    setErrorCekWa((cur) => {
      const next = { ...cur };
      delete next[id];
      return next;
    });

    try {
      const hasil = await karyawanApi.kirim<Pick<Karyawan, 'id' | 'waTerdaftar' | 'waDicekPada'>>(
        `/${id}/cek-wa`,
      );

      setKaryawan((cur) =>
        cur.map((item) =>
          item.id === id
            ? { ...item, waTerdaftar: hasil.waTerdaftar, waDicekPada: hasil.waDicekPada }
            : item,
        ),
      );
    } catch (error) {
      setErrorCekWa((cur) => ({ ...cur, [id]: (error as Error).message }));
    } finally {
      setIdCekWa(null);
    }
  }

  function bukaTambah() {
    setIdDiedit(null);
    setForm({
      ...formKosong,
      departemenId: departemen[0] ? String(departemen[0].id) : '',
    });
    setDialogTerbuka(true);
  }

  async function importExcel(file: File) {
    if (!confirm('Impor format lengkap akan menambahkan atau memperbarui master karyawan. Jika file hanya berisi NRP, NAMA, dan EXPIRED PERMIT, impor hanya memperbarui tanggal expired untuk NRP yang sudah ada; NRP yang tidak ditemukan dilewati dan baris lain tetap diproses. Tanggal expired kosong tidak menghapus data lama. Lanjutkan?')) return;
    setProses(true); setGalat(null); setSukses(null);
    try { const hasil = await karyawanApi.importExcel(file); setSukses(hasil.mode === 'EXPIRED_PERMIT_ONLY' ? `Impor Expired Permit selesai: ${hasil.expiredUpdated ?? 0} tanggal diperbarui, ${hasil.unchanged} tidak berubah${hasil.notFound ? `, ${hasil.notFound} NRP tidak ditemukan dan dilewati` : ''}${hasil.skipped ? `, ${hasil.skipped} NRP dobel di file dilewati` : ''}.` : `${hasil.inserted} karyawan baru ditambahkan, ${hasil.updated} data diperbarui, ${hasil.expiredUpdated ?? 0} tanggal expired MCU diperbarui, ${hasil.unchanged} tidak berubah${hasil.notFound ? `, ${hasil.notFound} NRP tidak ditemukan dan dilewati` : ''}${hasil.skipped ? `, ${hasil.skipped} NRP dobel di file dilewati` : ''}. Riwayat MCU tetap tersimpan.`); await muat(); }
    catch (error) { setGalat((error as Error).message); }
    finally { setProses(false); }
  }

  function bukaEdit(item: Karyawan) {
    setIdDiedit(item.id);
    setForm({
      nik: item.nik,
      nama: item.nama,
      gender: item.gender ?? '',
      departemenId: String(item.departemenId),
      jabatan: item.jabatan ?? '',
      email: item.email ?? '',
      noTelepon: item.noTelepon ?? '',
      statusKerja: item.statusKerja,
    });
    setDialogTerbuka(true);
  }

  async function simpan() {
    setProses(true);
    setGalat(null);

    const muatan = {
      nik: form.nik.trim(),
      nama: form.nama.trim(),
      gender: form.gender || undefined,
      departemenId: Number(form.departemenId),
      jabatan: form.jabatan.trim() || undefined,
      email: form.email.trim() || undefined,
      noTelepon: form.noTelepon.trim() || undefined,
      statusKerja: form.statusKerja,
    };

    try {
      if (idDiedit) {
        await karyawanApi.ubah(`/${idDiedit}`, muatan);
        setSukses('Data karyawan berhasil diperbarui');
      } else {
        await karyawanApi.kirim('', muatan);
        setSukses('Karyawan baru berhasil ditambahkan');
      }

      setDialogTerbuka(false);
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
        `Yakin ingin menghapus karyawan "${item.nama}"? Data yang dihapus tidak bisa dikembalikan.`,
      )
    ) {
      return;
    }

    setProses(true);
    setGalat(null);
    setSukses(null);

    try {
      await karyawanApi.hapus(`/${item.id}`);
      setSukses(`Karyawan "${item.nama}" berhasil dihapus`);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  return (
    <>
      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <Database size={26} />
          </span>

          <div>
            <h1>Database Karyawan</h1>
            <p>
              Master identitas &amp; kontak seluruh karyawan - NIK, no.
              telepon, email, departemen, dan jabatan. Dipakai bersama saat
              membuatkan akun di Manajemen Akun, dan oleh card HC lain yang
              butuh data karyawan (mis. MCU Periodik).
            </p>
          </div>
        </div>

        <div className={styles.headActions}>
          {bolehKelola ? <>
            <input ref={setFileImport} type="file" accept=".xlsx,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importExcel(f); e.currentTarget.value = ''; }} />
            <button type="button" className={`${styles.tombol} ${styles.tombolLembut}`} onClick={() => fileImport?.click()} disabled={proses}>
              <Upload size={15} /> Import Excel
            </button>
          </> : null}
          {bolehKelola ? (
            <button
              type="button"
              className={styles.tombol}
              onClick={bukaTambah}
              disabled={departemen.length === 0}
            >
              <Plus size={15} />
              Tambah Karyawan
            </button>
          ) : null}
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <div>
            <h2>Daftar Karyawan</h2>
            <p>{totalKaryawan} karyawan, ditampilkan {karyawan.length} per halaman.</p>
          </div>
        </div>

        <div className={styles.filterBar}>
          <input
            className={styles.input}
            style={{ maxWidth: 240 }}
            placeholder="Cari nama atau NIK..."
            value={cari}
            onChange={(event) => setCari(event.target.value)}
          />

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
        </div>

        {memuat ? (
          <div className={styles.memuat}>Memuat data...</div>
        ) : karyawan.length === 0 ? (
          <div className={styles.kosong}>
            <Inbox size={30} />
            <strong>Belum ada data karyawan</strong>
            <p>Tambahkan data karyawan untuk mulai mengelola master data HC.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Gender</th>
                  <th>Departemen</th>
                  <th>Jabatan</th>
                  <th>No. Telepon</th>
                  <th>Status Karyawan</th>
                  <th>Status WA</th>
                  <th>Email</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {karyawan.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className={styles.tableNama}>
                        <strong>{item.nama}</strong>
                        <span>{item.nik}</span>
                      </div>
                    </td>

                    <td>{item.gender ? LABEL_GENDER[item.gender] : '-'}</td>
                    <td>{item.departemen.namaDepartemen}</td>
                    <td>{item.jabatan ?? '-'}</td>
                    <td>{item.noTelepon ?? '-'}</td>

                    <td>{item.statusKerja === 'AKTIF' ? 'Aktif' : item.statusKerja === 'DIRUMAHKAN' ? 'Dirumahkan' : 'Resign'}</td>

                    <td>
                      <div className={styles.statusWa}>
                        {idCekWa === item.id ? (
                          <Loader2 size={14} className={styles.ikonMuat} />
                        ) : errorCekWa[item.id] ? (
                          <span className={styles.statusWaError} title={errorCekWa[item.id]}>
                            <X size={14} className={styles.ikonGagal} aria-label="Gagal dicek" />
                            Gagal dicek
                          </span>
                        ) : item.waTerdaftar === true ? (
                          <span className={styles.statusWaSukses}>
                            <CheckCircle2 size={14} />
                            Terdaftar WA
                          </span>
                        ) : item.waTerdaftar === false ? (
                          <span className={styles.statusWaGagal}>
                            <X size={14} />
                            Tidak terdaftar WA
                          </span>
                        ) : (
                          <span className={styles.statusWaKosong}>Belum dicek</span>
                        )}

                        {bolehKelola ? (
                          <button
                            type="button"
                            className={styles.tombolCekWa}
                            onClick={() => cekWa(item.id)}
                            disabled={idCekWa === item.id || !item.noTelepon}
                            title={!item.noTelepon ? 'Karyawan belum punya nomor telepon' : 'Cek status WhatsApp'}
                          >
                            Cek
                          </button>
                        ) : null}
                      </div>
                    </td>

                    <td>{item.email ?? '-'}</td>

                    <td>
                      <div className={styles.rowAksi}>
                        {bolehKelola ? (
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolLembut} ${styles.tombolKecil}`}
                            onClick={() => bukaEdit(item)}
                          >
                            <Pencil size={12} />
                            Edit
                          </button>
                        ) : null}

                        {bolehKelola ? (
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolBahaya} ${styles.tombolKecil}`}
                            onClick={() => void hapus(item)}
                            disabled={proses}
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

        <PaginationBar
          halaman={halaman}
          totalHalaman={hitungTotalHalaman(totalKaryawan, UKURAN_HALAMAN)}
          onGanti={setHalaman}
        />
      </section>

      {dialogTerbuka ? (
        <div
          className={styles.overlay}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDialogTerbuka(false);
            }
          }}
        >
          <div className={styles.dialog}>
            <div className={styles.dialogHead}>
              <div>
                <h3>{idDiedit ? 'Edit Data Karyawan' : 'Tambah Karyawan'}</h3>
                <p>Identitas &amp; kontak dasar karyawan.</p>
              </div>

              <button
                type="button"
                className={styles.dialogTutup}
                onClick={() => setDialogTerbuka(false)}
                aria-label="Tutup"
              >
                <X size={16} />
              </button>
            </div>

            <div className={styles.formGrid}>
              <Field label="NIK">
                <input
                  className={styles.input}
                  value={form.nik}
                  onChange={(event) =>
                    setForm({ ...form, nik: event.target.value })
                  }
                />
              </Field>

              <Field label="Nama Lengkap">
                <input
                  className={styles.input}
                  value={form.nama}
                  onChange={(event) =>
                    setForm({ ...form, nama: event.target.value })
                  }
                />
              </Field>

              <Field label="Gender (otomatis sapaan Bapak/Ibu di notifikasi WA)">
                <select
                  className={styles.select}
                  value={form.gender}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      gender: event.target.value as FormKaryawan['gender'],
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
                  value={form.departemenId}
                  onChange={(event) =>
                    setForm({ ...form, departemenId: event.target.value })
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
                  value={form.jabatan}
                  onChange={(event) =>
                    setForm({ ...form, jabatan: event.target.value })
                  }
                />
              </Field>

              <Field label="No. Telepon">
                <input
                  className={styles.input}
                  type="tel"
                  value={form.noTelepon}
                  onChange={(event) =>
                    setForm({ ...form, noTelepon: event.target.value })
                  }
                  placeholder="08xxxxxxxxxx"
                />
              </Field>

              <Field label="Status Karyawan">
                <select
                  className={styles.select}
                  value={form.statusKerja}
                  onChange={(event) =>
                    setForm({ ...form, statusKerja: event.target.value as StatusKerja })
                  }
                >
                  <option value="AKTIF">Aktif</option>
                  <option value="DIRUMAHKAN">Dirumahkan</option>
                  <option value="RESIGN">Resign</option>
                </select>
              </Field>

              <Field label="Email">
                <input
                  className={styles.input}
                  type="email"
                  value={form.email}
                  onChange={(event) =>
                    setForm({ ...form, email: event.target.value })
                  }
                />
              </Field>
            </div>

            <div className={styles.dialogAksi}>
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
                onClick={() => void simpan()}
                disabled={
                  proses ||
                  !form.nik.trim() ||
                  !form.nama.trim() ||
                  !form.departemenId
                }
              >
                {proses ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
