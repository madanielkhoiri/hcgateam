"use client";

// ==================================================
// Komponen tampilan bersama halaman Admin Deklarasi Dinas
// (Beranda, Pengajuan, dst). Murni tampilan: data & aksi tetap di
// halaman masing-masing.
// ==================================================

import {
  AlertCircle,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import styles from "./admin-ui.module.css";

export { styles as adminStyles };

export type Nada = "kuning" | "ungu" | "merah" | "biru" | "hijau" | "abu";

export const WARNA_NADA: Record<Nada, { latar: string; teks: string }> = {
  kuning: { latar: "#ecdfbf", teks: "#6e4a00" },
  ungu: { latar: "#e3dcf1", teks: "#4b2a86" },
  merah: { latar: "#f1dcd9", teks: "#7a1d16" },
  biru: { latar: "#dbe6f5", teks: "#2457a8" },
  hijau: { latar: "#d3e6da", teks: "#1d5e3a" },
  abu: { latar: "#d6dfea", teks: "#2a3a52" },
};

export function inisial(nama: string | null | undefined) {
  const kata = (nama || "?").trim().split(/\s+/).filter(Boolean);
  return ((kata[0]?.[0] || "?") + (kata.length > 1 ? kata[kata.length - 1][0] : "")).toUpperCase();
}

const FORMAT_PENDEK = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });

/** "8 Des 2026" */
export function tanggalPendek(tanggal: string | null | undefined) {
  if (!tanggal) return "-";
  const t = new Date(tanggal);
  return Number.isNaN(t.getTime()) ? tanggal : FORMAT_PENDEK.format(t);
}

/** "8–12 Des 2026", "28 Nov – 2 Des 2026" */
export function rentangPendek(mulai: string | null | undefined, selesai: string | null | undefined) {
  const a = mulai ? new Date(mulai) : null;
  const b = selesai ? new Date(selesai) : null;
  if (!a || Number.isNaN(a.getTime())) return tanggalPendek(selesai);
  if (!b || Number.isNaN(b.getTime())) return tanggalPendek(mulai);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.getDate()}–${FORMAT_PENDEK.format(b)}`;
  }
  const tanpaTahun = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });
  return a.getFullYear() === b.getFullYear()
    ? `${tanpaTahun.format(a)} – ${FORMAT_PENDEK.format(b)}`
    : `${FORMAT_PENDEK.format(a)} – ${FORMAT_PENDEK.format(b)}`;
}

/** "3 hari", "5 jam", "baru saja" sejak tanggal tsb. */
export function lamaSejak(tanggal: string | null | undefined, sekarang = Date.now()) {
  if (!tanggal) return { teks: "-", jam: 0 };
  const waktu = new Date(tanggal).getTime();
  if (Number.isNaN(waktu)) return { teks: "-", jam: 0 };
  const jam = Math.max(0, (sekarang - waktu) / 3_600_000);
  if (jam < 1) return { teks: "baru saja", jam };
  if (jam < 24) return { teks: `${Math.floor(jam)} jam`, jam };
  return { teks: `${Math.floor(jam / 24)} hari`, jam };
}

export function KepalaHalaman({
  crumb,
  judul,
  sub,
  aksi,
}: {
  crumb?: string;
  judul: ReactNode;
  sub?: ReactNode;
  aksi?: ReactNode;
}) {
  return (
    <header className={styles.kepala}>
      <div className={styles.kepalaTeks}>
        {crumb && <span className={styles.crumb}>{crumb}</span>}
        <h1 className={styles.judul}>{judul}</h1>
        {sub && <p className={styles.sub}>{sub}</p>}
      </div>
      {aksi && <div className={styles.aksiKepala}>{aksi}</div>}
    </header>
  );
}

export function KartuKpi({
  label,
  nilai,
  ket,
  ikon,
  nada,
  tautan,
  onClick,
}: {
  label: string;
  nilai: ReactNode;
  ket?: ReactNode;
  ikon: ReactNode;
  nada: Nada;
  tautan?: string;
  onClick?: () => void;
}) {
  const warna = WARNA_NADA[nada];
  const isi = (
    <>
      <div className={styles.kpiAtas}>
        <span className={styles.kpiLabel}>{label}</span>
        <span className={styles.kpiIkon} style={{ background: warna.latar, color: warna.teks }}>
          {ikon}
        </span>
      </div>
      <strong className={styles.kpiNilai}>{nilai}</strong>
      <div className={styles.kpiBawah}>
        <span>{ket}</span>
        {tautan && (
          <span className={styles.kpiTautan}>
            {tautan}
            <ChevronRight aria-hidden="true" />
          </span>
        )}
      </div>
    </>
  );
  return onClick ? (
    <button type="button" className={styles.kpi} onClick={onClick}>
      {isi}
    </button>
  ) : (
    <div className={styles.kpi}>{isi}</div>
  );
}

export function Panel({
  judul,
  sub,
  aksi,
  children,
  className,
}: {
  judul?: ReactNode;
  sub?: ReactNode;
  aksi?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${styles.panel} ${className || ""}`}>
      {(judul || aksi) && (
        <div className={styles.panelKepala}>
          <div>
            {judul && <h2 className={styles.panelJudul}>{judul}</h2>}
            {sub && <p className={styles.panelSub}>{sub}</p>}
          </div>
          {aksi}
        </div>
      )}
      {children}
    </section>
  );
}

