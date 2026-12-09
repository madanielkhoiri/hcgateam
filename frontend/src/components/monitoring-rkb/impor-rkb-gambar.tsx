"use client";
// ==================================================
// Impor RKB dari gambar/PDF.
// 1. Pilih file (foto/screenshot/PDF dokumen RKB).
// 2. Untuk gambar: tandai area dokumen (tanpa tab browser, dsb) - OCR jauh
//    lebih akurat bila hanya area dokumen yang dikirim.
// 3. Area diperbesar & dijadikan abu-abu agar huruf kecil terbaca, lalu
//    dikirim ke server. Hasil (nomor, tanggal, barang) dikembalikan ke form
//    untuk dicek sebelum disimpan.
// ==================================================
import { FileScan, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { monitoringRkbApi, type HasilImporRkb } from "@/lib/monitoring-rkb-api";

type Area = { x: number; y: number; w: number; h: number };

/** Batas ukuran file layanan OCR (1 MB) - sisakan sedikit ruang. */
const BATAS_BYTE = 980 * 1024;

function muatGambar(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Gambar tidak bisa dibuka"));
    img.src = url;
  });
}

/** Potong area, perbesar sampai lebar ~1800px (maks 4x), abu-abu, JPEG < 1 MB. */
async function siapkanGambar(img: HTMLImageElement, area: Area | null): Promise<Blob> {
  const a = area ?? { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
  let skala = Math.min(4, Math.max(1, 1800 / a.w));
  // Jaga sisi terpanjang tetap wajar.
  skala = Math.min(skala, 5000 / Math.max(a.w, a.h));
  for (let percobaan = 0; percobaan < 6; percobaan++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(a.w * skala));
    canvas.height = Math.max(1, Math.round(a.h * skala));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser tidak mendukung pengolahan gambar");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.filter = "grayscale(1)";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, a.x, a.y, a.w, a.h, 0, 0, canvas.width, canvas.height);
    for (const kualitas of [0.9, 0.8, 0.7]) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", kualitas));
      if (blob && blob.size <= BATAS_BYTE) return blob;
    }
    skala *= 0.8;
  }
  throw new Error("Gambar terlalu besar. Pilih area yang lebih kecil.");
}

