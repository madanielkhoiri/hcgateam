'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/history/page.tsx
// FUNGSI: History MCU per karyawan + durasi tiap tahapan proses
// Referensi: Bagian 4.9 & 4.11 alur-workflow-mcu-periodik-v3.md
// ==================================================

import Link from 'next/link';
import { Clock3, FileCheck2, FileText, History, Hourglass, RefreshCw, Stethoscope, Timer, Users } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  BadgeStatus,
  KodeMcu,
  Kosong,
  Memuat,
  Panel,
  Pesan,
  KartuStat,
  KaryawanSel,
  KotakCari,
  PaginasiMcu,
  Pil,
  PilihCari,
  TanggalKalender,
  barisWarna,
  tanggalPendek,
  warnaRekomendasi,
} from '@/components/mcu/mcu-ui';
import { labelStatus, mcuApi, type Karyawan } from '@/lib/mcu-api';
import styles from '../mcu.module.css';
import { useMcu } from '../layout';

type HistoryKaryawan = {
  karyawan: {
    id: number;
    nik: string;
    nama: string;
    jabatan: string | null;
    departemen: { id: number; namaDepartemen: string };
    statusKerja: string;
    statusKesehatanDirumahkan: string | null;
    tanggalMcuTerakhir: string | null;
    tanggalMcuExpired: string | null;
    tanggalMcuBerikutnya: string | null;
  };
  statistik: {
    totalJadwal: number;
    totalRekomendasi: number;
    totalSiklusFollowUp: number;
    totalFit: number;
  };
  riwayat: Array<{
    id: number;
    tanggalMcu: string;
    kodeMcu?: string | null;
    jenisMcu: string;
    statusPendaftaran: string;
    klinik: { id: number; namaKlinik: string } | null;
    suratPengantar: {
      id: number;
      nomorSurat: string;
      tanggalTerbit: string;
      status: string;
    } | null;
    hasilMcu: {
      id: number;
      tanggalUpload: string;
      rekomendasi: Array<{
        id: number;
        status: string;
        siklusKe: number;
        tanggalSubmit: string;
        dokter: { id: number; name: string };
        followUp: {
          id: number;
          status: string;
          hasilFollowUp: Array<{ id: number; tanggalSubmit: string }>;
        } | null;
        induksiUlang: {
          id: number;
          status: string;
          tanggalDaftar: string;
          tanggalPelaksanaan: string | null;
        } | null;
      }>;
    } | null;
  }>;
};

type DurasiBaris = {
  jadwalId: number;
  karyawan: { id: number; nik: string; nama: string };
  departemen: string;
  tanggalMcu: string;
  jenisMcu: string;
  pendaftaranKeSurat: number | null;
  pelaksanaanKeUpload: number | null;
  uploadKeRekomendasi: number | null;
  rekomendasiKeKaryawan: number | null;
  totalSiklusFu: number | null;
  jumlahSiklus: number;
  statusAkhir: string | null;
};

export default function HistoryMcuPage() {
  return (
    <Suspense fallback={<Memuat teks="Memuat riwayat MCU..." />}>
      <HistoryMcuContent />
    </Suspense>
  );
}

