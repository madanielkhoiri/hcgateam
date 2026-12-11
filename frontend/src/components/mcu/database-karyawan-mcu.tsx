'use client';

// ==================================================
// FILE: frontend/src/components/mcu/database-karyawan-mcu.tsx
// FUNGSI: Tabel Database Karyawan di halaman Jadwal MCU - Admin Dept melihat
//         karyawan departemennya (HC semua) beserta masa berlaku MCU berwarna,
//         mengubah nomor HP langsung, dan menjadwalkan MCU tanpa pindah menu.
// ==================================================

import Link from 'next/link';
import { CalendarPlus, Check, History, Pencil, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ChipFilter,
  KaryawanSel,
  Kosong,
  KotakCari,
  Memuat,
  PaginasiMcu,
  Panel,
  Pesan,
  Pil,
  barisWarna,
  tanggalPendek,
  type WarnaMcu,
} from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  mcuApi,
  type Departemen,
  type HasilHalaman,
  type Karyawan,
} from '@/lib/mcu-api';
import styles from '@/app/hc/mcu/mcu.module.css';

// 5 baris per halaman supaya ringkasan + tabel muat satu layar.
const UKURAN_HALAMAN = 5;

/** Baris ringkasan masa berlaku MCU per departemen (endpoint /karyawan/ringkasan-masa). */
type RingkasanMasa = {
  departemenId: number;
  namaDepartemen: string;
  total: number;
  expired: number;
  merah: number;
  kuning: number;
  biru: number;
  aman: number;
  kosong: number;
};

type KunciMasa = 'biru' | 'kuning' | 'merah' | 'expired' | 'aman' | 'kosong';

/** Kolom ringkasan, berurutan dari yang paling jauh ke yang sudah lewat. */
const KOLOM_MASA: Array<{ kunci: KunciMasa; label: string; warna: WarnaMcu }> = [
  { kunci: 'biru', label: 'Sisa 2–3 bln', warna: 'biru' },
  { kunci: 'kuning', label: 'Sisa 1–2 bln', warna: 'kuning' },
  { kunci: 'merah', label: 'Sisa ≤ 1 bln', warna: 'merah' },
  { kunci: 'expired', label: 'Expired', warna: 'tua' },
  { kunci: 'aman', label: 'Aman', warna: 'hijau' },
  { kunci: 'kosong', label: 'Belum ada data', warna: 'abu' },
];

type TingkatMasa = 'expired' | 'merah' | 'kuning' | 'biru' | 'aman' | 'kosong';

/** Warna masa berlaku MCU: biru ≤3 bulan, kuning ≤2, merah ≤1, merah tua bila sudah expired. */
const WARNA_TINGKAT: Record<TingkatMasa, WarnaMcu | null> = {
  expired: 'tua',
  merah: 'merah',
  kuning: 'kuning',
  biru: 'biru',
  aman: null,
  kosong: null,
};

function tambahBulan(tanggal: Date, bulan: number) {
  const hasil = new Date(tanggal);
  const hari = hasil.getDate();
  hasil.setDate(1);
  hasil.setMonth(hasil.getMonth() + bulan);
  const akhir = new Date(hasil.getFullYear(), hasil.getMonth() + 1, 0).getDate();
  hasil.setDate(Math.min(hari, akhir));
  return hasil;
}

/** Tingkat masa berlaku dari tanggal expired MCU (dibanding hari ini). */
export function tingkatMasaMcu(tanggalExpired: string | null): TingkatMasa {
  if (!tanggalExpired) return 'kosong';
  const hariIni = new Date();
  hariIni.setHours(0, 0, 0, 0);
  const [tahun, bulan, tanggal] = tanggalExpired.slice(0, 10).split('-').map(Number);
  const expired = new Date(tahun, bulan - 1, tanggal);
  if (expired < hariIni) return 'expired';
  if (expired <= tambahBulan(hariIni, 1)) return 'merah';
  if (expired <= tambahBulan(hariIni, 2)) return 'kuning';
  if (expired <= tambahBulan(hariIni, 3)) return 'biru';
  return 'aman';
}

