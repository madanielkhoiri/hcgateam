'use client';

// ==================================================
// FILE: frontend/src/components/mcu/mcu-ui.tsx
// FUNGSI: Komponen tampilan bersama seluruh halaman MCU
// ==================================================

import Link from 'next/link';
import { AlertCircle, CheckCircle2, ChevronDown, FileText, Info, Inbox, Loader2, Search, UploadCloud, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import styles from '@/app/hc/mcu/mcu.module.css';
import { labelStatus, nadaStatus } from '@/lib/mcu-api';

// ==================================================
// NAMA KARYAWAN -> RIWAYAT MCU LENGKAP
// ==================================================

/** Nama karyawan yang bisa diklik untuk membuka seluruh riwayat MCU-nya. */
export function NamaRiwayat({
  karyawanId,
  nama,
  aktif = true,
}: {
  karyawanId: number;
  nama: string;
  aktif?: boolean;
}) {
  if (!aktif) return <strong>{nama}</strong>;
  return (
    <Link
      href={`/hc/mcu/riwayat?karyawan=${karyawanId}`}
      title="Lihat riwayat MCU lengkap (jadwal, hasil, rekomendasi, Follow Up, induksi)"
      style={{ color: 'inherit', textDecoration: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: 3 }}
    >
      <strong>{nama}</strong>
    </Link>
  );
}

/**
 * Umur antrean di bawah tanggal, mis. "Menunggu 9 hari". Merah bila lebih
 * dari `batasLama` hari; tanggal di masa depan tampil "Jadwal N hari lagi".
 */
export function UmurAntrean({
  sejak,
  teks = 'Menunggu',
  batasLama = 3,
}: {
  sejak: string | null | undefined;
  teks?: string;
  batasLama?: number;
}) {
  if (!sejak) return null;
  const hari = Math.floor((Date.now() - new Date(sejak).getTime()) / 86_400_000);
  if (hari < 0) {
    return <span className={styles.umur}>Jadwal {-hari} hari lagi</span>;
  }
  return (
    <span className={`${styles.umur} ${hari > batasLama ? styles.umurLama : ''}`}>
      {hari === 0 ? `${teks} sejak hari ini` : `${teks} ${hari} hari`}
    </span>
  );
}

// ==================================================
// BADGE STATUS
// ==================================================

export function BadgeStatus({
  nilai,
  teks,
}: {
  nilai: string | null | undefined;
  teks?: string;
}) {
  const nada = nadaStatus(nilai);

  return (
    <span className={`${styles.badge} ${styles[nada]}`}>
      {teks ?? labelStatus(nilai)}
    </span>
  );
}

// ==================================================
// KODE MCU (INISIAL-NRP-YY, unik per tahun)
// ==================================================

export function KodeMcu({ kode }: { kode: string | null | undefined }) {
  if (!kode) return <span style={{ color: '#94a3b8' }}>-</span>;
  return (
    <span
      title="Kode MCU: inisial nama - NRP - tahun"
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 6,
        background: '#eef3fb',
        color: '#1e3a8a',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {kode}
    </span>
  );
}

// ==================================================
// PESAN
// ==================================================

export function Pesan({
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

// ==================================================
// STATUS KOSONG & MEMUAT
// ==================================================

export function Kosong({
  judul,
  keterangan,
}: {
  judul: string;
  keterangan: string;
}) {
  return (
    <div className={styles.kosong}>
      <Inbox size={30} />
      <strong>{judul}</strong>
      <p>{keterangan}</p>
    </div>
  );
}

export function Memuat({ teks = 'Memuat data...' }: { teks?: string }) {
  return <div className={styles.memuat}>{teks}</div>;
}

// ==================================================
// PANEL
// ==================================================

export function Panel({
  judul,
  keterangan,
  aksi,
  children,
}: {
  judul: string;
  keterangan?: string;
  aksi?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div>
          <h2>{judul}</h2>
          {keterangan ? <p>{keterangan}</p> : null}
        </div>
        {aksi ? <div className={styles.headActions}>{aksi}</div> : null}
      </div>

      {children}
    </section>
  );
}

// ==================================================
// DIALOG
// ==================================================

export function Dialog({
  judul,
  keterangan,
  onTutup,
  children,
  aksi,
}: {
  judul: string;
  keterangan?: string;
  onTutup: () => void;
  children: ReactNode;
  aksi?: ReactNode;
}) {
  return (
    <div
      className={styles.overlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onTutup();
        }
      }}
    >
      <div className={styles.dialog}>
        <div className={styles.dialogHead}>
          <div>
            <h3>{judul}</h3>
            {keterangan ? <p>{keterangan}</p> : null}
          </div>

          <button
            type="button"
            className={styles.dialogTutup}
            onClick={onTutup}
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        {children}

        {aksi ? <div className={styles.dialogAksi}>{aksi}</div> : null}
      </div>
    </div>
  );
}

// ==================================================
// FIELD FORM
// ==================================================

export function Field({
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

// ==================================================
// PILIH BERKAS
// Pengganti tampilan bawaan <input type="file"> ("Choose File"): kotak
// klik / seret-lepas file, menampilkan nama file & status upload.
// ==================================================

export function PilihBerkas({
  onPilih,
  multiple,
  accept = '.pdf,.jpg,.jpeg,.png,.webp',
  petunjuk = 'PDF, JPG, atau PNG',
  status,
  namaFile,
  sudahAda,
  disabled,
}: {
  onPilih: (files: File[]) => void;
  multiple?: boolean;
  accept?: string;
  petunjuk?: string;
  /** Status upload dari pemanggil (upload langsung ke server). */
  status?: 'mengunggah' | 'terupload' | null;
  /** Nama file yang dipilih (bila pemanggil menyimpannya sendiri). */
  namaFile?: string | null;
  /** Teks bila berkas lama sudah tersimpan, mis. "Sudah ada - pilih file untuk mengganti". */
  sudahAda?: string | null;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [namaTerpilih, setNamaTerpilih] = useState<string | null>(null);
  const [diseret, setDiseret] = useState(false);
  // Upload langsung (status dikirim pemanggil): nama hanya tampil selama
  // mengupload / sudah terupload, supaya form yang direset ikut kosong.
  const nama = namaFile ?? (status === undefined || status ? namaTerpilih : null);

  function terima(daftar: FileList | null) {
    const files = Array.from(daftar ?? []);
    if (!files.length) return;
    setNamaTerpilih(files.length > 1 ? `${files.length} file dipilih` : files[0].name);
    onPilih(multiple ? files : [files[0]]);
  }

  const terisi = Boolean(nama) || status === 'terupload';

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      className={`${styles.berkasPilih} ${terisi ? styles.berkasTerisi : ''} ${diseret ? styles.berkasDiseret : ''} ${disabled ? styles.berkasMati : ''}`}
      onClick={() => !disabled && ref.current?.click()}
      onKeyDown={(event) => {
        if (!disabled && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          ref.current?.click();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDiseret(true);
      }}
      onDragLeave={() => setDiseret(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDiseret(false);
        if (!disabled) terima(event.dataTransfer.files);
      }}
    >
      <span className={styles.berkasIkon}>
        {status === 'mengunggah' ? (
          <Loader2 size={18} className={styles.berkasPutar} />
        ) : terisi ? (
          <FileText size={18} />
        ) : (
          <UploadCloud size={18} />
        )}
      </span>
      <span className={styles.berkasTeks}>
        <strong>
          {status === 'mengunggah'
            ? 'Mengupload...'
            : nama
              ? nama
              : multiple
                ? 'Klik atau seret file ke sini (boleh beberapa)'
                : 'Klik atau seret file ke sini'}
        </strong>
        <small>
          {status === 'terupload' && nama
            ? 'Terupload - klik untuk mengganti'
            : nama
              ? 'Klik untuk mengganti'
              : sudahAda || petunjuk}
        </small>
      </span>
      {status === 'terupload' ? (
        <span className={styles.berkasBadge}>
          <CheckCircle2 size={12} /> Terupload
        </span>
      ) : (
        <span className={styles.berkasTombol}>{nama ? 'Ganti' : 'Pilih File'}</span>
      )}
      <input
        ref={ref}
        type="file"
        hidden
        multiple={multiple}
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          terima(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
  );
}

// ==================================================
// PILIH DENGAN PENCARIAN
// Pengganti <select> untuk daftar panjang (mis. ratusan karyawan):
// ketik nama/NIK/departemen lalu pilih; bisa pakai panah & Enter.
// ==================================================

export type OpsiCari = {
  value: string;
  label: string;
  /** Teks kecil di bawah label, mis. "NIK 123 · PLANT". */
  keterangan?: string;
  /** Teks tambahan untuk dicari selain label/keterangan. */
  kataKunci?: string;
};

const BATAS_TAMPIL = 60;

export function PilihCari({
  nilai,
  opsi,
  onPilih,
  placeholder = 'Ketik untuk mencari...',
  kosong = 'Tidak ada yang cocok',
  disabled,
}: {
  nilai: string;
  opsi: OpsiCari[];
  onPilih: (value: string) => void;
  placeholder?: string;
  kosong?: string;
  disabled?: boolean;
}) {
  const [terbuka, setTerbuka] = useState(false);
  const [kata, setKata] = useState('');
  const [aktif, setAktif] = useState(0);
  const akar = useRef<HTMLDivElement>(null);
  const daftarRef = useRef<HTMLUListElement>(null);
  const terpilih = opsi.find((o) => o.value === nilai) ?? null;

  const hasil = useMemo(() => {
    const kunci = kata.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const cocok = kunci.length
      ? opsi.filter((o) => {
          const teks = `${o.label} ${o.keterangan ?? ''} ${o.kataKunci ?? ''}`.toLowerCase();
          return kunci.every((k) => teks.includes(k));
        })
      : opsi;
    return cocok;
  }, [kata, opsi]);

  useEffect(() => {
    if (!terbuka) return;
    const klikLuar = (event: MouseEvent) => {
      if (akar.current && !akar.current.contains(event.target as Node)) setTerbuka(false);
    };
    document.addEventListener('mousedown', klikLuar);
    return () => document.removeEventListener('mousedown', klikLuar);
  }, [terbuka]);

  useEffect(() => {
    daftarRef.current?.querySelector(`[data-indeks="${aktif}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [aktif]);

  const pilih = (value: string) => {
    onPilih(value);
    setTerbuka(false);
    setKata('');
  };

  const tampil = hasil.slice(0, BATAS_TAMPIL);

  return (
    <div className={styles.pilihCari} ref={akar}>
      <div className={styles.pilihCariKotak}>
        <Search size={14} aria-hidden="true" />
        <input
          className={styles.pilihCariInput}
          value={terbuka ? kata : terpilih?.label ?? ''}
          placeholder={terpilih ? terpilih.label : placeholder}
          disabled={disabled}
          role="combobox"
          aria-expanded={terbuka}
          aria-autocomplete="list"
          onFocus={() => {
            setTerbuka(true);
            setKata('');
            setAktif(0);
          }}
          onChange={(event) => {
            setKata(event.target.value);
            setTerbuka(true);
            setAktif(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setTerbuka(true);
              setAktif((i) => Math.min(i + 1, tampil.length - 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setAktif((i) => Math.max(i - 1, 0));
            } else if (event.key === 'Enter') {
              if (terbuka && tampil[aktif]) {
                event.preventDefault();
                pilih(tampil[aktif].value);
              }
            } else if (event.key === 'Escape') {
              setTerbuka(false);
            }
          }}
        />
        {terpilih && !disabled ? (
          <button
            type="button"
            className={styles.pilihCariHapus}
            onClick={() => pilih('')}
            aria-label="Kosongkan pilihan"
            title="Kosongkan pilihan"
          >
            <X size={13} />
          </button>
        ) : (
          <ChevronDown size={14} aria-hidden="true" />
        )}
      </div>

      {terbuka && !disabled ? (
        <ul className={styles.pilihCariDaftar} ref={daftarRef} role="listbox">
          {tampil.length === 0 ? (
            <li className={styles.pilihCariKosong}>{kosong}</li>
          ) : (
            tampil.map((o, indeks) => (
              <li
                key={o.value}
                data-indeks={indeks}
                role="option"
                aria-selected={o.value === nilai}
                className={`${styles.pilihCariItem} ${indeks === aktif ? styles.pilihCariItemAktif : ''}`}
                onMouseEnter={() => setAktif(indeks)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pilih(o.value);
                }}
              >
                <strong>{o.label}</strong>
                {o.keterangan ? <span>{o.keterangan}</span> : null}
              </li>
            ))
          )}
          {hasil.length > BATAS_TAMPIL ? (
            <li className={styles.pilihCariKosong}>
              Menampilkan {BATAS_TAMPIL} dari {hasil.length}. Ketik lebih spesifik untuk mempersempit.
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
