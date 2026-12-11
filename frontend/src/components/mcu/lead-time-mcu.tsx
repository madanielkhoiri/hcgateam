'use client';

// ==================================================
// FILE: frontend/src/components/mcu/lead-time-mcu.tsx
// FUNGSI: Grafik Lead Time MCU di halaman Monitoring (HC & Admin) - per bulan,
//         tanggal MCU dibanding expired MCU karyawan saat dijadwalkan:
//         biru <= H-7 (tepat waktu), kuning H-6 s/d hari H, merah >= H+1 (terlambat).
//         Target: semua biru. Klik bagian bar untuk melihat daftar karyawannya.
// ==================================================

import { Timer, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  KaryawanSel,
  KodeMcu,
  Kosong,
  Memuat,
  Panel,
  Pesan,
  Pil,
  barisWarna,
  tanggalPendek,
  type WarnaMcu,
} from '@/components/mcu/mcu-ui';
import { mcuApi } from '@/lib/mcu-api';
import styles from '@/app/hc/mcu/mcu.module.css';

type Kategori = 'biru' | 'kuning' | 'merah';

type DataLeadTime = {
  bulan: Array<{ bulan: string; biru: number; kuning: number; merah: number; tanpaAcuan: number }>;
  daftar: Array<{
    jadwalId: number;
    kodeMcu: string | null;
    bulan: string;
    karyawan: { id: number; nik: string; nama: string };
    departemen: string;
    tanggalMcu: string;
    tanggalExpired: string;
    selisihHari: number;
    kategori: Kategori;
  }>;
};

const KATEGORI: Array<{ kunci: Kategori; label: string; warna: WarnaMcu; latar: string }> = [
  { kunci: 'biru', label: 'MCU ≤ H-7 (tepat waktu)', warna: 'biru', latar: '#2f6fe4' },
  { kunci: 'kuning', label: 'H-6 s/d hari H', warna: 'kuning', latar: '#e3b008' },
  { kunci: 'merah', label: '≥ H+1 (lewat expired)', warna: 'merah', latar: '#dc2f26' },
];

const LABEL_KATEGORI: Record<Kategori, string> = { biru: 'Tepat waktu', kuning: 'Mepet', merah: 'Terlambat' };

