'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/jadwal/page.tsx
// FUNGSI: Penjadwalan MCU, lock H-3 hari, override HC
// Referensi: Bagian 4.0 & 4.2 alur-workflow-mcu-periodik-v3.md
// ==================================================

import Link from 'next/link';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  FileClock,
  Lock,
  Pencil,
  Plus,
  XCircle,
  Trash2,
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
  KodeMcu,
  NamaRiwayat,
} from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  labelStatus,
  mcuApi,
  nilaiInputTanggal,
  type Departemen,
  type HasilHalaman,
  type JadwalMcu,
  type JenisMcu,
  type Karyawan,
  type Klinik,
} from '@/lib/mcu-api';
import { PaginationBar, hitungTotalHalaman } from '@/components/pagination/pagination-bar';
import { DatabaseKaryawanMcu } from '@/components/mcu/database-karyawan-mcu';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

const UKURAN_HALAMAN = 20;

/** Rentang tanggal (YYYY-MM-DD) dari filter bulan/tahun terpisah, dikirim ke backend. */
function rentangDariBulanTahun(bulan: string, tahun: string): { dari?: string; sampai?: string } {
  if (!bulan && !tahun) return {};

  const tahunAngka = tahun ? Number(tahun) : new Date().getFullYear();
  const bulanAngka = bulan ? Number(bulan) : 1;
  const bulanAkhir = bulan ? Number(bulan) : 12;

  const dari = `${tahunAngka}-${String(bulanAngka).padStart(2, '0')}-01`;
  const akhirBulanDate = new Date(Date.UTC(tahunAngka, bulanAkhir, 0));
  const sampai = `${tahunAngka}-${String(bulanAkhir).padStart(2, '0')}-${String(akhirBulanDate.getUTCDate()).padStart(2, '0')}`;

  return { dari, sampai };
}

