'use client';

// ==================================================
// FILE: frontend/src/components/mcu/mcu-ui.tsx
// FUNGSI: Komponen tampilan bersama seluruh halaman MCU
// ==================================================

import Link from 'next/link';
import { AlertCircle, CheckCircle2, ChevronDown, FileText, Info, Inbox, Loader2, Search, UploadCloud, X } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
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
      style={{ color: 'inherit', textDecoration: 'none' }}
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
        padding: '3px 7px',
        borderRadius: 6,
        background: '#eef2f6',
        color: '#1d2734',
        fontFamily: 'Consolas, ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 12.5,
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

// Pesan error halaman ikut ditampilkan di dalam dialog yang sedang terbuka,
// supaya pengguna yang menekan Simpan/Submit melihat alasan gagalnya
// (sebelumnya pesan muncul di halaman di belakang dialog dan tertutup).
type GalatTerbit = { id: number; isi: ReactNode } | null;
let galatTerbit: GalatTerbit = null;
let nomorGalat = 0;
const pendengarGalat = new Set<() => void>();
function umumkanGalat(nilai: GalatTerbit) {
  galatTerbit = nilai;
  pendengarGalat.forEach((dengar) => dengar());
}
function langgananGalat(dengar: () => void) {
  pendengarGalat.add(dengar);
  return () => {
    pendengarGalat.delete(dengar);
  };
}
const DalamDialog = createContext(false);

export function Pesan({
  jenis,
  children,
}: {
  jenis: 'error' | 'sukses' | 'info';
  children: ReactNode;
}) {
  const dalamDialog = useContext(DalamDialog);
  useEffect(() => {
    if (jenis !== 'error' || dalamDialog) return;
    nomorGalat += 1;
    const id = nomorGalat;
    umumkanGalat({ id, isi: children });
    return () => {
      if (galatTerbit?.id === id) umumkanGalat(null);
    };
  }, [jenis, children, dalamDialog]);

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
  /** Kosongkan untuk panel di bawah TabMcu (judul sudah di tab). */
  judul?: ReactNode;
  keterangan?: string;
  aksi?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.panel}>
      {judul || aksi ? (
        <div className={styles.panelHead}>
          <div>
            {judul ? <h2>{judul}</h2> : null}
            {keterangan ? <p>{keterangan}</p> : null}
          </div>
          {aksi ? <div className={styles.headActions}>{aksi}</div> : null}
        </div>
      ) : null}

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
  lebar = false,
}: {
  judul: string;
  keterangan?: string;
  onTutup: () => void;
  children: ReactNode;
  aksi?: ReactNode;
  /** Dialog lebar untuk form yang berisi tabel (mis. Terbitkan Surat Pengantar). */
  lebar?: boolean;
}) {
  // Error halaman yang muncul SETELAH dialog dibuka ditampilkan di dalam dialog.
  const [galatSaatBuka] = useState(() => nomorGalat);
  const galatHalaman = useSyncExternalStore(langgananGalat, () => galatTerbit, () => null);

  // Tombol Esc menutup dialog (hanya dialog paling atas bila bertumpuk).
  const overlayRef = useRef<HTMLDivElement>(null);
  const tutupRef = useRef(onTutup);
  useEffect(() => {
    tutupRef.current = onTutup;
  });
  useEffect(() => {
    const tekan = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const semua = document.querySelectorAll(`.${styles.overlay}`);
      if (semua[semua.length - 1] !== overlayRef.current) return;
      tutupRef.current();
    };
    window.addEventListener('keydown', tekan);
    return () => window.removeEventListener('keydown', tekan);
  }, []);

  return (
    <div
      ref={overlayRef}
      className={styles.overlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onTutup();
        }
      }}
    >
      <div className={`${styles.dialog} ${lebar ? styles.dialogLebar : ''}`}>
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

        <DalamDialog.Provider value={true}>
          {children}

          {galatHalaman && galatHalaman.id > galatSaatBuka ? (
            <Pesan jenis="error">{galatHalaman.isi}</Pesan>
          ) : null}
        </DalamDialog.Provider>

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

// ==================================================
// DESAIN 2026 - komponen tampilan tabel & ringkasan
// ==================================================

/** Inisial maksimal 2 huruf dari nama (mis. "Budi Santoso" -> "BS"). */
export function inisialNama(nama: string): string {
  return (
    nama
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((kata) => kata[0])
      .join('')
      .toUpperCase() || '?'
  );
}

/** Sel karyawan: lingkaran inisial + nama (bisa diklik ke riwayat) + keterangan kecil. */
export function KaryawanSel({
  nama,
  sub,
  karyawanId,
  aktif = true,
}: {
  nama: string;
  sub?: ReactNode;
  karyawanId?: number;
  aktif?: boolean;
}) {
  return (
    <span className={styles.who}>
      <span className={styles.avatar}>{inisialNama(nama)}</span>
      <span className={styles.whoTeks}>
        {karyawanId !== undefined ? (
          <NamaRiwayat karyawanId={karyawanId} nama={nama} aktif={aktif} />
        ) : (
          <strong>{nama}</strong>
        )}
        {sub ? <small>{sub}</small> : null}
      </span>
    </span>
  );
}

const HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Tanggal "YYYY-MM-DD..." tanpa geser zona waktu. */
function pecahTanggal(nilai: string) {
  const [tahun, bulan, hari] = nilai.slice(0, 10).split('-').map(Number);
  return new Date(tahun, bulan - 1, hari);
}

/** Tanggal pendek "14 Des 2026" (tanpa tahun bila tanpaTahun). */
export function tanggalPendek(nilai: string | null | undefined, tanpaTahun = false): string {
  if (!nilai) return '-';
  const d = pecahTanggal(nilai);
  const dasar = `${String(d.getDate()).padStart(2, '0')} ${BULAN_PENDEK[d.getMonth()]}`;
  return tanpaTahun ? dasar : `${dasar} ${d.getFullYear()}`;
}

/** Tanggal gaya kalender kecil: kotak bulan/tanggal + "Sab, 12 Des 2026" + keterangan. */
export function TanggalKalender({ tanggal, sub }: { tanggal: string | null | undefined; sub?: ReactNode }) {
  if (!tanggal) return <span className={styles.redup}>-</span>;
  const d = pecahTanggal(tanggal);
  return (
    <span className={styles.tgl}>
      <span className={styles.kal}>
        <i>{BULAN_PENDEK[d.getMonth()].toUpperCase()}</i>
        <b>{String(d.getDate()).padStart(2, '0')}</b>
      </span>
      <span className={styles.whoTeks}>
        <strong>
          {HARI_PENDEK[d.getDay()]}, {String(d.getDate()).padStart(2, '0')} {BULAN_PENDEK[d.getMonth()]} {d.getFullYear()}
        </strong>
        {sub ? <small>{sub}</small> : null}
      </span>
    </span>
  );
}

/** Garis tahapan kecil di bawah status: hijau = selesai, kuning = tahap sekarang. */
export function TahapStatus({ langkah, total = 4 }: { langkah: number; total?: number }) {
  return (
    <span className={styles.tahap} aria-label={`Tahap ${langkah} dari ${total}`}>
      {Array.from({ length: total }, (_, index) => {
        const ke = index + 1;
        const kelas = ke < langkah || langkah >= total ? styles.tahapOk : ke === langkah ? styles.tahapNow : '';
        return <span key={ke} className={kelas} />;
      })}
    </span>
  );
}

export type WarnaMcu = 'navy' | 'biru' | 'kuning' | 'merah' | 'tua' | 'hijau' | 'ungu' | 'abu';

const WARNA_GARIS: Record<WarnaMcu, string> = {
  navy: '#4a5768',
  biru: '#2f6fe4',
  kuning: '#e3b008',
  merah: '#dc2f26',
  tua: '#7a1a14',
  hijau: '#0f8f5f',
  ungu: '#7c4dcc',
  abu: '#8a97a8',
};
const WARNA_LATAR: Partial<Record<WarnaMcu, string>> = {
  biru: '#eaf1fd',
  kuning: '#fdf6da',
  merah: '#fdeceb',
  tua: '#f7dedb',
  hijau: '#e8f7ef',
};

/** Label status berwarna (pil). */
export function Pil({ warna, children }: { warna: WarnaMcu; children: ReactNode }) {
  return <span className={`${styles.pil} ${styles[`pil_${warna}`]}`}>{children}</span>;
}

/** Props baris tabel berwarna penuh + garis di kiri sesuai tingkat (biru/kuning/merah/tua). */
export function barisWarna(warna: WarnaMcu | null | undefined) {
  if (!warna || !WARNA_LATAR[warna]) return {};
  return {
    className: styles.barisWarna,
    style: { ['--u' as string]: WARNA_GARIS[warna], ['--ut' as string]: WARNA_LATAR[warna] },
  };
}

/** Kartu angka ringkasan dengan ikon dan garis warna di kiri. */
export function KartuStat({
  ikon,
  nilai,
  label,
  warna = 'navy',
  catatan,
  penting = false,
}: {
  ikon: ReactNode;
  nilai: ReactNode;
  label: string;
  warna?: WarnaMcu;
  catatan?: ReactNode;
  penting?: boolean;
}) {
  const garis = WARNA_GARIS[warna];
  return (
    <article
      className={`${styles.kartuStat} ${penting ? styles.kartuStatPenting : ''}`}
      style={{ ['--k' as string]: garis }}
    >
      <span className={styles.kartuStatIkon}>{ikon}</span>
      <div>
        <strong>{nilai}</strong>
        <p>{label}</p>
        {catatan ? <small>{catatan}</small> : null}
      </div>
    </article>
  );
}

export type TabItem = { kunci: string; label: string; jumlah?: number; merah?: boolean };