function HistoryMcuContent() {
  const searchParams = useSearchParams();
  const { user } = useMcu();
  // Durasi proses dihitung dari data lintas tahapan dan hanya dibuka untuk
  // Admin/Super Admin (sama seperti Dashboard) - backend menolak role lain.
  const bolehLihatDurasi = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
  const karyawanIdAwal = searchParams.get('karyawanId') ?? '';

  const [daftarKaryawan, setDaftarKaryawan] = useState<Karyawan[]>([]);
  const [karyawanId, setKaryawanId] = useState(karyawanIdAwal);
  const [history, setHistory] = useState<HistoryKaryawan | null>(null);
  const [durasi, setDurasi] = useState<DurasiBaris[]>([]);

  const [memuatKaryawan, setMemuatKaryawan] = useState(true);
  const [memuatHistory, setMemuatHistory] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  const [cariDurasi, setCariDurasi] = useState('');
  // Filter tahunan riwayat MCU karyawan terpilih.
  const [tahunHistory, setTahunHistory] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [filterTahun, setFilterTahun] = useState('');

  useEffect(() => {
    mcuApi
      .ambil<Karyawan[]>('/karyawan')
      .then(setDaftarKaryawan)
      .catch((error: Error) => setGalat(error.message))
      .finally(() => setMemuatKaryawan(false));

    if (bolehLihatDurasi) {
      mcuApi
        .ambil<DurasiBaris[]>('/durasi-proses')
        .then(setDurasi)
        .catch(() => undefined);
    }
  }, [bolehLihatDurasi]);

  const muatHistory = useCallback(async (id: string) => {
    if (!id) {
      setHistory(null);
      return;
    }

    setMemuatHistory(true);
    setGalat(null);

    try {
      setHistory(await mcuApi.ambil<HistoryKaryawan>(`/history/${id}`));
    } catch (error) {
      setGalat((error as Error).message);
      setHistory(null);
    } finally {
      setMemuatHistory(false);
    }
  }, []);

  useEffect(() => {
    void muatHistory(karyawanId);
  }, [karyawanId, muatHistory]);

  const tahunRiwayat = useMemo(
    () =>
      Array.from(
        new Set((history?.riwayat ?? []).map((item) => new Date(item.tanggalMcu).getFullYear())),
      ).sort((a, b) => b - a),
    [history],
  );

  const riwayatTampil = useMemo(
    () =>
      (history?.riwayat ?? []).filter(
        (item) => !tahunHistory || new Date(item.tanggalMcu).getFullYear() === Number(tahunHistory),
      ),
    [history, tahunHistory],
  );

  const tahunTersedia = useMemo(() => {
    const tahunSekarang = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
  }, []);

  const durasiTampil = useMemo(() => {
    const kataKunci = cariDurasi.trim().toLowerCase();

    return durasi.filter((item) => {
      const tanggal = new Date(item.tanggalMcu);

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
  }, [durasi, filterBulan, filterTahun, cariDurasi]);

  const [halamanDurasi, setHalamanDurasi] = useState(1);
  const UKURAN_DURASI = 10;
  const durasiHalaman = durasiTampil.slice((halamanDurasi - 1) * UKURAN_DURASI, halamanDurasi * UKURAN_DURASI);

  // Rata-rata tiap tahapan dari baris yang sedang tampil (nilai kosong diabaikan).
  const rataRata = useMemo(() => {
    const rata = (ambil: (item: DurasiBaris) => number | null) => {
      const nilai = durasiTampil.map(ambil).filter((n): n is number => typeof n === 'number' && n >= 0);
      return nilai.length ? nilai.reduce((a, b) => a + b, 0) / nilai.length : null;
    };
    return {
      surat: rata((item) => item.pendaftaranKeSurat),
      upload: rata((item) => item.pelaksanaanKeUpload),
      rekom: rata((item) => item.uploadKeRekomendasi),
      karyawan: rata((item) => item.rekomendasiKeKaryawan),
    };
  }, [durasiTampil]);



  const hari = (nilai: number | null) => (nilai === null ? '–' : `${nilai.toLocaleString('id-ID', { maximumFractionDigits: 1 })} hr`);

  const rekomTerakhir = (jadwal: HistoryKaryawan['riwayat'][number]) => {
    const daftar = jadwal.hasilMcu?.rekomendasi ?? [];
    return daftar.length ? daftar[daftar.length - 1] : null;
  };

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>History</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <History size={26} />
          </span>
          <div>
            <h1>History MCU</h1>
            <p>Riwayat MCU per karyawan dan lama tiap tahap proses.</p>
          </div>
        </div>
        <div style={{ width: 'min(380px, 100%)' }}>
          <PilihCari
            nilai={karyawanId}
            onPilih={(nilai) => {
              setKaryawanId(nilai);
              setTahunHistory('');
            }}
            disabled={memuatKaryawan}
            placeholder="Cari nama / NIK karyawan..."
            kosong="Karyawan tidak ditemukan"
            opsi={daftarKaryawan.map((item) => ({
              value: String(item.id),
              label: item.nama,
              keterangan: `NIK ${item.nik} · ${item.departemen.namaDepartemen}`,
            }))}
          />
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      {memuatHistory ? (
        <Memuat />
      ) : !karyawanId ? (
        bolehLihatDurasi ? null : (
          <Panel>
            <Kosong
              judul="Belum ada karyawan dipilih"
              keterangan="Pilih karyawan di kolom pencarian kanan atas untuk melihat riwayat MCU-nya."
            />
          </Panel>
        )
      ) : history ? (
        <>
          <div className={styles.statGrid}>
            <KartuStat ikon={<Clock3 size={18} />} nilai={history.statistik.totalJadwal} label="Jadwal MCU" warna="navy" />
            <KartuStat ikon={<Stethoscope size={18} />} nilai={history.statistik.totalRekomendasi} label="Rekomendasi Dokter" warna="biru" />
            <KartuStat ikon={<RefreshCw size={18} />} nilai={history.statistik.totalSiklusFollowUp} label="Siklus Follow Up" warna="kuning" />
            <KartuStat ikon={<FileCheck2 size={18} />} nilai={history.statistik.totalFit} label="Hasil FIT" warna="hijau" />
          </div>

          <Panel
            judul={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <KaryawanSel
                  nama={history.karyawan.nama}
                  sub={`NIK ${history.karyawan.nik} · ${history.karyawan.jabatan ?? '-'} · ${history.karyawan.departemen.namaDepartemen}`}
                  karyawanId={history.karyawan.id}
                />
              </span>
            }
            aksi={
              <>
                <BadgeStatus nilai={history.karyawan.statusKerja} />
                {history.karyawan.statusKesehatanDirumahkan ? (
                  <BadgeStatus nilai={history.karyawan.statusKesehatanDirumahkan} />
                ) : null}
                {history.riwayat.length > 0 ? (
                  <select
                    className={styles.select}
                    value={tahunHistory}
                    onChange={(event) => setTahunHistory(event.target.value)}
                    aria-label="Filter tahun MCU"
                  >
                    <option value="">Semua Tahun</option>
                    {tahunRiwayat.map((tahun) => (
                      <option key={tahun} value={tahun}>
                        Tahun {tahun}
                      </option>
                    ))}
                  </select>
                ) : null}
              </>
            }
          >
            {history.riwayat.length === 0 ? (
              <Kosong judul="Belum ada riwayat MCU" keterangan="Karyawan ini belum memiliki jadwal MCU." />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Kode MCU</th>
                      <th>Tanggal MCU</th>
                      <th>Klinik</th>
                      <th>Surat Pengantar</th>
                      <th>Rekomendasi</th>
                      <th>Induksi Ulang</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riwayatTampil.map((jadwal) => {
                      const akhir = rekomTerakhir(jadwal);
                      const induksi = jadwal.hasilMcu?.rekomendasi.find((rekom) => rekom.induksiUlang)?.induksiUlang;
                      return (
                        <tr key={jadwal.id} {...barisWarna(akhir ? warnaRekomendasi(akhir.status) : null)}>
                          <td>
                            <KodeMcu kode={jadwal.kodeMcu} />
                          </td>
                          <td>
                            <TanggalKalender tanggal={jadwal.tanggalMcu} sub={labelStatus(jadwal.jenisMcu)} />
                          </td>
                          <td>{jadwal.klinik?.namaKlinik ?? <span className={styles.redup}>-</span>}</td>
                          <td>
                            {jadwal.suratPengantar ? (
                              <>
                                <Pil warna="hijau">
                                  <FileText size={12} /> Terbit
                                </Pil>
                                <span className={styles.subKecil}>{jadwal.suratPengantar.nomorSurat}</span>
                              </>
                            ) : (
                              <span className={styles.redup}>-</span>
                            )}
                          </td>
                          <td>
                            {jadwal.hasilMcu?.rekomendasi.length ? (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                                {jadwal.hasilMcu.rekomendasi.map((rekom) => (
                                  <div key={rekom.id}>
                                    <Pil warna={warnaRekomendasi(rekom.status)}>
                                      {rekom.siklusKe > 1 ? `FU ke-${rekom.siklusKe - 1}` : 'MCU'}:{' '}
                                      {rekom.status === 'FOLLOW_UP' ? 'Follow Up' : rekom.status}
                                    </Pil>
                                    <span className={styles.subKecil}>
                                      {rekom.dokter.name} · {tanggalPendek(rekom.tanggalSubmit)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className={styles.redup}>Belum ada hasil</span>
                            )}
                          </td>
                          <td>{induksi ? <BadgeStatus nilai={induksi.status} /> : <span className={styles.redup}>-</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className={styles.subKecil} style={{ padding: '10px 0' }}>
              {riwayatTampil.length} dari {history.riwayat.length} jadwal MCU
            </div>
          </Panel>
        </>
      ) : null}

      {bolehLihatDurasi ? (
        <>
          <div className={styles.statGrid} style={{ marginTop: 18 }}>
            <KartuStat ikon={<FileText size={18} />} nilai={hari(rataRata.surat)} label="Rata-rata daftar → surat" warna="navy" />
            <KartuStat ikon={<Timer size={18} />} nilai={hari(rataRata.upload)} label="Pelaksanaan → upload" warna="biru" />
            <KartuStat ikon={<Hourglass size={18} />} nilai={hari(rataRata.rekom)} label="Upload → rekomendasi" warna="kuning" />
            <KartuStat ikon={<Users size={18} />} nilai={hari(rataRata.karyawan)} label="Rekomendasi → karyawan" warna="hijau" />
          </div>

          <Panel
            judul={
              <>
                <Timer size={16} /> Durasi tiap tahap proses
              </>
            }
            keterangan="50 kasus terakhir, dalam hari. Bar merah = lebih lama dari 5 hari."
            aksi={
              <>
                <select className={styles.select} value={filterBulan} onChange={(event) => {
                  setFilterBulan(event.target.value);
                  setHalamanDurasi(1);
                }}>
                  <option value="">Semua Bulan</option>
                  {Array.from({ length: 12 }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {new Intl.DateTimeFormat('id-ID', { month: 'long' }).format(new Date(2026, index, 1))}
                    </option>
                  ))}
                </select>
                <select className={styles.select} value={filterTahun} onChange={(event) => {
                  setFilterTahun(event.target.value);
                  setHalamanDurasi(1);
                }}>
                  <option value="">Semua Tahun</option>
                  {tahunTersedia.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </>
            }
          >
            <div className={styles.filterBar}>
              <KotakCari
                nilai={cariDurasi}
                onGanti={(nilai) => {
                  setCariDurasi(nilai);
                  setHalamanDurasi(1);
                }}
                placeholder="Cari nama atau NIK..." />
            </div>

            {durasiTampil.length === 0 ? (
              <Kosong judul="Belum ada data durasi" keterangan="Data akan muncul setelah ada hasil MCU yang diproses." />
            ) : (
              <>
                <div className={styles.tableWrap}>
                  <table className={`${styles.table} ${styles.tabelDurasi}`}>
                    <thead>
                      <tr>
                        <th>Karyawan</th>
                        <th>Tanggal MCU</th>
                        <th>Daftar → Surat</th>
                        <th>MCU → Upload</th>
                        <th>Upload → Rekom</th>
                        <th>Rekom → Karyawan</th>
                        <th>Siklus FU</th>
                        <th>Status Akhir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {durasiHalaman.map((item) => (
                        <tr key={item.jadwalId}>
                          <td>
                            <KaryawanSel nama={item.karyawan.nama} sub={item.departemen} karyawanId={item.karyawan.id} />
                          </td>
                          <td>{tanggalPendek(item.tanggalMcu)}</td>
                          <td>
                            <BarDurasi hari={item.pendaftaranKeSurat} />
                          </td>
                          <td>
                            <BarDurasi hari={item.pelaksanaanKeUpload} />
                          </td>
                          <td>
                            <BarDurasi hari={item.uploadKeRekomendasi} />
                          </td>
                          <td>
                            <BarDurasi hari={item.rekomendasiKeKaryawan} />
                          </td>
                          <td>
                            {item.jumlahSiklus > 1 ? <Pil warna="ungu">{item.jumlahSiklus - 1}× FU</Pil> : null}
                            {item.totalSiklusFu !== null ? (
                              <span className={item.jumlahSiklus > 1 ? styles.subKecil : undefined}>{item.totalSiklusFu} hari</span>
                            ) : item.jumlahSiklus > 1 ? null : (
                              <span className={styles.redup}>–</span>
                            )}
                          </td>
                          <td>
                            {item.statusAkhir ? (
                              <Pil warna={warnaRekomendasi(item.statusAkhir)}>
                                {item.statusAkhir === 'FOLLOW_UP' ? 'Follow Up' : labelStatus(item.statusAkhir)}
                              </Pil>
                            ) : (
                              <span className={styles.redup}>–</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginasiMcu
                  halaman={halamanDurasi}
                  total={durasiTampil.length}
                  ukuran={UKURAN_DURASI}
                  satuan="kasus"
                  onGanti={setHalamanDurasi}
                />
              </>
            )}
          </Panel>
        </>
      ) : null}
    </>
  );
}

/** Bar durasi: panjang sebanding jumlah hari (maks 10), merah bila lebih dari 5 hari. */
function BarDurasi({ hari }: { hari: number | null }) {
  // Nilai negatif berarti tanggal tahapan tidak urut (data lama) - tidak ditampilkan sebagai durasi.
  if (hari === null || hari < 0) return <span className={styles.redup}>–</span>;
  const lebar = Math.min(100, Math.max(6, (hari / 10) * 100));
  const lama = hari > 5;
  return (
    <span className={styles.durasi}>
      <span>
        <i style={{ width: `${lebar}%`, background: lama ? '#dc2f26' : '#4a5768' }} />
      </span>
      <b style={{ color: lama ? '#a8231b' : '#1d2734', fontSize: 12.5 }}>{hari} hr</b>
    </span>
  );
}