export function ImporRkbGambar({
  onHasil,
  label = "Impor dari gambar",
  className,
}: {
  onHasil: (hasil: HasilImporRkb) => void;
  label?: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [gambar, setGambar] = useState<{ url: string; nama: string } | null>(null);
  const [memuat, setMemuat] = useState(false);
  const [pesan, setPesan] = useState("");

  useEffect(() => () => {
    if (gambar) URL.revokeObjectURL(gambar.url);
  }, [gambar]);

  async function kirim(blob: Blob, nama: string) {
    setMemuat(true);
    setPesan("");
    try {
      const hasil = await monitoringRkbApi.imporGambar(blob, nama);
      if (!hasil.barang.length && !hasil.nomorRkb) {
        throw new Error("Tabel RKB tidak terbaca. Pastikan area yang dipilih berisi judul tabel (NAMA BARANG, JUMLAH, SATUAN) dan tulisannya jelas.");
      }
      setGambar(null);
      onHasil(hasil);
    } catch (e) {
      setPesan(e instanceof Error ? e.message : "Gagal membaca gambar");
    } finally {
      setMemuat(false);
    }
  }

  function pilihFile(file: File | undefined) {
    if (!file) return;
    setPesan("");
    if (file.type === "application/pdf") {
      if (file.size > BATAS_BYTE) {
        setPesan("PDF maksimal 1 MB. Unggah screenshot dokumen sebagai gantinya.");
        return;
      }
      void kirim(file, file.name);
      return;
    }
    if (!file.type.startsWith("image/")) {
      setPesan("Pilih file gambar (JPG/PNG) atau PDF.");
      return;
    }
    setGambar({ url: URL.createObjectURL(file), nama: file.name });
  }

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={memuat}
        onClick={() => inputRef.current?.click()}
        title="Baca nomor, tanggal, dan daftar barang dari foto/screenshot/PDF dokumen RKB"
      >
        {memuat && !gambar ? <Loader2 size={15} /> : <FileScan size={15} />}
        {memuat && !gambar ? "Membaca..." : label}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        hidden
        onChange={(e) => {
          pilihFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {pesan && !gambar ? <div style={gayaPesan}>{pesan}</div> : null}
      {gambar ? (
        <PemotongArea
          url={gambar.url}
          memuat={memuat}
          pesan={pesan}
          onBatal={() => setGambar(null)}
          onBaca={async (img, area) => {
            try {
              const blob = await siapkanGambar(img, area);
              await kirim(blob, gambar.nama.replace(/\.[^.]+$/, "") + ".jpg");
            } catch (e) {
              setPesan(e instanceof Error ? e.message : "Gagal menyiapkan gambar");
            }
          }}
        />
      ) : null}
    </>
  );
}

const gayaPesan = {
  marginTop: 8,
  padding: "9px 11px",
  color: "#a61b1b",
  background: "#fff0f0",
  borderRadius: 9,
  fontSize: 12,
} as const;

function PemotongArea({
  url,
  memuat,
  pesan,
  onBatal,
  onBaca,
}: {
  url: string;
  memuat: boolean;
  pesan: string;
  onBatal: () => void;
  onBaca: (img: HTMLImageElement, area: Area | null) => void | Promise<void>;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const awal = useRef<{ x: number; y: number } | null>(null);
  /** Area dalam koordinat tampilan (px di layar, relatif ke gambar). */
  const [pilih, setPilih] = useState<Area | null>(null);

  function titik(e: ReactPointerEvent) {
    const r = imgRef.current!.getBoundingClientRect();
    return {
      x: Math.min(Math.max(e.clientX - r.left, 0), r.width),
      y: Math.min(Math.max(e.clientY - r.top, 0), r.height),
    };
  }

  async function baca(seluruh: boolean) {
    const el = imgRef.current;
    if (!el) return;
    const img = await muatGambar(url);
    if (seluruh || !pilih || pilih.w < 20 || pilih.h < 20) return onBaca(img, null);
    const rasio = img.naturalWidth / el.clientWidth;
    return onBaca(img, {
      x: Math.round(pilih.x * rasio),
      y: Math.round(pilih.y * rasio),
      w: Math.round(pilih.w * rasio),
      h: Math.round(pilih.h * rasio),
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{ position: "fixed", inset: 0, zIndex: 1100, display: "grid", placeItems: "center", padding: 14, background: "rgb(11 31 58 / 70%)" }}
    >
      <section style={{ width: "min(1100px, 100%)", maxHeight: "96vh", display: "flex", flexDirection: "column", background: "#fff", borderRadius: 16, overflow: "hidden" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "14px 18px", borderBottom: "1px solid #e2eaf3" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, color: "#10244a" }}>Tandai area dokumen RKB</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "#5f7490" }}>
              Seret kotak dari judul &quot;Rencana Kebutuhan Barang&quot; sampai baris barang terakhir. Area yang pas membuat tulisan kecil lebih terbaca.
            </p>
          </div>
          <button type="button" onClick={onBatal} disabled={memuat} aria-label="Tutup" style={{ width: 34, height: 34, border: 0, borderRadius: 9, background: "#f0f4f9", cursor: "pointer", flexShrink: 0 }}>
            <X size={17} />
          </button>
        </header>
        <div style={{ flex: 1, overflow: "auto", padding: 14, background: "#eef2f7", textAlign: "center" }}>
          <div style={{ position: "relative", display: "inline-block", touchAction: "none", userSelect: "none", cursor: "crosshair" }}
            onPointerDown={(e) => {
              if (memuat) return;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              awal.current = titik(e);
              setPilih({ ...awal.current, w: 0, h: 0 });
            }}
            onPointerMove={(e) => {
              if (!awal.current) return;
              const t = titik(e);
              setPilih({ x: Math.min(t.x, awal.current.x), y: Math.min(t.y, awal.current.y), w: Math.abs(t.x - awal.current.x), h: Math.abs(t.y - awal.current.y) });
            }}
            onPointerUp={() => {
              awal.current = null;
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau file lokal (blob URL) */}
            <img ref={imgRef} src={url} alt="Dokumen RKB" draggable={false} style={{ display: "block", maxWidth: "100%", maxHeight: "68vh" }} />
            {pilih && pilih.w > 2 && pilih.h > 2 ? (
              <div style={{ position: "absolute", left: pilih.x, top: pilih.y, width: pilih.w, height: pilih.h, border: "2px solid #0868f6", background: "rgb(8 104 246 / 12%)", boxShadow: "0 0 0 9999px rgb(11 31 58 / 35%)", pointerEvents: "none" }} />
            ) : null}
          </div>
        </div>
        {pesan ? <div style={{ ...gayaPesan, margin: "10px 18px 0" }}>{pesan}</div> : null}
        <footer style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, padding: "12px 18px", borderTop: "1px solid #e2eaf3" }}>
          <button type="button" onClick={onBatal} disabled={memuat} style={gayaTombol("#edf4fd", "#315170")}>Batal</button>
          <button type="button" onClick={() => void baca(true)} disabled={memuat} style={gayaTombol("#edf4fd", "#315170")}>Pakai seluruh gambar</button>
          <button type="button" onClick={() => void baca(false)} disabled={memuat || !pilih || pilih.w < 20 || pilih.h < 20} style={gayaTombol("#0868f6", "#fff", !pilih || pilih.w < 20 || pilih.h < 20)}>
            {memuat ? <Loader2 size={15} /> : <FileScan size={15} />}
            {memuat ? "Membaca dokumen..." : "Baca area terpilih"}
          </button>
        </footer>
      </section>
    </div>
  );
}

function gayaTombol(latar: string, warna: string, redup = false) {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "10px 14px",
    border: 0,
    borderRadius: 10,
    background: latar,
    color: warna,
    fontWeight: 700,
    fontSize: 13,
    cursor: redup ? "not-allowed" : "pointer",
    opacity: redup ? 0.55 : 1,
  } as const;
}