function keteranganMasa(item: Karyawan, tingkat: TingkatMasa) {
  if (tingkat === 'kosong') return 'Belum ada data MCU';
  const sisa = item.sisaHariExpired ?? 0;
  if (tingkat === 'expired') return `${Math.abs(sisa)} hari lalu`;
  if (sisa === 0) return 'Expired hari ini';
  return `${sisa} hari lagi`;
}

export function DatabaseKaryawanMcu({
  departemen,
  pilihDepartemen,
  bolehUbahHp,
  onJadwalkan,
  segarkan,
  onJumlahPerlu,
}: {
  departemen: Departemen[];
  /** HC boleh menyaring departemen; Admin Dept otomatis departemennya (dari server). */
  pilihDepartemen: boolean;
  bolehUbahHp: boolean;
  onJadwalkan: (karyawan: Karyawan) => void;
  /** Ubah nilainya untuk memuat ulang (mis. setelah jadwal baru dibuat). */
  segarkan: number;
  /** Dipanggil dengan jumlah karyawan expired + expired ≤ 3 bulan (kartu "Perlu dijadwalkan"). */
  onJumlahPerlu?: (jumlah: number) => void;
}) {
  const [data, setData] = useState<Karyawan[]>([]);
  const [total, setTotal] = useState(0);
  const [halaman, setHalaman] = useState(1);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const [cari, setCari] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterMasa, setFilterMasa] = useState('');
  const [ringkasan, setRingkasan] = useState<RingkasanMasa[] | null>(null);

  const [editHpId, setEditHpId] = useState<number | null>(null);
  const [inputHp, setInputHp] = useState('');
  const [menyimpanHp, setMenyimpanHp] = useState(false);

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);
    try {
      const parameter = new URLSearchParams({
        statusKerja: 'AKTIF',
        urut: 'expired',
        halaman: String(halaman),
        ukuranHalaman: String(UKURAN_HALAMAN),
      });
      if (cari.trim()) parameter.set('cari', cari.trim());
      if (filterDept) parameter.set('departemenId', filterDept);
      if (filterMasa) parameter.set('masaMcu', filterMasa);
      const hasil = await mcuApi.ambil<HasilHalaman<Karyawan>>(`/karyawan?${parameter.toString()}`);
      setData(hasil.data);
      setTotal(hasil.total);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [cari, filterDept, filterMasa, halaman]);

  useEffect(() => {
    void muat();
  }, [muat, segarkan]);

  // Ringkasan per departemen: dimuat ulang tiap ada jadwal baru (segarkan).
  useEffect(() => {
    let aktif = true;
    mcuApi
      .ambil<RingkasanMasa[]>('/karyawan/ringkasan-masa')
      .then((hasil) => {
        if (!aktif) return;
        setRingkasan(hasil);
        onJumlahPerlu?.(hasil.reduce((n, r) => n + r.biru + r.kuning + r.merah + r.expired, 0));
      })
      .catch(() => aktif && setRingkasan(null));
    return () => {
      aktif = false;
    };
  }, [segarkan, onJumlahPerlu]);

  // Jumlah tombol pilihan mengikuti departemen yang dipilih.
  const ringkasanDept = (ringkasan ?? []).filter((r) => !filterDept || String(r.departemenId) === filterDept);
  const jumlahMasa = (kunci: KunciMasa | 'total') =>
    ringkasan ? ringkasanDept.reduce((n, r) => n + r[kunci], 0) : undefined;

  function pilihSel(departemenId: number | null, masa: string) {
    if (pilihDepartemen) setFilterDept(departemenId === null ? '' : String(departemenId));
    setFilterMasa(masa);
    setCari('');
    setHalaman(1);
  }

  function mulaiEditHp(item: Karyawan) {
    setEditHpId(item.id);
    setInputHp(item.noTelepon ?? '');
    setSukses(null);
    setGalat(null);
  }

  async function simpanHp(item: Karyawan) {
    setMenyimpanHp(true);
    setGalat(null);
    try {
      await mcuApi.ubah(`/karyawan/${item.id}/no-telepon`, { noTelepon: inputHp.trim() });
      setData((lama) =>
        lama.map((baris) => (baris.id === item.id ? { ...baris, noTelepon: inputHp.trim() || null } : baris)),
      );
      setEditHpId(null);
      setSukses(`Nomor HP ${item.nama} diperbarui di Database Karyawan.`);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMenyimpanHp(false);
    }
  }

  const totalSemua = (kunci: KunciMasa | 'total') => (ringkasan ?? []).reduce((n, r) => n + r[kunci], 0);

  const selAngka = (departemenId: number | null, kunci: KunciMasa, nilai: number, warna: WarnaMcu) => {
    const aktif =
      filterMasa === kunci && (departemenId === null ? !filterDept : filterDept === String(departemenId));
    return (
      <button
        type="button"
        className={`${styles.kotakAngka} ${styles[`kotakAngka_${warna}`]} ${nilai === 0 ? styles.kotakAngkaNol : ''} ${aktif ? styles.kotakAngkaAktif : ''}`}
        onClick={() => pilihSel(departemenId, kunci)}
        title="Tampilkan karyawan ini di tabel bawah"
      >
        {nilai}
      </button>
    );
  };

  return (
    <>
    {ringkasan && ringkasan.length > 0 ? (
      <Panel judul="Ringkasan masa berlaku MCU" keterangan="Klik angka untuk menampilkan karyawannya di tabel bawah.">
        <div className={styles.tableWrap}>
          <table className={`${styles.table} ${styles.tabelRingkasan}`}>
            <thead>
              <tr>
                <th>Departemen</th>
                <th>Karyawan</th>
                {KOLOM_MASA.map((kolom) => (
                  <th key={kolom.kunci}>{kolom.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ringkasan.map((r) => (
                <tr key={r.departemenId}>
                  <td>
                    {pilihDepartemen ? (
                      <button
                        type="button"
                        className={styles.namaDeptRingkas}
                        onClick={() => pilihSel(r.departemenId, '')}
                        title="Tampilkan semua karyawan departemen ini"
                      >
                        {r.namaDepartemen}
                      </button>
                    ) : (
                      <b>{r.namaDepartemen}</b>
                    )}
                  </td>
                  <td>
                    <b>{r.total}</b>
                  </td>
                  {KOLOM_MASA.map((kolom) => (
                    <td key={kolom.kunci}>{selAngka(r.departemenId, kolom.kunci, r[kolom.kunci], kolom.warna)}</td>
                  ))}
                </tr>
              ))}
              {ringkasan.length > 1 ? (
                <tr className={styles.barisTotal}>
                  <td>Total</td>
                  <td>
                    <b>{totalSemua('total')}</b>
                  </td>
                  {KOLOM_MASA.map((kolom) => (
                    <td key={kolom.kunci}>{selAngka(null, kolom.kunci, totalSemua(kolom.kunci), kolom.warna)}</td>
                  ))}
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Panel>
    ) : null}
    <Panel>
      <div className={styles.filterBar}>
        <KotakCari
          nilai={cari}
          onGanti={(nilai) => {
            setCari(nilai);
            setHalaman(1);
          }}
          placeholder="Cari nama atau NIK…"
        />

        {pilihDepartemen ? (
          <select
            className={styles.select}
            value={filterDept}
            onChange={(event) => {
              setFilterDept(event.target.value);
              setHalaman(1);
            }}
          >
            <option value="">Semua Departemen</option>
            {departemen.map((item) => (
              <option key={item.id} value={item.id}>
                {item.namaDepartemen}
              </option>
            ))}
          </select>
        ) : null}

        <ChipFilter
          nilai={filterMasa}
          onGanti={(nilai) => {
            setFilterMasa(nilai);
            setHalaman(1);
          }}
          opsi={[
            { nilai: '', label: 'Semua', jumlah: jumlahMasa('total') },
            ...KOLOM_MASA.map((kolom) => ({
              nilai: kolom.kunci,
              label: kolom.label,
              jumlah: jumlahMasa(kolom.kunci),
              warna: kolom.warna,
            })),
          ]}
        />
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      {memuat ? (
        <Memuat />
      ) : data.length === 0 ? (
        <Kosong judul="Tidak ada karyawan" keterangan="Tidak ada karyawan aktif yang cocok dengan filter." />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>No</th>
                <th>Karyawan</th>
                <th>Departemen</th>
                <th>No. HP / WA</th>
                <th>MCU Terakhir</th>
                <th>Masa Berlaku</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item, index) => {
                const tingkat = tingkatMasaMcu(item.tanggalMcuExpired);
                const warna = WARNA_TINGKAT[tingkat];
                return (
                  <tr key={item.id} {...barisWarna(warna)}>
                    <td>{(halaman - 1) * UKURAN_HALAMAN + index + 1}</td>
                    <td>
                      <KaryawanSel nama={item.nama} sub={`NIK ${item.nik}`} />
                    </td>
                    <td>{item.departemen?.namaDepartemen ?? '-'}</td>
                    <td>
                      {editHpId === item.id ? (
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'center', alignItems: 'center' }}>
                          <input
                            className={styles.input}
                            style={{ maxWidth: 150 }}
                            value={inputHp}
                            inputMode="tel"
                            maxLength={30}
                            placeholder="08xxxxxxxxxx"
                            autoFocus
                            onChange={(event) => setInputHp(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') void simpanHp(item);
                              if (event.key === 'Escape') setEditHpId(null);
                            }}
                          />
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolIkon}`}
                            onClick={() => void simpanHp(item)}
                            disabled={menyimpanHp}
                            title="Simpan nomor HP"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                            onClick={() => setEditHpId(null)}
                            disabled={menyimpanHp}
                            title="Batal"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'center' }}>
                          {item.noTelepon ? <span>{item.noTelepon}</span> : <span className={styles.redup}>Belum diisi</span>}
                          {bolehUbahHp ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                              onClick={() => mulaiEditHp(item)}
                              title="Ubah nomor HP"
                              aria-label="Ubah nomor HP"
                            >
                              <Pencil size={14} />
                            </button>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td>{item.tanggalMcuTerakhir ? tanggalPendek(item.tanggalMcuTerakhir) : <span className={styles.redup}>–</span>}</td>
                    <td>
                      <Pil warna={warna ?? (tingkat === 'aman' ? 'hijau' : 'abu')}>
                        {tingkat === 'expired'
                          ? 'Expired'
                          : item.tanggalMcuExpired
                            ? tanggalPendek(item.tanggalMcuExpired)
                            : 'Belum ada'}
                      </Pil>
                      <span
                        className={styles.subKecil}
                        title={item.tanggalMcuExpired ? `Expired ${formatTanggal(item.tanggalMcuExpired)}` : undefined}
                      >
                        {keteranganMasa(item, tingkat)}
                      </span>
                    </td>
                    <td>
                      <div className={styles.rowAksi}>
                        <button
                          type="button"
                          className={`${styles.tombol} ${styles.tombolKecil}`}
                          onClick={() => onJadwalkan(item)}
                        >
                          <CalendarPlus size={14} />
                          Jadwalkan
                        </button>
                        <Link
                          href={`/hc/mcu/riwayat?karyawan=${item.id}`}
                          className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                          title="Riwayat MCU karyawan"
                          aria-label="Riwayat MCU karyawan"
                        >
                          <History size={14} />
                        </Link>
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
        total={total}
        ukuran={UKURAN_HALAMAN}
        satuan="karyawan"
        onGanti={setHalaman}
      />
    </Panel>
    </>
  );
}
