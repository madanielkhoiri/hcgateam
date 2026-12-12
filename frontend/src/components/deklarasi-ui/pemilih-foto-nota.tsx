"use client";

// ==================================================
// Pemilih foto nota Deklarasi Dinas.
// - HP: "Foto nota" langsung membuka kamera belakang, "Dari galeri" membuka galeri.
// - PC: tarik-lepas file, pilih file, atau webcam (hanya jika browser mengizinkan
//   kamera; butuh HTTPS atau localhost).
// - Foto otomatis "dirapikan" (diperkecil, kontras dinaikkan, mode dokumen)
//   agar OCR lebih akurat. User bisa kembali ke foto asli.
// ==================================================

import { Camera, Image as IkonGambar, RefreshCw, UploadCloud, Video, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { siapkanFoto } from "@/lib/heic-upload";

const SISI_MAKS = 1800;

/** Rapikan foto nota: perkecil, abu-abu, dan regangkan kontras (2%-98%). */
export async function rapikanFotoNota(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const gambar = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Foto tidak bisa dibaca"));
      img.src = url;
    });
    const skala = Math.min(1, SISI_MAKS / Math.max(gambar.naturalWidth, gambar.naturalHeight));
    const lebar = Math.max(1, Math.round(gambar.naturalWidth * skala));
    const tinggi = Math.max(1, Math.round(gambar.naturalHeight * skala));
    const kanvas = document.createElement("canvas");
    kanvas.width = lebar;
    kanvas.height = tinggi;
    const ctx = kanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return file;
    ctx.drawImage(gambar, 0, 0, lebar, tinggi);
    const data = ctx.getImageData(0, 0, lebar, tinggi);
    const px = data.data;

    // Histogram luminans untuk mencari batas gelap/terang.
    const histogram = new Array<number>(256).fill(0);
    for (let i = 0; i < px.length; i += 4) {
      const l = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
      histogram[l] += 1;
    }
    const total = lebar * tinggi;
    let bawah = 0;
    let atas = 255;
    for (let n = 0, i = 0; i < 256; i += 1) {
      n += histogram[i];
      if (n >= total * 0.02) {
        bawah = i;
        break;
      }
    }
    for (let n = 0, i = 255; i >= 0; i -= 1) {
      n += histogram[i];
      if (n >= total * 0.02) {
        atas = i;
        break;
      }
    }
    const rentang = Math.max(1, atas - bawah);
    for (let i = 0; i < px.length; i += 4) {
      const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const v = Math.max(0, Math.min(255, ((l - bawah) / rentang) * 255));
      px[i] = v;
      px[i + 1] = v;
      px[i + 2] = v;
    }
    ctx.putImageData(data, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) => kanvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) return file;
    const namaDasar = file.name.replace(/\.[^.]+$/, "") || "nota";
    return new File([blob], `${namaDasar}-rapi.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Props = {
  /** File yang akan diupload (asli atau hasil rapikan). */
  onChange: (file: File | null) => void;
  disabled?: boolean;
  /** Foto yang sudah dipilih dari halaman (kamera/galeri/tarik-lepas). */
  fileAwal?: File | null;
};

export function PemilihFotoNota({ onChange, disabled, fileAwal }: Props) {
  const inputKamera = useRef<HTMLInputElement>(null);
  const inputGaleri = useRef<HTMLInputElement>(null);
  const [asli, setAsli] = useState<File | null>(fileAwal ?? null);
  const [rapi, setRapi] = useState<File | null>(null);
  const [pakaiRapi, setPakaiRapi] = useState(true);
  const [memproses, setMemproses] = useState(!!fileAwal);

  // Foto dari halaman langsung dirapikan saat jendela upload terbuka.
  useEffect(() => {
    if (!fileAwal) return;
    let batal = false;
    void rapikanFotoNota(fileAwal).then((hasil) => {
      if (batal) return;
      setRapi(hasil);
      setMemproses(false);
      onChange(hasil);
    });
    return () => {
      batal = true;
    };
  }, [fileAwal, onChange]);
  const [diatas, setDiatas] = useState(false);
  const [webcamTerbuka, setWebcamTerbuka] = useState(false);

  const bisaWebcam =
    typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  const dipakai = pakaiRapi ? rapi ?? asli : asli;
  const urlPratinjau = useMemo(() => (dipakai ? URL.createObjectURL(dipakai) : null), [dipakai]);
  useEffect(() => () => {
    if (urlPratinjau) URL.revokeObjectURL(urlPratinjau);
  }, [urlPratinjau]);

  async function terimaFile(fileDipilih: File | null | undefined) {
    if (!fileDipilih) return;
    const siap = await siapkanFoto(fileDipilih);
    if ("galat" in siap) {
      window.alert(siap.galat);
      return;
    }
    const file = siap.file;
    setAsli(file);
    setRapi(null);
    setPakaiRapi(true);
    setMemproses(true);
    onChange(file);
    const hasil = await rapikanFotoNota(file);
    setRapi(hasil);
    setMemproses(false);
    onChange(hasil);
  }

  function pilihVersi(rapikan: boolean) {
    setPakaiRapi(rapikan);
    onChange(rapikan ? rapi ?? asli : asli);
  }

  function ulang() {
    setAsli(null);
    setRapi(null);
    onChange(null);
  }

  function saatDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDiatas(false);
    if (disabled) return;
    void terimaFile(event.dataTransfer.files?.[0]);
  }

  const inputTersembunyi = (
    <>
      <input
        ref={inputKamera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          void terimaFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <input
        ref={inputGaleri}
        type="file"
accept="image/*,.heic,.heif"
        hidden
        onChange={(event) => {
          void terimaFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </>
  );

  if (asli && urlPratinjau) {
    return (
      <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        {inputTersembunyi}
        <div className="relative overflow-hidden rounded-2xl bg-[#283244]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={urlPratinjau} alt="Pratinjau nota" className="mx-auto h-56 w-full object-contain sm:h-60" />
          {memproses && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-[#0f1724]/60 text-xs font-black text-white">
              <RefreshCw className="h-4 w-4 animate-spin" /> Merapikan foto...
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3">
          <span className="self-start rounded-full bg-[#d3e6da] px-3 py-1 text-[11px] font-black text-[#1d5e3a]">
            {memproses ? "Sedang dirapikan" : pakaiRapi ? "Sudah dirapikan untuk dibaca OCR" : "Memakai foto asli"}
          </span>
          <div className="inline-flex self-start rounded-full bg-[#eef2f7] p-1">
            <button
              type="button"
              onClick={() => pilihVersi(false)}
              className={`h-9 rounded-full px-4 text-xs font-black ${!pakaiRapi ? "bg-[#1d3456] text-white" : "text-[#4b5b72]"}`}
            >
              Foto asli
            </button>
            <button
              type="button"
              disabled={memproses}
              onClick={() => pilihVersi(true)}
              className={`h-9 rounded-full px-4 text-xs font-black ${pakaiRapi ? "bg-[#1d3456] text-white" : "text-[#4b5b72]"}`}
            >
              Sudah dirapikan
            </button>
          </div>
          <p className="text-xs font-semibold leading-5 text-[#4b5b72]">
            Nominal dibaca otomatis setelah nota disimpan. Pakai foto asli bila hasil rapikan kurang jelas.
          </p>
          <button
            type="button"
            onClick={ulang}
            disabled={disabled}
            className="inline-flex h-11 items-center justify-center gap-2 self-start rounded-xl border border-[#c5d5ec] bg-white px-4 text-sm font-black text-[#2457a8]"
          >
            <X className="h-4 w-4" /> Ganti foto
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDiatas(true);
      }}
      onDragLeave={() => setDiatas(false)}
      onDrop={saatDrop}
      className={`rounded-2xl border-2 border-dashed p-4 text-center transition sm:p-6 ${
        diatas ? "border-[#2457a8] bg-[#eaf2ff]" : "border-[#a9c0e0] bg-[#f5f8fc]"
      }`}
    >
      {inputTersembunyi}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputKamera.current?.click()}
          className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#2457a8] text-sm font-black text-white transition hover:bg-[#1d4a91] disabled:opacity-60"
        >
          <Camera className="h-5 w-5" /> Foto nota
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputGaleri.current?.click()}
          className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border border-[#c5d5ec] bg-white text-sm font-black text-[#2457a8] transition hover:bg-[#eaf2ff] disabled:opacity-60"
        >
          <IkonGambar className="h-5 w-5" /> Dari galeri
        </button>
      </div>
      <div className="mt-4 hidden flex-col items-center gap-2 md:flex">
        <UploadCloud className="h-8 w-8 text-[#2457a8]" />
        <p className="text-sm font-black text-[#1a2638]">Atau tarik foto nota ke sini</p>
        {bisaWebcam && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setWebcamTerbuka(true)}
            className="mt-1 inline-flex h-10 items-center gap-2 rounded-xl border border-[#c5d5ec] bg-white px-4 text-xs font-black text-[#2457a8]"
          >
            <Video className="h-4 w-4" /> Pakai webcam
          </button>
        )}
      </div>
      {webcamTerbuka && (
        <JendelaWebcam
          onTutup={() => setWebcamTerbuka(false)}
          onFoto={(file) => {
            setWebcamTerbuka(false);
            void terimaFile(file);
          }}
        />
      )}
    </div>
  );
}

export function JendelaWebcam({ onTutup, onFoto }: { onTutup: () => void; onFoto: (file: File) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    let aliran: MediaStream | null = null;
    let batal = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } } })
      .then((stream) => {
        if (batal) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        aliran = stream;
        if (video.current) {
          video.current.srcObject = stream;
          void video.current.play();
        }
      })
      .catch(() => setGalat("Kamera tidak bisa dibuka. Izinkan akses kamera di browser, atau pilih file."));
    return () => {
      batal = true;
      aliran?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function jepret() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const kanvas = document.createElement("canvas");
    kanvas.width = v.videoWidth;
    kanvas.height = v.videoHeight;
    kanvas.getContext("2d")?.drawImage(v, 0, 0);
    kanvas.toBlob(
      (blob) => {
        if (blob) onFoto(new File([blob], `nota-webcam-${Date.now()}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92,
    );
  }

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-[#0f1724]/80 p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-[#1a2433] p-4 text-white">
        <div className="mb-3 flex items-center justify-between">
          <strong className="text-base font-black">Foto nota dengan webcam</strong>
          <button type="button" onClick={onTutup} aria-label="Tutup webcam" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        {galat ? (
          <p className="rounded-2xl bg-white/10 p-6 text-center text-sm font-bold">{galat}</p>
        ) : (
          <div className="relative overflow-hidden rounded-2xl bg-black">
            <video ref={video} playsInline muted className="max-h-[60vh] w-full object-contain" />
            <div className="pointer-events-none absolute inset-[12%] rounded-xl border-[3px] border-[#5fd08f]" />
          </div>
        )}
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={jepret}
            disabled={!!galat}
            aria-label="Ambil foto"
            className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white disabled:opacity-40"
          >
            <span className="h-12 w-12 rounded-full bg-white" />
          </button>
        </div>
      </div>
    </div>
  );
}