/** Tab di atas panel (dipakai bersama .panel tepat di bawahnya). */
export function TabMcu({
  tabs,
  aktif,
  onGanti,
}: {
  tabs: TabItem[];
  aktif: string;
  onGanti: (kunci: string) => void;
}) {
  return (
    <div className={styles.tabBar} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.kunci}
          type="button"
          role="tab"
          aria-selected={tab.kunci === aktif}
          className={`${styles.tabItem} ${tab.kunci === aktif ? styles.tabAktif : ''}`}
          onClick={() => onGanti(tab.kunci)}
        >
          {tab.label}
          {tab.jumlah !== undefined ? (
            <span className={`${styles.tabJumlah} ${tab.merah && tab.jumlah > 0 ? styles.tabJumlahMerah : ''}`}>
              {tab.jumlah}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export type OpsiChip = { nilai: string; label: string; jumlah?: number; warna?: WarnaMcu };

/** Filter berbentuk tombol pilihan bulat, opsional dengan titik warna & jumlah. */
export function ChipFilter({
  opsi,
  nilai,
  onGanti,
}: {
  opsi: OpsiChip[];
  nilai: string;
  onGanti: (nilai: string) => void;
}) {
  return (
    <div className={styles.chips}>
      {opsi.map((item) => (
        <button
          key={item.nilai || 'semua'}
          type="button"
          aria-pressed={item.nilai === nilai}
          className={styles.chip}
          onClick={() => onGanti(item.nilai)}
        >
          {item.warna ? <i className={styles.titik} style={{ background: WARNA_GARIS[item.warna] }} /> : null}
          {item.label}
          {item.jumlah !== undefined ? ` ${item.jumlah}` : ''}
        </button>
      ))}
    </div>
  );
}

/** Kotak cari dengan ikon kaca pembesar. */
export function KotakCari({
  nilai,
  onGanti,
  placeholder,
}: {
  nilai: string;
  onGanti: (nilai: string) => void;
  placeholder: string;
}) {
  return (
    <label className={styles.kotakCari}>
      <Search size={16} />
      <input value={nilai} placeholder={placeholder} onChange={(event) => onGanti(event.target.value)} />
    </label>
  );
}

/** Info "Menampilkan a–b dari n" + nomor halaman (1 2 3 … 7). */
export function PaginasiMcu({
  halaman,
  total,
  ukuran,
  satuan = 'data',
  onGanti,
}: {
  halaman: number;
  total: number;
  ukuran: number;
  satuan?: string;
  onGanti: (halaman: number) => void;
}) {
  if (total <= 0) return null;
  const totalHalaman = Math.max(1, Math.ceil(total / ukuran));
  const awal = (halaman - 1) * ukuran + 1;
  const akhir = Math.min(total, halaman * ukuran);
  const nomor = new Set<number>([1, totalHalaman, halaman - 1, halaman, halaman + 1]);
  const urut = [...nomor].filter((n) => n >= 1 && n <= totalHalaman).sort((a, b) => a - b);
  const isi: Array<number | 'gap'> = [];
  urut.forEach((n, index) => {
    if (index > 0 && n - urut[index - 1] > 1) isi.push('gap');
    isi.push(n);
  });
  return (
    <div className={styles.paginasi}>
      <span>
        Menampilkan {awal}–{akhir} dari {total} {satuan}
      </span>
      {totalHalaman > 1 ? (
        <div className={styles.paginasiNomor}>
          <button type="button" disabled={halaman <= 1} onClick={() => onGanti(halaman - 1)} aria-label="Sebelumnya">
            ‹
          </button>
          {isi.map((n, index) =>
            n === 'gap' ? (
              <span key={`gap-${index}`}>…</span>
            ) : (
              <button key={n} type="button" aria-current={n === halaman ? 'page' : undefined} onClick={() => onGanti(n)}>
                {n}
              </button>
            ),
          )}
          <button
            type="button"
            disabled={halaman >= totalHalaman}
            onClick={() => onGanti(halaman + 1)}
            aria-label="Berikutnya"
          >
            ›
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Jumlah hari sejak tanggal (negatif bila di masa depan). */
export function hariSejak(tanggal: string | null | undefined): number {
  if (!tanggal) return 0;
  const hariIni = new Date();
  hariIni.setHours(0, 0, 0, 0);
  return Math.floor((hariIni.getTime() - pecahTanggal(tanggal).getTime()) / 86_400_000);
}

/** Warna lama antrean: biru ≤ 3 hari, kuning ≤ 7 hari, merah lebih lama. */
export function warnaUmur(hari: number): WarnaMcu {
  if (hari > 7) return 'merah';
  if (hari > 3) return 'kuning';
  return 'biru';
}

/** Warna keputusan Dokter. */
export function warnaRekomendasi(status: string | null | undefined): WarnaMcu {
  if (status === 'FIT') return 'hijau';
  if (status === 'FOLLOW_UP') return 'kuning';
  if (status === 'UNFIT') return 'merah';
  return 'abu';
}

/** Waktu pendek "16 Sep 2026, 08.00" dari timestamp ISO (zona lokal). */
export function waktuPendek(nilai: string | null | undefined): string {
  if (!nilai) return '-';
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) return '-';
  const jam = `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
  return `${String(d.getDate()).padStart(2, '0')} ${BULAN_PENDEK[d.getMonth()]} ${d.getFullYear()}, ${jam}`;
}