export default function JadwalMcuPage() {
  const { punyaPeran, user, profil } = useMcu();
  const lihatRiwayat = punyaPeran('HC', 'DOKTER', 'SHE', 'ADMIN_DEPT');
  const bolehJadwalkan = punyaPeran('ADMIN_DEPT', 'HC');
  // Admin Dept murni hanya melihat jadwal departemen pada akunnya.
  const lingkupDepartemen =
    punyaPeran('ADMIN_DEPT') && !punyaPeran('HC', 'DOKTER', 'SHE', 'KLINIK')
      ? (profil?.departemen ?? null)
      : null;
  const adalahHc = punyaPeran('HC');
  const adalahAdmin = user.role === 'ADMIN';
  // Hapus seluruh siklus MCU (jadwal s/d induksi) - khusus Admin Utama.
  const adalahAdminUtama = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
  const [siklusDihapus, setSiklusDihapus] = useState<JadwalMcu | null>(null);
  const [konfirmasiHapus, setKonfirmasiHapus] = useState('');

  const [jadwal, setJadwal] = useState<JadwalMcu[]>([]);
  const [karyawan, setKaryawan] = useState<Karyawan[]>([]);
  const [memuatReferensi, setMemuatReferensi] = useState(true);
  const [galatReferensi, setGalatReferensi] = useState<string | null>(null);
  const [klinik, setKlinik] = useState<Klinik[]>([]);
  const [departemen, setDepartemen] = useState<Departemen[]>([]);

  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [ringkasan, setRingkasan] = useState<{
    total: number;
    draft: number;
    terkunci: number;
    selesai: number;
  } | null>(null);
  const [halaman, setHalaman] = useState(1);
  const [totalJadwal, setTotalJadwal] = useState(0);
  const [filterBulan, setFilterBulan] = useState('');
  const [filterTahun, setFilterTahun] = useState('');

  const [dialogBuat, setDialogBuat] = useState(false);
  // Dinaikkan setelah jadwal baru dibuat supaya tabel Database Karyawan ikut dimuat ulang.
  const [segarkanDatabase, setSegarkanDatabase] = useState(0);
  const [jadwalDiedit, setJadwalDiedit] = useState<JadwalMcu | null>(null);
  const [jadwalDibatalkan, setJadwalDibatalkan] = useState<JadwalMcu | null>(
    null,
  );

  const [formKaryawanId, setFormKaryawanId] = useState('');
  const [formTanggal, setFormTanggal] = useState('');
  const [formJenis, setFormJenis] = useState<JenisMcu>('BERKALA');
  const [formKlinikId, setFormKlinikId] = useState('');
  const [formCatatan, setFormCatatan] = useState('');
  const [formAlasanHc, setFormAlasanHc] = useState('');

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);

    try {
      const parameter = new URLSearchParams();

      if (filterStatus) {
        parameter.set('status', filterStatus);
      }

      if (filterDept) {
        parameter.set('departemenId', filterDept);
      }

      const { dari, sampai } = rentangDariBulanTahun(filterBulan, filterTahun);
      if (dari) parameter.set('dariTanggal', dari);
      if (sampai) parameter.set('sampaiTanggal', sampai);
      if (cari.trim()) parameter.set('cari', cari.trim());

      // Ringkasan per status mengikuti filter yang sama (kecuali status).
      const hitung = (status?: string) => {
        const p = new URLSearchParams(parameter);
        p.delete('status');
        if (status) p.set('status', status);
        p.set('halaman', '1');
        p.set('ukuranHalaman', '1');
        return mcuApi
          .ambil<HasilHalaman<JadwalMcu>>(`/jadwal?${p.toString()}`)
          .then((hasil) => hasil.total);
      };
      void Promise.all([hitung(), hitung('DRAFT'), hitung('TERKUNCI'), hitung('SELESAI')])
        .then(([total, draft, terkunci, selesai]) =>
          setRingkasan({ total, draft, terkunci, selesai }),
        )
        .catch(() => setRingkasan(null));

      parameter.set('halaman', String(halaman));
      parameter.set('ukuranHalaman', String(UKURAN_HALAMAN));

      const hasilJadwal = await mcuApi.ambil<HasilHalaman<JadwalMcu>>(
        `/jadwal?${parameter.toString()}`,
      );

      setJadwal(hasilJadwal.data);
      setTotalJadwal(hasilJadwal.total);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [cari, filterStatus, filterDept, filterBulan, filterTahun, halaman]);

  // Data referensi (karyawan, klinik, departemen) dimuat terpisah dari tabel:
  // tabel tidak menunggu daftar karyawan yang besar, dan tidak diambil ulang
  // setiap filter berubah. Dimuat ulang setelah jadwal baru dibuat (status
  // jatuh tempo karyawan bisa berubah).
  const muatReferensi = useCallback(async () => {
    setMemuatReferensi(true);
    setGalatReferensi(null);
    try {
      const [daftarKaryawan, daftarKlinik, daftarDept] = await Promise.all([
        mcuApi.ambil<Karyawan[]>('/karyawan?statusKerja=AKTIF'),
        mcuApi.ambil<Klinik[]>('/klinik?hanyaAktif=true'),
        mcuApi.ambil<Departemen[]>('/departemen'),
      ]);
      setKaryawan(daftarKaryawan);
      setKlinik(daftarKlinik);
      setDepartemen(daftarDept);
    } catch (error) {
      setGalatReferensi((error as Error).message);
    } finally {
      setMemuatReferensi(false);
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  useEffect(() => {
    void muatReferensi();
  }, [muatReferensi]);

  // Balik ke halaman 1 tiap kali filter berubah.
  useEffect(() => {
    setHalaman(1);
  }, [cari, filterStatus, filterDept, filterBulan, filterTahun]);

  const tahunTersedia = useMemo(() => {
    const tahunSekarang = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
  }, []);

  function resetForm() {
    setFormKaryawanId('');
    setFormTanggal('');
    setFormJenis('BERKALA');
    setFormKlinikId('');
    setFormCatatan('');
    setFormAlasanHc('');
  }

  function bukaBuat() {
    resetForm();
    setDialogBuat(true);
  }

  /** Dari tabel Database Karyawan: form Buat Jadwal langsung terisi karyawannya. */
  function jadwalkanKaryawan(item: Karyawan) {
    resetForm();
    setFormKaryawanId(String(item.id));
    setDialogBuat(true);
  }

  function bukaEdit(item: JadwalMcu) {
    setJadwalDiedit(item);
    setFormTanggal(nilaiInputTanggal(item.tanggalMcu));
    setFormJenis(item.jenisMcu);
    setFormKlinikId(item.klinikId ? String(item.klinikId) : '');
    setFormCatatan(item.catatan ?? '');
    setFormAlasanHc('');
  }

  async function simpanBaru() {
    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim('/jadwal', {
        karyawanId: Number(formKaryawanId),
        tanggalMcu: formTanggal,
        jenisMcu: formJenis,
        klinikId: formKlinikId ? Number(formKlinikId) : undefined,
        catatan: formCatatan.trim() || undefined,
      });

      setSukses(
        'Jadwal MCU tersimpan dan notifikasi sudah dikirim ke karyawan.',
      );
      setDialogBuat(false);
      resetForm();
      setSegarkanDatabase((nilai) => nilai + 1);
      await muat();
      void muatReferensi();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function simpanPerubahan() {
    if (!jadwalDiedit) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.ubah(`/jadwal/${jadwalDiedit.id}`, {
        tanggalMcu: formTanggal,
        jenisMcu: formJenis,
        klinikId: formKlinikId ? Number(formKlinikId) : undefined,
        catatan: formCatatan.trim() || undefined,
        alasanPerubahanHc: formAlasanHc.trim() || undefined,
      });

      setSukses('Jadwal MCU berhasil diperbarui.');
      setJadwalDiedit(null);
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function hapusJadwal(item: JadwalMcu) {
    if (
      !confirm(
        `Hapus permanen jadwal MCU ${item.karyawan.nama} tanggal ${formatTanggal(item.tanggalMcu)}? ` +
          'Gunakan ini hanya untuk jadwal yang salah input.',
      )
    ) {
      return;
    }
    setProses(true);
    setGalat(null);
    try {
      await mcuApi.hapus(`/jadwal/${item.id}`);
      setSukses('Jadwal MCU dihapus.');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function hapusSiklus() {
    if (!siklusDihapus) {
      return;
    }
    setProses(true);
    setGalat(null);
    try {
      const hasil = await mcuApi.hapus<{ message: string }>(`/jadwal/${siklusDihapus.id}/siklus`);
      setSukses(hasil?.message ?? 'Seluruh siklus MCU dihapus.');
      setSiklusDihapus(null);
      await muat();
      void muatReferensi();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function batalkan() {
    if (!jadwalDibatalkan) {
      return;
    }

    setProses(true);
    setGalat(null);

    try {
      await mcuApi.kirim(`/jadwal/${jadwalDibatalkan.id}/batalkan`, {
        alasanPerubahanHc: formAlasanHc.trim(),
      });

      setSukses('Jadwal MCU dibatalkan.');
      setJadwalDibatalkan(null);
      setFormAlasanHc('');
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function kunciJatuhTempo() {
    setProses(true);
    setGalat(null);

    try {
      const hasil = await mcuApi.kirim<{ terkunci: number }>(
        '/jadwal/kunci-jatuh-tempo',
      );

      setSukses(`${hasil.terkunci} jadwal dikunci karena sudah masuk H-3 hari.`);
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
        <strong>Penjadwalan MCU</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <CalendarClock size={26} />
          </span>

          <div>
            <h1>Penjadwalan MCU &amp; Lock H-3 Hari</h1>
            <p>
              Admin Dept menentukan tanggal pelaksanaan dan klinik tujuan, lalu
              submit ke karyawan. Pendaftaran bisa sampai H-1, jadwal otomatis
              terkunci 3 hari sebelum pelaksanaan dan hanya akun HC yang dapat
              mengubah setelahnya.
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
              className={`${styles.tombol} ${styles.tombolLembut}`}
              onClick={kunciJatuhTempo}
              disabled={proses}
            >
              <Lock size={15} />
              Kunci Jadwal Jatuh Tempo
            </button>
          ) : null}

          {bolehJadwalkan ? (
            <button
              type="button"
              className={styles.tombol}
              onClick={bukaBuat}
            >
              <Plus size={15} />
              Buat Jadwal
            </button>
          ) : null}
        </div>
      </div>

      {lingkupDepartemen && profil ? (
        lingkupDepartemen.length ? (
          <Pesan jenis="info">
            Anda melihat dan menjadwalkan MCU karyawan departemen{' '}
            <b>{lingkupDepartemen.map((item) => item.namaDepartemen).join(', ')}</b> saja.
          </Pesan>
        ) : (
          <Pesan jenis="error">
            Akun Admin Dept Anda belum terhubung ke departemen mana pun, jadi belum ada data yang tampil. Minta Admin
            mengisi kolom Departemen akun Anda di Manajemen Akun (nama harus sama dengan master Departemen MCU).
          </Pesan>
        )
      ) : null}
      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      {ringkasan ? (
        <div className={styles.statGrid}>
          <article className={styles.statCard}>
            <div className={styles.statIcon}>
              <CalendarClock size={20} />
            </div>
            <div>
              <strong>{ringkasan.total}</strong>
              <p>Total jadwal</p>
            </div>
          </article>
          <article className={styles.statCard}>
            <div className={styles.statIcon}>
              <FileClock size={20} />
            </div>
            <div>
              <strong>{ringkasan.draft}</strong>
              <p>Terjadwal (belum terkunci)</p>
            </div>
          </article>
          <article className={`${styles.statCard} ${styles.statKuning}`}>
            <div className={styles.statIcon}>
              <Lock size={20} />
            </div>
            <div>
              <strong>{ringkasan.terkunci}</strong>
              <p>Terkunci (H-3)</p>
            </div>
          </article>
          <article className={`${styles.statCard} ${styles.statHijau}`}>
            <div className={styles.statIcon}>
              <CheckCircle2 size={20} />
            </div>
            <div>
              <strong>{ringkasan.selesai}</strong>
              <p>Selesai</p>
            </div>
          </article>
        </div>
      ) : null}

      {bolehJadwalkan ? (
        <DatabaseKaryawanMcu
          departemen={departemen}
          pilihDepartemen={!lingkupDepartemen}
          bolehUbahHp={bolehJadwalkan}
          onJadwalkan={jadwalkanKaryawan}
          segarkan={segarkanDatabase}
        />
      ) : null}

      <Panel
        judul="Daftar Jadwal MCU"
        keterangan={`${totalJadwal} jadwal, ditampilkan ${jadwal.length} per halaman.`}
      >
        <div className={styles.filterBar}>
          <input
            className={styles.input}
            style={{ maxWidth: 220 }}
            placeholder="Cari nama, NIK, atau kode MCU..."
            value={cari}
            onChange={(event) => setCari(event.target.value)}
          />

          <select
            className={styles.select}
            style={{ maxWidth: 180 }}
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            <option value="">Semua Status</option>
            <option value="DRAFT">Terjadwal</option>
            <option value="TERKUNCI">Terkunci</option>
            <option value="SELESAI">Selesai</option>
            <option value="DIBATALKAN">Dibatalkan</option>
          </select>

          <select
            className={styles.select}
            style={{ maxWidth: 200 }}
            value={filterDept}
            onChange={(event) => setFilterDept(event.target.value)}
          >
            <option value="">Semua Departemen</option>
            {departemen
              .filter((item) => !lingkupDepartemen || lingkupDepartemen.some((d) => d.id === item.id))
              .map((item) => (
              <option key={item.id} value={item.id}>
                {item.namaDepartemen}
              </option>
            ))}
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
        ) : jadwal.length === 0 ? (
          <Kosong
            judul="Belum ada jadwal MCU"
            keterangan="Buat jadwal kapan saja untuk karyawan yang sudah terdaftar. Sisa masa MCU dihitung otomatis setiap hari."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Kode MCU</th>
                  <th>Tanggal MCU</th>
                  <th>Kunci H-3</th>
                  <th>Klinik</th>
                  <th>Status</th>
                  <th>Surat</th>
                  <th>Aksi</th>
                </tr>
              </thead>

              <tbody>
                {jadwal.map((item) => {
                  const bolehUbah =
                    item.statusPendaftaran !== 'SELESAI' &&
                    item.statusPendaftaran !== 'DIBATALKAN' &&
                    // Surat sudah dikirim ke klinik: perubahan lewat HC saja.
                    (adalahHc || (bolehJadwalkan && !item.terkunci && !item.suratPengantar));

                  return (
                    <tr key={item.id}>
                      <td>
                        <div className={styles.tableNama}>
                          <NamaRiwayat karyawanId={item.karyawan.id} nama={item.karyawan.nama} aktif={lihatRiwayat} />
                          <span>{item.karyawan.nik} · {item.departemen.namaDepartemen}</span>
                        </div>
                      </td>

                      <td><KodeMcu kode={item.kodeMcu} /></td>

                      <td>
                        <div className={styles.tableNama}>
                          <span style={{ color: '#1d2734', fontSize: 13 }}>{formatTanggal(item.tanggalMcu)}</span>
                          <span>{labelStatus(item.jenisMcu)}</span>
                        </div>
                      </td>

                      <td>
                        <div className={styles.tableNama}>
                          <span style={{ color: '#1d2734', fontSize: 13 }}>{formatTanggal(item.tanggalLock)}</span>
                          <span>{item.terkunci ? 'Sudah terkunci' : `${item.sisaHariLock} hari lagi`}</span>
                        </div>
                      </td>

                      <td>{item.klinik?.namaKlinik ?? '-'}</td>

                      <td>
                        {/* DRAFT = jadwal sah, hanya belum dikunci H-3 (masih bisa diubah). */}
                        <BadgeStatus
                          nilai={item.statusPendaftaran}
                          teks={item.statusPendaftaran === 'DRAFT' ? 'Terjadwal' : undefined}
                        />
                        {item.statusPendaftaran === 'DIBATALKAN' && item.alasanPerubahanHc ? (
                          <div
                            style={{ marginTop: 4, maxWidth: 200, marginInline: 'auto', whiteSpace: 'normal', fontSize: 10.5, lineHeight: 1.4, color: '#7a1d16' }}
                            title={item.alasanPerubahanHc}
                          >
                            Alasan: {item.alasanPerubahanHc}
                          </div>
                        ) : null}
                      </td>

                      <td>
                        {item.suratPengantar ? (
                          <BadgeStatus
                            nilai={item.suratPengantar.status}
                            teks={item.suratPengantar.nomorSurat}
                          />
                        ) : (
                          <span style={{ color: '#4a5768' }}>Belum terbit</span>
                        )}
                      </td>

                      <td>
                        <div className={styles.rowAksi}>
                          {bolehUbah ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolLembut} ${styles.tombolKecil}`}
                              onClick={() => bukaEdit(item)}
                            >
                              <Pencil size={12} />
                              Ubah
                            </button>
                          ) : null}

                          {adalahHc &&
                          item.statusPendaftaran !== 'SELESAI' &&
                          item.statusPendaftaran !== 'DIBATALKAN' ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolBahaya} ${styles.tombolKecil}`}
                              onClick={() => {
                                setJadwalDibatalkan(item);
                                setFormAlasanHc('');
                              }}
                            >
                              <XCircle size={12} />
                              Batalkan
                            </button>
                          ) : null}

                          {(bolehUbah || adalahHc) &&
                          item.statusPendaftaran !== 'SELESAI' &&
                          !item.suratPengantar ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon} ${styles.tombolIkonBahaya}`}
                              onClick={() => void hapusJadwal(item)}
                              disabled={proses}
                              title="Hapus jadwal yang salah input"
                              aria-label="Hapus"
                            >
                              <Trash2 size={14} />
                            </button>
                          ) : null}

                          {adalahAdminUtama &&
                          (item.statusPendaftaran === 'SELESAI' || item.suratPengantar) ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolBahaya} ${styles.tombolKecil}`}
                              onClick={() => {
                                setSiklusDihapus(item);
                                setKonfirmasiHapus('');
                              }}
                              disabled={proses}
                              title="Hapus permanen seluruh siklus MCU ini (jadwal, surat, hasil, rekomendasi, follow up, induksi ulang & file) - khusus Admin Utama"
                            >
                              <Trash2 size={12} />
                              Hapus Siklus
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

        <PaginationBar
          halaman={halaman}
          totalHalaman={hitungTotalHalaman(totalJadwal, UKURAN_HALAMAN)}
          onGanti={setHalaman}
        />
      </Panel>

      {dialogBuat ? (
        <Dialog
          judul="Buat Jadwal MCU"
          keterangan={
            adalahAdmin
              ? 'Admin dapat mendaftarkan karyawan tanpa batas tanggal. Jadwal dalam masa H-3 langsung berstatus terkunci.'
              : 'Pendaftaran paling lambat H-1 (tanggal paling cepat besok). Jadwal dalam masa H-3 langsung terkunci dan hanya HC yang dapat mengubahnya.'
          }
          onTutup={() => setDialogBuat(false)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogBuat(false)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={simpanBaru}
                disabled={
                  proses || !formKaryawanId || !formTanggal || !formKlinikId
                }
              >
                {proses ? 'Menyimpan...' : 'Submit Jadwal'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Karyawan" lebar>
              <PilihCari
                nilai={formKaryawanId}
                onPilih={setFormKaryawanId}
                disabled={memuatReferensi || karyawan.length === 0}
                placeholder={
                  memuatReferensi
                    ? 'Memuat daftar karyawan...'
                    : karyawan.length === 0
                      ? 'Belum ada karyawan aktif'
                      : 'Ketik nama, NIK, atau departemen karyawan...'
                }
                kosong="Karyawan tidak ditemukan"
                opsi={karyawan.map((item) => ({
                  value: String(item.id),
                  label: item.nama,
                  keterangan: `NIK ${item.nik} · ${item.departemen.namaDepartemen}${item.sudahJatuhTempo ? ' · jatuh tempo' : ''}`,
                }))}
              />
              {!memuatReferensi && galatReferensi ? (
                <small style={{ display: 'block', marginTop: 6, color: '#9b2c22' }}>
                  Daftar karyawan gagal dimuat: {galatReferensi}{' '}
                  <button
                    type="button"
                    onClick={() => void muatReferensi()}
                    style={{ padding: 0, border: 0, background: 'none', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}
                  >
                    Coba lagi
                  </button>
                </small>
              ) : null}
              {!memuatReferensi && !galatReferensi && karyawan.length === 0 ? (
                <small style={{ display: 'block', marginTop: 6, color: '#56637a' }}>
                  Belum ada karyawan berstatus Aktif di Data Karyawan MCU
                  {adalahHc ? (
                    <>
                      {' '}- <Link href="/hc/mcu/karyawan" style={{ textDecoration: 'underline' }}>tambah atau impor data karyawan</Link>
                    </>
                  ) : ', hubungi Admin HC'}
                  .
                </small>
              ) : null}
            </Field>

            <Field label="Jenis MCU">
              <select
                className={styles.select}
                value={formJenis}
                onChange={(event) =>
                  setFormJenis(event.target.value as JenisMcu)
                }
              >
                <option value="BERKALA">MCU Berkala (periodik)</option>
                <option value="AWAL">MCU Awal (pre-employment)</option>
                <option value="KHUSUS">MCU Khusus</option>
              </select>
            </Field>

            <Field label="Tanggal Pelaksanaan">
              <input
                className={styles.input}
                type="date"
                min={adalahAdmin || adalahHc ? undefined : tanggalBesok()}
                value={formTanggal}
                onChange={(event) => setFormTanggal(event.target.value)}
              />
            </Field>

            <Field label="Klinik Tujuan (wajib)" lebar>
              <PilihKlinik
                daftar={klinik}
                nilai={formKlinikId}
                onGanti={setFormKlinikId}
              />
            </Field>

            <Field label="Catatan" lebar>
              <textarea
                className={styles.textarea}
                value={formCatatan}
                onChange={(event) => setFormCatatan(event.target.value)}
              />
            </Field>
          </div>
        </Dialog>
      ) : null}

      {jadwalDiedit ? (
        <Dialog
          judul={`Ubah Jadwal - ${jadwalDiedit.karyawan.nama}`}
          keterangan={
            jadwalDiedit.terkunci
              ? 'Jadwal sudah terkunci. Perubahan tercatat sebagai override HC.'
              : 'Perubahan sebelum masa lock, tidak memerlukan alasan override.'
          }
          onTutup={() => setJadwalDiedit(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setJadwalDiedit(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.tombol}
                onClick={simpanPerubahan}
                disabled={
                  proses ||
                  !formTanggal ||
                  !formKlinikId ||
                  (jadwalDiedit.terkunci && !formAlasanHc.trim())
                }
              >
                {proses ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </>
          }
        >
          <div className={styles.formGrid}>
            <Field label="Jenis MCU">
              <select
                className={styles.select}
                value={formJenis}
                onChange={(event) =>
                  setFormJenis(event.target.value as JenisMcu)
                }
              >
                <option value="BERKALA">MCU Berkala (periodik)</option>
                <option value="AWAL">MCU Awal (pre-employment)</option>
                <option value="KHUSUS">MCU Khusus</option>
              </select>
            </Field>

            <Field label="Tanggal Pelaksanaan">
              <input
                className={styles.input}
                type="date"
                min={adalahAdmin || adalahHc ? undefined : tanggalBesok()}
                value={formTanggal}
                onChange={(event) => setFormTanggal(event.target.value)}
              />
            </Field>

            <Field label="Klinik Tujuan (wajib)" lebar>
              <PilihKlinik
                daftar={klinik}
                nilai={formKlinikId}
                onGanti={setFormKlinikId}
              />
            </Field>

            <Field label="Catatan" lebar>
              <textarea
                className={styles.textarea}
                value={formCatatan}
                onChange={(event) => setFormCatatan(event.target.value)}
              />
            </Field>

            {jadwalDiedit.terkunci ? (
              <Field label="Alasan Override HC (wajib)" lebar>
                <textarea
                  className={styles.textarea}
                  value={formAlasanHc}
                  onChange={(event) => setFormAlasanHc(event.target.value)}
                  placeholder="Contoh: permintaan reschedule dari klinik"
                />
              </Field>
            ) : null}
          </div>
        </Dialog>
      ) : null}

      {siklusDihapus ? (
        <Dialog
          judul={`Hapus Seluruh Siklus MCU - ${siklusDihapus.karyawan.nama}`}
          keterangan={`Jadwal MCU ${formatTanggal(siklusDihapus.tanggalMcu)}. Tindakan ini permanen dan tidak dapat dibatalkan.`}
          onTutup={() => setSiklusDihapus(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setSiklusDihapus(null)}
                disabled={proses}
              >
                Batal
              </button>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolBahaya}`}
                onClick={hapusSiklus}
                disabled={proses || konfirmasiHapus.trim().toUpperCase() !== 'HAPUS'}
              >
                <Trash2 size={14} />
                {proses ? 'Menghapus...' : 'Hapus Permanen'}
              </button>
            </>
          }
        >
          <div style={{ fontSize: 12.5, lineHeight: 1.6, color: '#2c3a4b', marginBottom: 14 }}>
            Yang ikut dihapus beserta file-filenya:
            <ul style={{ margin: '6px 0 10px', paddingLeft: 18 }}>
              <li>Jadwal MCU ini</li>
              <li>Surat pengantar (bila hanya berisi jadwal ini)</li>
              <li>Hasil MCU, rekomendasi Dokter, follow up &amp; hasil follow up</li>
              <li>Induksi ulang dari MCU ini</li>
            </ul>
            Masa berlaku MCU karyawan dikembalikan ke siklus MCU sebelumnya yang sudah selesai; bila tidak ada, dikosongkan.
            Log akses file tetap disimpan.
          </div>
          <Field label='Ketik "HAPUS" untuk konfirmasi' lebar>
            <input
              className={styles.input}
              value={konfirmasiHapus}
              onChange={(event) => setKonfirmasiHapus(event.target.value)}
              placeholder="HAPUS"
              autoComplete="off"
            />
          </Field>
        </Dialog>
      ) : null}

      {jadwalDibatalkan ? (
        <Dialog
          judul="Batalkan Jadwal MCU"
          keterangan={`Jadwal ${jadwalDibatalkan.karyawan.nama} pada ${formatTanggal(jadwalDibatalkan.tanggalMcu)} akan dibatalkan.`}
          onTutup={() => setJadwalDibatalkan(null)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setJadwalDibatalkan(null)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolBahaya}`}
                onClick={batalkan}
                disabled={proses || !formAlasanHc.trim()}
              >
                {proses ? 'Memproses...' : 'Batalkan Jadwal'}
              </button>
            </>
          }
        >
          <Field label="Alasan Pembatalan (wajib)" lebar>
            <textarea
              className={styles.textarea}
              value={formAlasanHc}
              onChange={(event) => setFormAlasanHc(event.target.value)}
            />
          </Field>
        </Dialog>
      ) : null}
    </>
  );
}

/** Tanggal besok (zona waktu lokal) dalam format YYYY-MM-DD. */
function tanggalBesok(): string {
  const besok = new Date();
  besok.setDate(besok.getDate() + 1);
  const bulan = String(besok.getMonth() + 1).padStart(2, '0');
  const hari = String(besok.getDate()).padStart(2, '0');
  return `${besok.getFullYear()}-${bulan}-${hari}`;
}

/** Dropdown klinik dari master Klinik (aktif) + alamat & PIC klinik terpilih. */
function PilihKlinik({
  daftar,
  nilai,
  onGanti,
}: {
  daftar: Klinik[];
  nilai: string;
  onGanti: (nilai: string) => void;
}) {
  const terpilih = daftar.find((item) => String(item.id) === nilai);

  if (!daftar.length) {
    return (
      <div className={`${styles.notice} ${styles.noticeError}`}>
        Belum ada klinik aktif di database. Minta HC menambahkan klinik di
        menu Klinik terlebih dahulu.
      </div>
    );
  }

  return (
    <>
      <select
        className={styles.select}
        value={nilai}
        onChange={(event) => onGanti(event.target.value)}
      >
        <option value="">Pilih klinik dari database</option>
        {daftar.map((item) => (
          <option key={item.id} value={item.id}>
            {item.namaKlinik}
            {item.terkoneksi ? ' (terkoneksi)' : ''}
          </option>
        ))}
      </select>
      {terpilih ? (
        <small className={styles.infoKlinik}>
          {terpilih.alamat || 'Alamat belum diisi'}
          {terpilih.picKlinik ? ` · PIC: ${terpilih.picKlinik}` : ''}
        </small>
      ) : null}
    </>
  );
}
