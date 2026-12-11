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

const UKURAN_HALAMAN = 10;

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
  const [jumlah, setJumlah] = useState<{ semua: number; b3: number; b2: number; b1: number; expired: number } | null>(
    null,
  );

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
      // Jumlah per filter masa berlaku (untuk tombol pilihan), mengikuti cari & departemen.
      const hitung = (masa?: string) => {
        const p = new URLSearchParams(parameter);
        p.delete('masaMcu');
        if (masa) p.set('masaMcu', masa);
        p.set('halaman', '1');
        p.set('ukuranHalaman', '1');
        return mcuApi.ambil<HasilHalaman<Karyawan>>(`/karyawan?${p.toString()}`).then((h) => h.total);
      };
      void Promise.all([hitung(), hitung('3'), hitung('2'), hitung('1'), hitung('expired')])
        .then(([semua, b3, b2, b1, expired]) => setJumlah({ semua, b3, b2, b1, expired }))
        .catch(() => setJumlah(null));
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

  useEffect(() => {
    if (jumlah && onJumlahPerlu && !cari.trim() && !filterDept) onJumlahPerlu(jumlah.b3 + jumlah.expired);
  }, [jumlah, onJumlahPerlu, cari, filterDept]);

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

  return (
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
            { nilai: '', label: 'Semua', jumlah: jumlah?.semua },
            { nilai: '3', label: '≤ 3 bln', jumlah: jumlah?.b3, warna: 'biru' },
            { nilai: '2', label: '≤ 2 bln', jumlah: jumlah?.b2, warna: 'kuning' },
            { nilai: '1', label: '≤ 1 bln', jumlah: jumlah?.b1, warna: 'merah' },
            { nilai: 'expired', label: 'Expired', jumlah: jumlah?.expired, warna: 'tua' },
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
  );
}
