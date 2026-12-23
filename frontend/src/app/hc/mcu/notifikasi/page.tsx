'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/notifikasi/page.tsx
// FUNGSI: Log notifikasi & master departemen
// Referensi: Bagian 2 & 4.13 alur-workflow-mcu-periodik-v3.md
// Role akun tetap diatur lewat Manajemen Akun. PIC MCU tambahan ditugaskan
// per departemen di halaman ini tanpa mengubah role global.
// ==================================================

import Link from 'next/link';
import { ArrowLeft, BellRing, Building2, Users } from 'lucide-react';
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
import {
  formatWaktu,
  labelStatus,
  mcuApi,
  type Departemen,
  type LogNotifikasi,
} from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

function kunciDepartemen(nilai: string | null | undefined): string {
  const dasar = (nilai ?? '').trim().toLocaleUpperCase('id-ID').replace(/[^A-Z0-9]+/g, '');
  const alias: Record<string, string> = {
    ENG: 'ENGINEERING', ENGINEER: 'ENGINEERING',
    PRO: 'PRODUKSI', OPD: 'PRODUKSI',
    PLT: 'PLANT', HCG: 'HCGA',
    COE: 'ICTMD', MD: 'ICTMD',
    FLO: 'SCMFAW', FAW: 'SCMFAW',
  };
  return alias[dasar] ?? dasar;
}

