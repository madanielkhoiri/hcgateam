'use client';

// ==================================================
// Lonceng notifikasi generik untuk header ModuleShell.
// Daftar notifikasi disiapkan oleh layout modul (mis. Deklarasi Dinas);
// komponen ini hanya menampilkan, menghitung yang belum dibaca, dan
// menyimpan waktu "terakhir dibaca" per akun di localStorage.
// ==================================================

import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import styles from './notification-bell.module.css';

export type NadaNotifikasi = 'merah' | 'kuning' | 'hijau' | 'biru' | 'ungu';

export type ItemNotifikasi = {
  id: string;
  judul: string;
  isi?: string;
  /** ISO string waktu kejadian. */
  waktu: string;
  nada: NadaNotifikasi;
  href?: string;
};

type Props = {
  items: ItemNotifikasi[];
  /** Kunci localStorage untuk menyimpan waktu terakhir dibaca. */
  kunciPenyimpanan: string;
  kosong?: string;
};

function waktuRelatif(iso: string) {
  const selisih = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(selisih)) return '';
  const menit = Math.floor(selisih / 60000);
  if (menit < 1) return 'Baru saja';
  if (menit < 60) return `${menit} menit lalu`;
  const jam = Math.floor(menit / 60);
  if (jam < 24) return `${jam} jam lalu`;
  const hari = Math.floor(jam / 24);
  if (hari === 1) return 'Kemarin';
  return `${hari} hari lalu`;
}

export function NotificationBell({ items, kunciPenyimpanan, kosong = 'Belum ada notifikasi.' }: Props) {
  const [terbuka, setTerbuka] = useState(false);
  const [dibacaSampai, setDibacaSampai] = useState<number | null>(null);
  const akar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const simpan = Number(localStorage.getItem(kunciPenyimpanan) || 0);
    // Sinkron dari penyimpanan browser saat komponen dipasang.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDibacaSampai(Number.isFinite(simpan) ? simpan : 0);
  }, [kunciPenyimpanan]);

  useEffect(() => {
    if (!terbuka) return;
    const klikLuar = (event: MouseEvent) => {
      if (akar.current && !akar.current.contains(event.target as Node)) setTerbuka(false);
    };
    const tekan = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTerbuka(false);
    };
    document.addEventListener('mousedown', klikLuar);
    document.addEventListener('keydown', tekan);
    return () => {
      document.removeEventListener('mousedown', klikLuar);
      document.removeEventListener('keydown', tekan);
    };
  }, [terbuka]);

  const urut = [...items].sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime());
  const belumDibaca = dibacaSampai === null ? 0 : urut.filter((n) => new Date(n.waktu).getTime() > dibacaSampai).length;

  const tandaiDibaca = () => {
    const sekarang = Date.now();
    localStorage.setItem(kunciPenyimpanan, String(sekarang));
    setDibacaSampai(sekarang);
  };

  return (
    <div className={styles.akar} ref={akar}>
      <button
        type="button"
        className={styles.tombol}
        onClick={() => setTerbuka((v) => !v)}
        aria-label={belumDibaca ? `Notifikasi, ${belumDibaca} belum dibaca` : 'Notifikasi'}
        aria-expanded={terbuka}
      >
        <Bell aria-hidden="true" />
        {belumDibaca > 0 && <span className={styles.titik}>{belumDibaca > 9 ? '9+' : belumDibaca}</span>}
      </button>

      {terbuka && (
        <div className={styles.panel} role="dialog" aria-label="Notifikasi">
          <div className={styles.kepala}>
            <strong>Notifikasi</strong>
            {belumDibaca > 0 && (
              <button type="button" className={styles.tandai} onClick={tandaiDibaca}>
                <CheckCheck aria-hidden="true" />
                Tandai dibaca
              </button>
            )}
          </div>
          <div className={styles.daftar}>
            {urut.length === 0 ? (
              <p className={styles.kosong}>{kosong}</p>
            ) : (
              urut.slice(0, 20).map((n) => {
                const baru = dibacaSampai !== null && new Date(n.waktu).getTime() > dibacaSampai;
                const isi = (
                  <>
                    <span className={`${styles.ikon} ${styles[n.nada]}`} aria-hidden="true" />
                    <span className={styles.teks}>
                      <strong>{n.judul}</strong>
                      {n.isi && <span>{n.isi}</span>}
                      <small>{waktuRelatif(n.waktu)}</small>
                    </span>
                    {baru && <span className={styles.baru} aria-label="Belum dibaca" />}
                  </>
                );
                return n.href ? (
                  <Link
                    key={n.id}
                    href={n.href}
                    className={styles.item}
                    onClick={() => setTerbuka(false)}
                  >
                    {isi}
                  </Link>
                ) : (
                  <div key={n.id} className={styles.item}>
                    {isi}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
