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
import { Kosong, Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import { PaginationBar, hitungTotalHalaman } from '@/components/pagination/pagination-bar';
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
const WARNA: Record<TingkatMasa, { latar: string; teks: string; baris?: string }> = {
  expired: { latar: '#7f1d1d', teks: '#ffffff', baris: '#fbe9e9' },
  merah: { latar: '#dc2626', teks: '#ffffff', baris: '#fdf1f1' },
  kuning: { latar: '#facc15', teks: '#3f2d00', baris: '#fefbe8' },
  biru: { latar: '#2563eb', teks: '#ffffff', baris: '#eff5ff' },
  aman: { latar: '#e7f6ee', teks: '#0b7a4b' },
  kosong: { latar: '#eef1f5', teks: '#4a5768' },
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
  if (tingkat === 'expired') return `Expired ${Math.abs(sisa)} hari lalu`;
  if (sisa === 0) return 'Expired hari ini';
  return `${sisa} hari lagi`;
}

export function DatabaseKaryawanMcu({
  departemen,
  pilihDepartemen,
  bolehUbahHp,
  onJadwalkan,
  segarkan,
}: {
  departemen: Departemen[];
  /** HC boleh menyaring departemen; Admin Dept otomatis departemennya (dari server). */
  pilihDepartemen: boolean;
  bolehUbahHp: boolean;
  onJadwalkan: (karyawan: Karyawan) => void;
  /** Ubah nilainya untuk memuat ulang (mis. setelah jadwal baru dibuat). */
  segarkan: number;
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
    <Panel
      judul="Database Karyawan"
      keterangan={`${total} karyawan aktif, diurutkan dari masa berlaku MCU yang paling dekat habis. Klik Jadwalkan untuk langsung membuat jadwal MCU.`}
    >
      <div className={styles.filterBar}>
        <input
          className={styles.input}
          style={{ maxWidth: 240 }}
          placeholder="Cari nama atau NIK karyawan..."
          value={cari}
          onChange={(event) => {
            setCari(event.target.value);
            setHalaman(1);
          }}
        />

        {pilihDepartemen ? (
          <select
            className={styles.select}
            style={{ maxWidth: 200 }}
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

        <select
          className={styles.select}
          style={{ maxWidth: 220 }}
          value={filterMasa}
          onChange={(event) => {
            setFilterMasa(event.target.value);
            setHalaman(1);
          }}
        >
          <option value="">Semua masa berlaku</option>
          <option value="expired">Sudah expired</option>
          <option value="1">Expired ≤ 1 bulan</option>
          <option value="2">Expired ≤ 2 bulan</option>
          <option value="3">Expired ≤ 3 bulan</option>
        </select>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 12, margin: '4px 0 12px', justifyContent: 'center' }}>
        {(
          [
            ['biru', '≤ 3 bulan'],
            ['kuning', '≤ 2 bulan'],
            ['merah', '≤ 1 bulan'],
            ['expired', 'Expired'],
          ] as const
        ).map(([tingkat, teks]) => (
          <span key={tingkat} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                background: WARNA[tingkat].latar,
                display: 'inline-block',
              }}
            />
            {teks}
          </span>
        ))}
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
                <th>Expired MCU</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item, index) => {
                const tingkat = tingkatMasaMcu(item.tanggalMcuExpired);
                const warna = WARNA[tingkat];
                return (
                  <tr key={item.id} style={warna.baris ? { background: warna.baris } : undefined}>
                    <td>{(halaman - 1) * UKURAN_HALAMAN + index + 1}</td>
                    <td>
                      <div className={styles.tableNama}>
                        <strong>{item.nama}</strong>
                        <span>NIK {item.nik}</span>
                      </div>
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
                            className={`${styles.tombol} ${styles.tombolKecil}`}
                            onClick={() => void simpanHp(item)}
                            disabled={menyimpanHp}
                            title="Simpan nomor HP"
                          >
                            <Check size={12} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                            onClick={() => setEditHpId(null)}
                            disabled={menyimpanHp}
                            title="Batal"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'center' }}>
                          <span>{item.noTelepon || '-'}</span>
                          {bolehUbahHp ? (
                            <button
                              type="button"
                              className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                              onClick={() => mulaiEditHp(item)}
                              title="Ubah nomor HP"
                            >
                              <Pencil size={12} />
                            </button>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td>{item.tanggalMcuTerakhir ? formatTanggal(item.tanggalMcuTerakhir) : '-'}</td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span
                          style={{
                            background: warna.latar,
                            color: warna.teks,
                            borderRadius: 999,
                            padding: '2px 10px',
                            fontSize: 12,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {tingkat === 'expired'
                            ? 'Expired'
                            : item.tanggalMcuExpired
                              ? formatTanggal(item.tanggalMcuExpired)
                              : 'Belum ada'}
                        </span>
                        <span style={{ fontSize: 11, color: tingkat === 'expired' ? '#7f1d1d' : '#4a5768' }}>
                          {tingkat === 'expired' && item.tanggalMcuExpired
                            ? `${formatTanggal(item.tanggalMcuExpired)} · `
                            : ''}
                          {keteranganMasa(item, tingkat)}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className={styles.rowAksi} style={{ justifyContent: 'center' }}>
                        <button
                          type="button"
                          className={`${styles.tombol} ${styles.tombolKecil}`}
                          onClick={() => onJadwalkan(item)}
                        >
                          <CalendarPlus size={12} />
                          Jadwalkan
                        </button>
                        <Link
                          href={`/hc/mcu/riwayat?karyawan=${item.id}`}
                          className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                          title="Riwayat MCU karyawan"
                        >
                          <History size={12} />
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

      <PaginationBar
        halaman={halaman}
        totalHalaman={hitungTotalHalaman(total, UKURAN_HALAMAN)}
        onGanti={setHalaman}
      />
    </Panel>
  );
}