/** YYYY-MM dari tanggal lokal, bergeser N bulan. */
function bulanIni(geser: number) {
  const kini = new Date();
  const d = new Date(kini.getFullYear(), kini.getMonth() + geser, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function labelBulan(kunci: string) {
  const [tahun, bulan] = kunci.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { month: 'short', year: 'numeric' }).format(new Date(tahun, bulan - 1, 1));
}

function labelSelisih(hari: number) {
  if (hari === 0) return 'Hari H';
  return hari < 0 ? `H-${-hari}` : `H+${hari}`;
}

export function LeadTimeMcu() {
  const [dari, setDari] = useState(() => bulanIni(-5));
  const [sampai, setSampai] = useState(() => bulanIni(2));
  const [data, setData] = useState<DataLeadTime | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  // Pilihan bagian bar: bulan null = semua bulan.
  const [pilihan, setPilihan] = useState<{ bulan: string | null; kategori: Kategori } | null>(null);

  useEffect(() => {
    let aktif = true;
    const parameter = new URLSearchParams();
    if (dari) parameter.set('dari', dari);
    if (sampai) parameter.set('sampai', sampai);
    mcuApi
      .ambil<DataLeadTime>(`/pantauan/lead-time?${parameter.toString()}`)
      .then((hasil) => {
        if (!aktif) return;
        setData(hasil);
        setGalat(null);
        // Bawaan: langsung tampilkan yang terlambat (target sistem: tidak ada merah).
        setPilihan(hasil.daftar.some((d) => d.kategori === 'merah') ? { bulan: null, kategori: 'merah' } : null);
      })
      .catch((error: Error) => aktif && setGalat(error.message));
    return () => {
      aktif = false;
    };
  }, [dari, sampai]);

  const total = useMemo(() => {
    const t = { biru: 0, kuning: 0, merah: 0, tanpaAcuan: 0 };
    for (const b of data?.bulan ?? []) {
      t.biru += b.biru;
      t.kuning += b.kuning;
      t.merah += b.merah;
      t.tanpaAcuan += b.tanpaAcuan;
    }
    return t;
  }, [data]);

  const jumlahDinilai = total.biru + total.kuning + total.merah;
  const persenTepat = jumlahDinilai ? Math.round((total.biru / jumlahDinilai) * 100) : null;
  const maks = Math.max(1, ...(data?.bulan ?? []).map((b) => b.biru + b.kuning + b.merah));

  const daftarPilihan = pilihan
    ? (data?.daftar ?? []).filter(
        (d) => d.kategori === pilihan.kategori && (pilihan.bulan === null || d.bulan === pilihan.bulan),
      )
    : [];

  return (
    <Panel
      judul={
        <>
          <Timer size={16} /> Lead Time MCU terhadap Expired
        </>
      }
      keterangan="Tanggal MCU dibanding tanggal expired MCU karyawan (MCU Berkala). Target: semua biru, tidak ada merah."
      aksi={
        <div className={styles.rentangBulan}>
          <label>
            <span>Dari</span>
            <input
              type="month"
              className={styles.input}
              value={dari}
              onChange={(event) => setDari(event.target.value)}
            />
          </label>
          <label>
            <span>Sampai</span>
            <input
              type="month"
              className={styles.input}
              value={sampai}
              onChange={(event) => setSampai(event.target.value)}
            />
          </label>
        </div>
      }
    >
      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      {!data && !galat ? (
        <Memuat />
      ) : data ? (
        <>
          <div className={styles.ltRingkas}>
            <div className={styles.ltPersen}>
              <strong style={{ color: persenTepat === 100 ? '#0f8f5f' : persenTepat === null ? '#4a5768' : '#1d2734' }}>
                {persenTepat === null ? '–' : `${persenTepat}%`}
              </strong>
              <span>tepat waktu (≤ H-7)</span>
            </div>
            {KATEGORI.map((k) => (
              <button
                key={k.kunci}
                type="button"
                className={`${styles.ltLegenda} ${pilihan?.kategori === k.kunci && pilihan.bulan === null ? styles.ltLegendaAktif : ''}`}
                onClick={() => setPilihan({ bulan: null, kategori: k.kunci })}
                title="Tampilkan daftar karyawannya"
              >
                <i style={{ background: k.latar }} />
                {k.label}
                <b>{total[k.kunci]}</b>
              </button>
            ))}
          </div>

          <div className={styles.ltGrafik}>
            {data.bulan.map((b) => {
              const jumlah = b.biru + b.kuning + b.merah;
              return (
                <div key={b.bulan} className={styles.ltBaris}>
                  <span className={styles.ltBulan}>{labelBulan(b.bulan)}</span>
                  <div className={styles.ltTrek}>
                    {jumlah === 0 ? (
                      <span className={styles.ltKosong}>Belum ada MCU</span>
                    ) : (
                      KATEGORI.map((k) =>
                        b[k.kunci] > 0 ? (
                          <button
                            key={k.kunci}
                            type="button"
                            className={`${styles.ltSegmen} ${pilihan?.bulan === b.bulan && pilihan.kategori === k.kunci ? styles.ltSegmenAktif : ''}`}
                            style={{ width: `${(b[k.kunci] / maks) * 100}%`, background: k.latar }}
                            onClick={() => setPilihan({ bulan: b.bulan, kategori: k.kunci })}
                            title={`${labelBulan(b.bulan)} · ${k.label}: ${b[k.kunci]} karyawan`}
                          >
                            {b[k.kunci]}
                          </button>
                        ) : null,
                      )
                    )}
                  </div>
                  <span className={styles.ltTotal}>
                    {jumlah}
                    {b.tanpaAcuan ? <small title="Jadwal tanpa data expired sebelumnya">+{b.tanpaAcuan}</small> : null}
                  </span>
                </div>
              );
            })}
          </div>

          {total.tanpaAcuan ? (
            <p className={styles.subKecil} style={{ margin: '4px 0 10px' }}>
              +{total.tanpaAcuan} jadwal tidak dinilai karena belum ada data expired MCU sebelumnya (mis. MCU pertama).
            </p>
          ) : null}

          {pilihan ? (
            <div className={styles.ltDaftar}>
              <div className={styles.ltDaftarHead}>
                <strong>
                  {LABEL_KATEGORI[pilihan.kategori]}
                  {pilihan.bulan ? ` · ${labelBulan(pilihan.bulan)}` : ' · semua bulan'} ({daftarPilihan.length})
                </strong>
                <button
                  type="button"
                  className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                  onClick={() => setPilihan(null)}
                  title="Tutup daftar"
                  aria-label="Tutup daftar"
                >
                  <X size={14} />
                </button>
              </div>
              {daftarPilihan.length === 0 ? (
                <Kosong judul="Tidak ada karyawan" keterangan="Tidak ada jadwal MCU pada bagian ini." />
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Karyawan</th>
                        <th>Departemen</th>
                        <th>Kode MCU</th>
                        <th>Tanggal MCU</th>
                        <th>Expired</th>
                        <th>Lead Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {daftarPilihan.map((d) => (
                        <tr key={d.jadwalId} {...barisWarna(d.kategori === 'biru' ? null : d.kategori)}>
                          <td>
                            <KaryawanSel nama={d.karyawan.nama} sub={`NIK ${d.karyawan.nik}`} karyawanId={d.karyawan.id} />
                          </td>
                          <td>{d.departemen}</td>
                          <td>
                            <KodeMcu kode={d.kodeMcu} />
                          </td>
                          <td>{tanggalPendek(d.tanggalMcu)}</td>
                          <td>{tanggalPendek(d.tanggalExpired)}</td>
                          <td>
                            <Pil warna={d.kategori}>{labelSelisih(d.selisihHari)}</Pil>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </>
      ) : null}
    </Panel>
  );
}