export default function NotifikasiMcuPage() {
  const { punyaPeran } = useMcu();
  const adalahHc = punyaPeran('HC');

  const [notifikasi, setNotifikasi] = useState<LogNotifikasi[]>([]);
  const [departemen, setDepartemen] = useState<Departemen[]>([]);
  const [kandidatPic, setKandidatPic] = useState<Array<{ id: number; name: string; nrp: string | null; departemen: string | null; jabatan: string | null; role: string }>>([]);

  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const [dialogDept, setDialogDept] = useState(false);
  const [namaDept, setNamaDept] = useState('');
  const [departemenPic, setDepartemenPic] = useState<Departemen | null>(null);
  const [akunPicDipilih, setAkunPicDipilih] = useState<number[]>([]);
  const [cariPic, setCariPic] = useState('');

  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [filterTahun, setFilterTahun] = useState('');

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);

    try {
      const [daftarNotif, daftarDept, daftarAkunPic] = await Promise.all([
        // HC melihat seluruh log; peran lain hanya notifikasi miliknya.
        mcuApi.ambil<LogNotifikasi[]>(adalahHc ? '/notifikasi' : '/notifikasi/saya'),
        mcuApi.ambil<Departemen[]>('/departemen'),
        adalahHc ? mcuApi.ambil<typeof kandidatPic>('/departemen/pic-mcu/akun') : Promise.resolve([]),
      ]);

      setNotifikasi(daftarNotif);
      setDepartemen(daftarDept);
      setKandidatPic(daftarAkunPic);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [adalahHc]);

  useEffect(() => {
    void muat();
  }, [muat]);

  const tahunTersedia = useMemo(() => {
    const tahunSekarang = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
  }, []);

  const notifikasiTampil = useMemo(() => {
    const kataKunci = cari.trim().toLowerCase();

    return notifikasi.filter((item) => {
      if (filterStatus && item.statusKirim !== filterStatus) {
        return false;
      }

      const tanggal = new Date(item.createdAt);

      if (filterBulan && tanggal.getMonth() + 1 !== Number(filterBulan)) {
        return false;
      }

      if (filterTahun && tanggal.getFullYear() !== Number(filterTahun)) {
        return false;
      }

      if (
        kataKunci &&
        !item.judul.toLowerCase().includes(kataKunci) &&
        !(item.penerima?.name ?? '').toLowerCase().includes(kataKunci)
      ) {
        return false;
      }

      return true;
    });
  }, [notifikasi, filterStatus, filterBulan, filterTahun, cari]);

  async function tambahDepartemen() {
    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim('/departemen', {
        namaDepartemen: namaDept.trim(),
      });

      setSukses('Departemen baru berhasil ditambahkan.');
      setDialogDept(false);
      setNamaDept('');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function simpanPicMcu() {
    if (!departemenPic) return;
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.put(`/departemen/${departemenPic.id}/pic-mcu`, { akunIds: akunPicDipilih });
      setSukses(`PIC MCU ${departemenPic.namaDepartemen} berhasil diperbarui.`);
      setDepartemenPic(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  const kandidatPicTampil = useMemo(() => {
    const q = cariPic.trim().toLocaleLowerCase('id-ID');
    const departemenTujuan = kunciDepartemen(departemenPic?.namaDepartemen);
    return kandidatPic.filter((akun) => {
      const sudahDipilih = akunPicDipilih.includes(akun.id);
      const departemenSesuai = kunciDepartemen(akun.departemen) === departemenTujuan;
      const sesuaiCari = !q || `${akun.name} ${akun.nrp ?? ''} ${akun.departemen ?? ''} ${akun.jabatan ?? ''}`.toLocaleLowerCase('id-ID').includes(q);
      // Kandidat baru dibatasi ke departemen yang sedang diatur. PIC lama
      // yang lintas departemen tetap ditampilkan agar bisa dilepas.
      return (departemenSesuai || sudahDipilih) && sesuaiCari;
    });
  }, [kandidatPic, cariPic, departemenPic, akunPicDipilih]);

  const departemenMcu = useMemo(
    () => departemen.filter((item) => {
      const nama = item.namaDepartemen.trim().toLocaleUpperCase('id-ID');
      return nama !== 'MANAGEMENT' && nama !== 'FLEET OPERATIONS';
    }),
    [departemen],
  );

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Notifikasi &amp; Departemen</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <BellRing size={26} />
          </span>

          <div>
            <h1>Notifikasi &amp; Master Departemen</h1>
            <p>
              Seluruh notifikasi operasional dikirim melalui aplikasi dan
              WhatsApp. Role akun tetap diatur lewat Manajemen Akun. PIC MCU
              tambahan dapat ditunjuk per departemen dan mendapat akses Admin
              Dept hanya pada departemen yang ditugaskan.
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

      {!adalahHc ? (
        <Pesan jenis="info">
          Pengaturan departemen adalah wewenang HC. Di bawah ini adalah
          notifikasi yang dikirim ke akun Anda.
        </Pesan>
      ) : null}

      <Panel
        judul="Master Departemen"
        keterangan={`${departemenMcu.length} departemen MCU. Pilih PIC tambahan per departemen; setiap departemen dapat memiliki lebih dari satu PIC.`}
        aksi={
          adalahHc ? (
            <button
              type="button"
              className={styles.tombol}
              onClick={() => setDialogDept(true)}
            >
              <Building2 size={15} />
              Tambah Departemen
            </button>
          ) : undefined
        }
      >
        {memuat ? (
          <Memuat />
        ) : departemenMcu.length === 0 ? (
          <Kosong
            judul="Belum ada departemen"
            keterangan="Tambahkan departemen agar dapat dipilih saat mengisi data karyawan."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={`${styles.table} ${styles.picDepartemenTable}`}>
              <thead>
                <tr>
                  <th>Nama Departemen</th>
                  <th>Admin Dept</th>
                  <th>PIC MCU Tambahan</th>
                  <th>Jumlah Karyawan</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {departemenMcu.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.namaDepartemen}</strong>
                    </td>
                    <td>{item.adminDept?.length ? item.adminDept.map((akun) => akun.name).join(', ') : '-'}</td>
                    <td>
                      <div className={styles.picDepartemenCell}>
                        <div className={styles.picChipList}>
                          {item.picMcu?.length ? item.picMcu.map((akun) => (
                            <span className={styles.picChip} key={akun.id}>{akun.name}</span>
                          )) : <span className={styles.picBelumAda}>Belum ada PIC tambahan</span>}
                        </div>
                        {adalahHc ? (
                          <button type="button" className={`${styles.tombol} ${styles.tombolNetral} ${styles.picAturButton}`} onClick={() => { setDepartemenPic(item); setAkunPicDipilih(item.picMcu?.map((akun) => akun.id) ?? []); setCariPic(''); }}>
                            <Users size={14} /> {item.picMcu?.length ? 'Ubah PIC' : 'Pilih PIC'}
                            {item.picMcu?.length ? <span className={styles.picCount}>{item.picMcu.length}</span> : null}
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td>{item._count?.karyawan ?? 0}</td>

                    <td>
                      <BadgeStatus
                        nilai={item.aktif ? 'AKTIF' : 'RESIGN'}
                        teks={item.aktif ? 'Aktif' : 'Nonaktif'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        judul="Log Notifikasi"
        keterangan={`${notifikasiTampil.length} dari ${notifikasi.length} notifikasi tercatat (100 terbaru).`}
      >
        <div className={styles.filterBar}>
          <input
            className={styles.input}
            style={{ maxWidth: 220 }}
            placeholder="Cari judul atau penerima..."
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
            <option value="TERKIRIM">Terkirim</option>
            <option value="GAGAL">Gagal</option>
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
        ) : notifikasiTampil.length === 0 ? (
          <Kosong
            judul="Belum ada notifikasi"
            keterangan="Notifikasi akan tercatat seiring berjalannya alur MCU."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Tipe</th>
                  <th>Judul</th>
                  <th>Penerima</th>
                  <th>Kanal</th>
                  <th>Status Kirim</th>
                </tr>
              </thead>

              <tbody>
                {notifikasiTampil.map((item) => (
                  <tr key={item.id}>
                    <td>{formatWaktu(item.createdAt)}</td>
                    <td>{labelStatus(item.tipe)}</td>

                    <td
                      style={{
                        maxWidth: 260,
                        whiteSpace: 'normal',
                      }}
                    >
                      {item.judul}
                    </td>

                    <td>{item.penerima?.name ?? '-'}</td>
                    <td>{labelStatus(item.kanal)}</td>

                    <td>
                      <BadgeStatus nilai={item.statusKirim} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {departemenPic ? (
        <Dialog
          judul={`Pilih PIC MCU · ${departemenPic.namaDepartemen}`}
          keterangan="Pilih satu atau beberapa PIC. Mereka mendapat akses MCU setara Admin Dept hanya untuk departemen ini; role dan akses modul lain tidak berubah."
          lebar
          onTutup={() => setDepartemenPic(null)}
          aksi={
            <>
              <button type="button" className={`${styles.tombol} ${styles.tombolNetral}`} onClick={() => setDepartemenPic(null)} disabled={proses}>Batal</button>
              <button type="button" className={styles.tombol} onClick={simpanPicMcu} disabled={proses}>{proses ? 'Menyimpan...' : `Simpan ${akunPicDipilih.length} PIC`}</button>
            </>
          }
        >
          <div className={styles.picPickerToolbar}>
            <input className={styles.input} placeholder="Cari nama, NRP, departemen, atau jabatan..." value={cariPic} onChange={(event) => setCariPic(event.target.value)} />
            <span className={styles.picSelectedCount}>{akunPicDipilih.length} dipilih</span>
          </div>
          <div className={styles.picPickerList}>
            {kandidatPicTampil.length ? kandidatPicTampil.map((akun) => {
              const checked = akunPicDipilih.includes(akun.id);
              return (
                <label key={akun.id} className={`${styles.picPickerOption} ${checked ? styles.picPickerOptionSelected : ''}`}>
                  <input type="checkbox" checked={checked} onChange={() => setAkunPicDipilih((current) => checked ? current.filter((id) => id !== akun.id) : [...current, akun.id])} />
                  <span className={styles.picPickerIdentity}>
                    <strong>{akun.name}</strong>
                    <small style={{ color: '#64748b' }}>{[akun.nrp, akun.jabatan, akun.departemen].filter(Boolean).join(' · ') || akun.role}</small>
                  </span>
                </label>
              );
            }) : <Kosong judul="Akun tidak ditemukan" keterangan="Cari akun karyawan atau Group Leader yang aktif." />}
          </div>
        </Dialog>
      ) : null}

      {dialogDept ? (
        <Dialog
          judul="Tambah Departemen"
          onTutup={() => setDialogDept(false)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogDept(false)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={tambahDepartemen}
                disabled={proses || !namaDept.trim()}
              >
                {proses ? 'Menyimpan...' : 'Simpan'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Nama Departemen" lebar>
              <input
                className={styles.input}
                value={namaDept}
                onChange={(event) => setNamaDept(event.target.value)}
              />
            </Field>

          </div>
        </Dialog>
      ) : null}
    </>
  );
}