export function Badge({ nada, children }: { nada: Nada; children: ReactNode }) {
  const warna = WARNA_NADA[nada];
  return (
    <span className={styles.badge} style={{ background: warna.latar, color: warna.teks }}>
      {children}
    </span>
  );
}

export function Pesan({
  jenis,
  children,
  onTutup,
}: {
  jenis: "galat" | "sukses";
  children: ReactNode;
  onTutup?: () => void;
}) {
  const warna = jenis === "galat" ? WARNA_NADA.merah : WARNA_NADA.hijau;
  return (
    <div
      className={styles.pesan}
      role={jenis === "galat" ? "alert" : "status"}
      style={{ background: warna.latar, color: warna.teks }}
    >
      {jenis === "galat" ? <AlertCircle aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
      <span>{children}</span>
      {onTutup && (
        <button type="button" className={styles.pesanTutup} onClick={onTutup} aria-label="Tutup pesan">
          <X aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export type Urutan<K extends string> = { kunci: K; arah: "naik" | "turun" };

export function KepalaUrut<K extends string>({
  label,
  kunci,
  urutan,
  onUrut,
  className,
}: {
  label: string;
  kunci: K;
  urutan: Urutan<K>;
  onUrut: (urutan: Urutan<K>) => void;
  className?: string;
}) {
  const aktif = urutan.kunci === kunci;
  const Ikon = !aktif ? ArrowUpDown : urutan.arah === "naik" ? ArrowUp : ArrowDown;
  return (
    <th
      className={className}
      aria-sort={aktif ? (urutan.arah === "naik" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className={`${styles.tombolUrut} ${aktif ? styles.tombolUrutAktif : ""}`}
        onClick={() => onUrut({ kunci, arah: aktif && urutan.arah === "turun" ? "naik" : "turun" })}
      >
        {label}
        <Ikon aria-hidden="true" />
      </button>
    </th>
  );
}

export function Paginasi({
  halaman,
  total,
  perHalaman,
  satuan,
  onHalaman,
  onPerHalaman,
}: {
  halaman: number;
  total: number;
  perHalaman: number;
  satuan: string;
  onHalaman: (halaman: number) => void;
  onPerHalaman: (jumlah: number) => void;
}) {
  const jumlahHalaman = Math.max(1, Math.ceil(total / perHalaman));
  const awal = total === 0 ? 0 : (halaman - 1) * perHalaman + 1;
  const akhir = Math.min(total, halaman * perHalaman);
  const nomor: number[] = [];
  const mulai = Math.max(1, Math.min(halaman - 2, jumlahHalaman - 4));
  for (let i = mulai; i <= Math.min(jumlahHalaman, mulai + 4); i += 1) nomor.push(i);

  return (
    <div className={styles.paginasi}>
      <span>
        Menampilkan {awal}–{akhir} dari {total} {satuan}
      </span>
      <div className={styles.paginasiKanan}>
        <label>
          Baris per halaman
          <select value={perHalaman} onChange={(e) => onPerHalaman(Number(e.target.value))}>
            {[10, 25, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={styles.halamanNo}
          disabled={halaman <= 1}
          onClick={() => onHalaman(halaman - 1)}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        {nomor.map((n) => (
          <button
            key={n}
            type="button"
            className={n === halaman ? styles.halamanNoAktif : styles.halamanNo}
            onClick={() => onHalaman(n)}
            aria-current={n === halaman ? "page" : undefined}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          className={styles.halamanNo}
          disabled={halaman >= jumlahHalaman}
          onClick={() => onHalaman(halaman + 1)}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Panel form yang bergeser dari kanan (desktop) / dari bawah (HP). */
export function Laci({
  terbuka,
  judul,
  sub,
  onTutup,
  children,
  kaki,
  kunci = false,
}: {
  terbuka: boolean;
  judul: ReactNode;
  sub?: ReactNode;
  onTutup: () => void;
  children: ReactNode;
  kaki?: ReactNode;
  /** true saat sedang menyimpan: Esc & klik latar tidak menutup. */
  kunci?: boolean;
}) {
  useEffect(() => {
    if (!terbuka) return;
    const tekan = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !kunci) onTutup();
    };
    const overflowLama = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", tekan);
    return () => {
      document.body.style.overflow = overflowLama;
      window.removeEventListener("keydown", tekan);
    };
  }, [terbuka, kunci, onTutup]);

  if (!terbuka) return null;

  return (
    <>
      <div className={styles.laciLatar} onClick={() => !kunci && onTutup()} aria-hidden="true" />
      <aside className={styles.laci} role="dialog" aria-modal="true" aria-label={typeof judul === "string" ? judul : undefined}>
        <div className={styles.laciKepala}>
          <div>
            <h2 className={styles.laciJudul}>{judul}</h2>
            {sub && <p className={styles.panelSub}>{sub}</p>}
          </div>
          <button type="button" className={styles.tombolIkon} onClick={onTutup} disabled={kunci} aria-label="Tutup">
            <X aria-hidden="true" />
          </button>
        </div>
        <div className={styles.laciIsi}>{children}</div>
        {kaki && <div className={styles.laciKaki}>{kaki}</div>}
      </aside>
    </>
  );
}

export function Medan({
  label,
  wajib,
  bantuan,
  children,
  htmlFor,
}: {
  label: string;
  wajib?: boolean;
  bantuan?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className={styles.medan}>
      <label className={styles.medanLabel} htmlFor={htmlFor}>
        {label}
        {wajib && (
          <span className={styles.wajib} aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {bantuan && <span className={styles.bantuan}>{bantuan}</span>}
    </div>
  );
}
