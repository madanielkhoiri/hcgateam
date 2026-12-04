"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  FileText,
  Maximize2,
  Minus,
  MousePointer2,
  PenLine,
  Plus,
  RotateCcw,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  epromApi,
  formatWaktuWITA,
  urlFileEprom,
  type EngineerApprovalDetail,
  type EngineerSignature,
  type EngineerSignaturePosition,
  type EngineerInkAnnotation,
  type EngineerTextAnnotation,
  type TipeEngineer,
} from "@/lib/eprom-api";
import styles from "./engineer-document-approval.module.css";

type Placement = {
  id: string;
  signatureFile: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
};
type InkStroke = { id: string; page: number; color: string; width: number; points: string };
type TextAnnotation = { id: string; page: number; text: string; x: number; y: number; rotation: number; size: number };

/** Pilihan cepat warna coretan; warna lain tetap bisa lewat pemilih warna. */
const WARNA_CORETAN = [
  { nama: "merah", nilai: "#e53935" },
  { nama: "biru", nilai: "#0868f6" },
  { nama: "hitam", nilai: "#111827" },
];

/** Cukup kecil supaya kertas besar (A3/A1 landscape) tetap muat selebar layar HP. */
const ZOOM_MIN = 0.1;
const ZOOM_MAKS = 2.5;

const DEFAULT_PLACEMENT: Pick<Placement, "x" | "y" | "width" | "height"> = {
  x: 0.64,
  y: 0.73,
  width: 0.25,
  height: 0.12,
};

function posisiBebas(
  pointer: number,
  offsetPegangan: number,
): number {
  return pointer - offsetPegangan;
}

function namaPekerjaan(detail: EngineerApprovalDetail): string {
  if (detail.documentType === "OPNAME_PEKERJAAN") {
    const item = detail.item as EngineerApprovalDetail["item"] & { progressPersen?: string };
    return `Progress ${item.progressPersen ?? "-"}%`;
  }
  return (
    detail.item.namaPekerjaan ??
    detail.item.namaMaterial ??
    detail.item.namaMetode ??
    detail.item.namaTahap ??
    "-"
  );
}

function idPlacement(): string {
  const cryptoApi = globalThis.crypto as Crypto & {
    randomUUID?: () => string;
  };
  return cryptoApi.randomUUID?.() ?? `placement-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function previewTandaTanganTanpaMargin(path: string): Promise<string> {
  const sourceUrl = urlFileEprom(path);
  try {
    const response = await fetch(sourceUrl);
    if (!response.ok) return sourceUrl;
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return sourceUrl;
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let kiri = bitmap.width;
    let kanan = -1;
    let atas = bitmap.height;
    let bawah = -1;
    for (let y = 0; y < bitmap.height; y += 1) {
      for (let x = 0; x < bitmap.width; x += 1) {
        const index = (y * bitmap.width + x) * 4;
        const terlihat = pixels[index + 3] > 20 &&
          (pixels[index] < 245 || pixels[index + 1] < 245 || pixels[index + 2] < 245);
        if (!terlihat) continue;
        kiri = Math.min(kiri, x);
        kanan = Math.max(kanan, x);
        atas = Math.min(atas, y);
        bawah = Math.max(bawah, y);
      }
    }
    if (kanan < kiri || bawah < atas) return sourceUrl;
    const padding = 2;
    kiri = Math.max(0, kiri - padding);
    atas = Math.max(0, atas - padding);
    kanan = Math.min(bitmap.width - 1, kanan + padding);
    bawah = Math.min(bitmap.height - 1, bawah + padding);
    const cropped = document.createElement("canvas");
    cropped.width = kanan - kiri + 1;
    cropped.height = bawah - atas + 1;
    cropped.getContext("2d")?.drawImage(
      canvas,
      kiri,
      atas,
      cropped.width,
      cropped.height,
      0,
      0,
      cropped.width,
      cropped.height,
    );
    bitmap.close();
    return cropped.toDataURL("image/png");
  } catch {
    return sourceUrl;
  }
}

/**
 * Simpan seluruh titik coretan agar anotasi PDF panjang dan banyak halaman
 * tidak kehilangan detail. Koordinat hanya dinormalisasi ke dua desimal.
 */
function normalisasiTitikCoretan(points: string): string {
  const daftar = points
    .trim()
    .split(/\s+/)
    .map((point) => point.split(",").map(Number))
    .filter(
      (point): point is [number, number] =>
        point.length === 2 && point.every(Number.isFinite),
    );

  if (daftar.length === 0) return "";
  return daftar
    .map(([x, y]) => `${Number(x.toFixed(2))},${Number(y.toFixed(2))}`)
    .join(" ");
}

export function EngineerDocumentApproval({
  projectId,
  tipe,
  documentId,
  mode = "engineer",
}: {
  projectId: number;
  tipe: TipeEngineer;
  documentId: number;
  mode?: "engineer" | "financial";
}) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const [detail, setDetail] = useState<EngineerApprovalDetail | null>(null);
  const [signatures, setSignatures] = useState<EngineerSignature[]>([]);
  const [signatureFile, setSignatureFile] = useState("");
  const [signaturePreviews, setSignaturePreviews] = useState<Record<string, string>>({});
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(
    null,
  );
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  // Salinan pdf di state supaya miniatur halaman ikut dirender ulang saat PDF siap.
  const [pdfDok, setPdfDok] = useState<PDFDocumentProxy | null>(null);
  // Lebar miniatur halaman di panel samping (bisa diperbesar/diperkecil
  // seperti panel preview File Explorer); disimpan di browser.
  const [lebarMiniatur, setLebarMiniaturMentah] = useState(() => {
    if (typeof window === "undefined") return LEBAR_MINIATUR_AWAL;
    const simpan = Number(window.localStorage.getItem(KUNCI_LEBAR_MINIATUR));
    return Number.isFinite(simpan) && simpan > 0 ? batasiLebarMiniatur(simpan) : LEBAR_MINIATUR_AWAL;
  });
  const setLebarMiniatur = (nilai: number) => {
    const lebar = batasiLebarMiniatur(nilai);
    setLebarMiniaturMentah(lebar);
    window.localStorage.setItem(KUNCI_LEBAR_MINIATUR, String(lebar));
  };

  function mulaiSeretPanel(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const awalX = event.clientX;
    const awalLebar = lebarMiniatur;
    const pegangan = event.currentTarget;
    pegangan.setPointerCapture(event.pointerId);
    const gerak = (e: PointerEvent) => setLebarMiniatur(awalLebar + (e.clientX - awalX));
    const lepas = () => {
      pegangan.removeEventListener("pointermove", gerak);
      pegangan.removeEventListener("pointerup", lepas);
      pegangan.removeEventListener("pointercancel", lepas);
    };
    pegangan.addEventListener("pointermove", gerak);
    pegangan.addEventListener("pointerup", lepas);
    pegangan.addEventListener("pointercancel", lepas);
  }
  const [zoom, setZoom] = useState(1);
  // Mode "muat layar": zoom otomatis mengikuti lebar area tampilan (layar HP,
  // HP diputar, jendela diubah ukurannya, halaman beda ukuran). Mati begitu
  // pengguna zoom manual (+/- atau cubit dua jari); aktif lagi lewat tombol.
  const [modeMuat, setModeMuat] = useState(true);
  const zoomRef = useRef(zoom);
  const [inkMode, setInkMode] = useState(false);
  const [inkColor, setInkColor] = useState("#e53935");
  const [inkWidth, setInkWidth] = useState(0.35);
  const [eraserMode, setEraserMode] = useState(false);
  const [inkStrokes, setInkStrokes] = useState<InkStroke[]>([]);
  const [textAnnotations, setTextAnnotations] = useState<TextAnnotation[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const inkRef = useRef<InkStroke | null>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revisiMode, setRevisiMode] = useState(false);
  /** Terisi saat membuka ulang dokumen APPROVED bertanda tangan untuk diedit. */
  const [modeEdit, setModeEdit] = useState<{ hilang: number; tanpaCoretan: boolean } | null>(null);
  const [catatanRevisi, setCatatanRevisi] = useState("");

  useEffect(() => {
    Promise.all(mode === "financial" ? [
      epromApi.financial.detailApproval(documentId),
      epromApi.financial.daftarTandaTangan(),
    ] : [
      epromApi.engineer.detailApproval(tipe, documentId),
      epromApi.engineer.daftarTandaTangan(),
    ])
      .then(([detailData, signatureData]) => {
        if (detailData.item.projectId !== projectId) {
          throw new Error("Dokumen tidak termasuk dalam project ini.");
        }
        setDetail(detailData);
        setSignatures(signatureData);
        setSignatureFile(signatureData[0]?.filename ?? "");
        // Edit dokumen yang sudah di-approve: tanda tangan, coretan & teks
        // sebelumnya dimuat ulang sebagai objek yang bisa digeser/dihapus
        // (PDF yang ditampilkan adalah file asli sebelum ditandatangani).
        const lama = detailData.item.status === "APPROVED" ? detailData.item.latestApproval : null;
        if (lama?.adaTandaTangan) {
          const tersedia = new Set(signatureData.map((s) => s.filename));
          const posisi: EngineerSignaturePosition[] = lama.signaturePlacements?.length
            ? lama.signaturePlacements
            : lama.signatureFile && lama.signaturePage
              ? [{
                  signatureFile: lama.signatureFile,
                  signaturePage: lama.signaturePage,
                  signatureXRatio: lama.signatureXRatio ?? 0,
                  signatureYRatio: lama.signatureYRatio ?? 0,
                  signatureWidthRatio: lama.signatureWidthRatio ?? DEFAULT_PLACEMENT.width,
                  signatureHeightRatio: lama.signatureHeightRatio ?? DEFAULT_PLACEMENT.height,
                }]
              : [];
          const dimuat = posisi.filter((p) => tersedia.has(p.signatureFile));
          setPlacements(dimuat.map((p) => ({
            id: idPlacement(),
            signatureFile: p.signatureFile,
            page: p.signaturePage,
            x: p.signatureXRatio,
            y: p.signatureYRatio,
            width: p.signatureWidthRatio,
            height: p.signatureHeightRatio,
          })));
          if (dimuat[0]) setSignatureFile(dimuat[0].signatureFile);
          setInkStrokes((lama.annotations ?? []).map((a) => ({ id: idPlacement(), ...a })));
          setTextAnnotations((lama.textAnnotations ?? []).map((t) => ({ id: idPlacement(), ...t })));
          setModeEdit({
            hilang: posisi.length - dimuat.length,
            tanpaCoretan: lama.annotations == null,
          });
        }
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Gagal memuat approval"),
      )
      .finally(() => setLoading(false));
  }, [documentId, mode, projectId, tipe]);

  useEffect(() => {
    let active = true;
    Promise.all(
      signatures.map(async (signature) => [
        signature.filename,
        await previewTandaTanganTanpaMargin(signature.path),
      ] as const),
    ).then((entries) => {
      if (active) setSignaturePreviews(Object.fromEntries(entries));
    });
    return () => { active = false; };
  }, [signatures]);

  // Saat mengedit tanda tangan dokumen yang sudah di-approve, tampilkan PDF asli
  // (sebelum ditandatangani); tanda tangan lama dimuat sebagai kotak yang bisa diedit.
  const pdfUrl = modeEdit && detail?.item.latestApproval?.sourceFilePath
    ? detail.item.latestApproval.sourceFilePath
    : detail?.item.effectiveFileUrl ?? detail?.item.fileUrl;

  useEffect(() => {
    if (!detail?.canSign || !pdfUrl) return;
    let active = true;

    async function loadPdf() {
      try {
        setRendering(true);
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const loaded = await pdfjs.getDocument(urlFileEprom(pdfUrl!)).promise;

        if (!active) {
          await loaded.destroy();
          return;
        }
        pdfRef.current = loaded;
        setPdfDok(loaded);
        setPageCount(loaded.numPages);
        setPage(1);
      } catch {
        setError("Preview PDF gagal dimuat.");
      } finally {
        if (active) setRendering(false);
      }
    }

    void loadPdf();
    return () => {
      active = false;
      void pdfRef.current?.destroy?.();
      pdfRef.current = null;
      setPdfDok(null);
    };
  }, [detail?.canSign, pdfUrl]);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  // Muat layar: hitung zoom supaya halaman aktif pas selebar area tampilan,
  // dan hitung ulang setiap kali lebar area berubah (HP diputar, jendela
  // diubah ukurannya). Posisi tanda tangan disimpan dalam rasio halaman, jadi
  // zoom tidak memengaruhi hasil akhir PDF.
  useEffect(() => {
    const pdf = pdfRef.current;
    const area = canvasAreaRef.current;
    if (!modeMuat || !pdf || !area || page < 1 || pageCount < 1) return;
    const activePdf = pdf;
    const activeArea = area;
    let aktif = true;

    async function muatkan() {
      const halaman = await activePdf.getPage(page);
      const lebarAsli = halaman.getViewport({ scale: 1.5 }).width;
      const lebarArea = activeArea.clientWidth - 16;
      if (!aktif || lebarArea <= 0 || lebarAsli <= 0) return;
      const target = Math.min(
        1,
        Math.max(ZOOM_MIN, Math.floor((lebarArea / lebarAsli) * 100) / 100),
      );
      setZoom((sekarang) => (Math.abs(sekarang - target) < 0.01 ? sekarang : target));
    }

    void muatkan().catch(() => undefined);
    const pengamat = new ResizeObserver(() => {
      void muatkan().catch(() => undefined);
    });
    pengamat.observe(activeArea);
    return () => {
      aktif = false;
      pengamat.disconnect();
    };
  }, [modeMuat, page, pageCount]);

  // Cubit dua jari di area PDF = zoom in/out. Selama dicubit, halaman hanya
  // diskalakan dengan CSS (ringan); begitu jari dilepas, PDF digambar ulang
  // pada zoom baru supaya tetap tajam.
  useEffect(() => {
    const area = canvasAreaRef.current;
    if (!area) return;
    const activeArea = area;
    let jarakAwal = 0;
    let skala = 1;
    const jarak = (sentuhan: TouchList) =>
      Math.hypot(
        sentuhan[0].clientX - sentuhan[1].clientX,
        sentuhan[0].clientY - sentuhan[1].clientY,
      );

    function mulai(event: TouchEvent) {
      if (event.touches.length !== 2) return;
      jarakAwal = jarak(event.touches);
      skala = 1;
    }

    function gerak(event: TouchEvent) {
      if (event.touches.length !== 2 || !jarakAwal) return;
      // Cegah browser ikut zoom seluruh halaman web.
      event.preventDefault();
      const dasar = zoomRef.current;
      skala = Math.min(
        ZOOM_MAKS / dasar,
        Math.max(ZOOM_MIN / dasar, jarak(event.touches) / jarakAwal),
      );
      const surface = surfaceRef.current;
      if (surface) {
        surface.style.transformOrigin = "top center";
        surface.style.transform = `scale(${skala})`;
      }
    }

    function selesai(event: TouchEvent) {
      if (!jarakAwal || event.touches.length >= 2) return;
      jarakAwal = 0;
      const surface = surfaceRef.current;
      if (surface) surface.style.transform = "";
      if (Math.abs(skala - 1) > 0.02) {
        setModeMuat(false);
        setZoom(Math.round(zoomRef.current * skala * 100) / 100);
      }
    }

    activeArea.addEventListener("touchstart", mulai, { passive: true });
    activeArea.addEventListener("touchmove", gerak, { passive: false });
    activeArea.addEventListener("touchend", selesai);
    activeArea.addEventListener("touchcancel", selesai);
    return () => {
      activeArea.removeEventListener("touchstart", mulai);
      activeArea.removeEventListener("touchmove", gerak);
      activeArea.removeEventListener("touchend", selesai);
      activeArea.removeEventListener("touchcancel", selesai);
    };
  }, [loading, detail?.canSign]);

  useEffect(() => {
    const pdf = pdfRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || page < 1) return;
    const activePdf = pdf;
    const activeCanvas = canvas;
    let active = true;
    let renderTask: RenderTask | undefined;

    async function renderPage() {
      setRendering(true);
      const pdfPage = await activePdf.getPage(page);
      const viewport = pdfPage.getViewport({ scale: 1.5 * zoom });
      const context = activeCanvas.getContext("2d");
      if (!context || !active) return;
      activeCanvas.width = viewport.width;
      activeCanvas.height = viewport.height;
      renderTask = pdfPage.render({
        canvas: activeCanvas,
        canvasContext: context,
        viewport,
      });
      await renderTask.promise;
      if (active) setRendering(false);
    }

    void renderPage().catch((err: { name?: string }) => {
      if (active && err?.name !== "RenderingCancelledException") {
        setError("Halaman PDF gagal ditampilkan.");
        setRendering(false);
      }
    });
    return () => {
      active = false;
      renderTask?.cancel?.();
    };
  }, [page, pageCount, zoom]);

  function tempatkanTandaTangan() {
    if (!signatureFile) return;
    const placement: Placement = {
      id: idPlacement(),
      signatureFile,
      page,
      ...DEFAULT_PLACEMENT,
    };
    setPlacements((current) => [...current, placement]);
    setSelectedPlacementId(placement.id);
  }

  function tempatkanDiSemuaHalaman() {
    if (!signatureFile || pageCount < 1) return;
    const acuan =
      placements.find((item) => item.id === selectedPlacementId) ??
      DEFAULT_PLACEMENT;
    const tambahan = Array.from({ length: pageCount }, (_, index) => ({
      id: idPlacement(),
      signatureFile,
      page: index + 1,
      x: acuan.x,
      y: acuan.y,
      width: acuan.width,
      height: acuan.height,
    }));
    setPlacements((current) => [...current, ...tambahan]);
    setSelectedPlacementId(tambahan[page - 1]?.id ?? null);
  }

  // Menyamakan posisi dan ukuran tanda tangan terpilih ke seluruh halaman:
  // halaman yang sudah punya tanda tangan yang sama dipindah ke posisi acuan,
  // halaman yang belum punya ditambahkan. Berguna untuk berkas yang tanda
  // tangannya selalu di tempat yang sama pada setiap halaman.
  function samakanPosisiSemuaHalaman() {
    const acuan = placements.find((item) => item.id === selectedPlacementId);
    if (!acuan || pageCount < 1) return;

    setPlacements((current) => {
      const hasil = current.map((item) =>
        item.signatureFile === acuan.signatureFile
          ? { ...item, x: acuan.x, y: acuan.y, width: acuan.width, height: acuan.height }
          : item,
      );
      const halamanAda = new Set(
        hasil
          .filter((item) => item.signatureFile === acuan.signatureFile)
          .map((item) => item.page),
      );
      for (let halaman = 1; halaman <= pageCount; halaman += 1) {
        if (halamanAda.has(halaman)) continue;
        hasil.push({
          id: idPlacement(),
          signatureFile: acuan.signatureFile,
          page: halaman,
          x: acuan.x,
          y: acuan.y,
          width: acuan.width,
          height: acuan.height,
        });
      }
      return hasil;
    });
  }

  function bukaHalaman(target: number) {
    const halaman = Math.max(1, Math.min(pageCount || 1, target));
    setPage(halaman);
    const padaHalaman = placements.filter((item) => item.page === halaman);
    setSelectedPlacementId(
      padaHalaman[padaHalaman.length - 1]?.id ?? null,
    );
    if (canvasAreaRef.current) canvasAreaRef.current.scrollTop = 0;
  }

  function hapusPlacementTerpilih() {
    if (!selectedPlacementId) return;
    setPlacements((current) =>
      current.filter((item) => item.id !== selectedPlacementId),
    );
    setSelectedPlacementId(null);
  }

  function hapusSemuaPlacement() {
    setPlacements([]);
    setSelectedPlacementId(null);
  }

  function mulaiCoret(event: React.PointerEvent<SVGSVGElement>) {
    if (!inkMode || event.button !== 0 || !surfaceRef.current) return;
    event.preventDefault();
    if (eraserMode) {
      setInkStrokes((items) => {
        const current = items.filter((item) => item.page === page);
        const target = current[current.length - 1];
        return target ? items.filter((item) => item.id !== target.id) : items;
      });
      return;
    }
    const rect = surfaceRef.current.getBoundingClientRect();
    const point = `${(((event.clientX - rect.left) / rect.width) * 100).toFixed(2)},${(((event.clientY - rect.top) / rect.height) * 100).toFixed(2)}`;
    inkRef.current = { id: idPlacement(), page, color: inkColor, width: inkWidth, points: point };
    (event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
    setInkStrokes((items) => [...items, inkRef.current!]);
  }

  function lanjutCoret(event: React.PointerEvent<SVGSVGElement>) {
    const stroke = inkRef.current;
    if (!stroke || !surfaceRef.current) return;
    const rect = surfaceRef.current.getBoundingClientRect();
    const point = `${(((event.clientX - rect.left) / rect.width) * 100).toFixed(2)},${(((event.clientY - rect.top) / rect.height) * 100).toFixed(2)}`;
    if (stroke.points.endsWith(` ${point}`) || stroke.points === point) return;
    const next = { ...stroke, points: `${stroke.points} ${point}` };
    inkRef.current = next;
    setInkStrokes((items) => items.map((item) => item.id === stroke.id ? next : item));
  }

  function selesaiCoret() { inkRef.current = null; }

  /** Hapus coretan terakhir di halaman yang sedang dibuka. */
  function urungkanCoretan() {
    setInkStrokes((items) => {
      const diHalaman = items.filter((item) => item.page === page);
      const terakhir = diHalaman[diHalaman.length - 1];
      return terakhir ? items.filter((item) => item.id !== terakhir.id) : items;
    });
  }

  function tambahTeks() {
    const text = window.prompt("Tulis komentar pada PDF:");
    if (!text?.trim()) return;
    setTextAnnotations((items) => [...items, { id: idPlacement(), page, text: text.trim(), x: 0.12, y: 0.18, rotation: 0, size: 16 }]);
  }

  function geserTeks(event: React.PointerEvent<HTMLDivElement>, id: string) {
    if (!surfaceRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedTextId(id);
    const rect = surfaceRef.current.getBoundingClientRect();
    const elemenTeks = event.currentTarget;
    const lebarTeks = elemenTeks.offsetWidth / rect.width;
    const tinggiTeks = elemenTeks.offsetHeight / rect.height;
    const batasKanan = Math.max(0, 1 - lebarTeks);
    const batasBawah = Math.max(0, 1 - tinggiTeks);
    const startX = event.clientX;
    const startY = event.clientY;
    const original = textAnnotations.find((item) => item.id === id);
    if (!original) return;
    const move = (pointer: PointerEvent) => {
      setTextAnnotations((items) => items.map((item) => item.id === id ? {
        ...item,
        x: Math.max(0, Math.min(batasKanan, original.x + (pointer.clientX - startX) / rect.width)),
        y: Math.max(0, Math.min(batasBawah, original.y + (pointer.clientY - startY) / rect.height)),
      } : item));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function ubahTeks(event: React.PointerEvent<HTMLSpanElement>, id: string, mode: "resize" | "rotate") {
    event.preventDefault(); event.stopPropagation();
    const item = textAnnotations.find((value) => value.id === id); const surface = surfaceRef.current;
    if (!item || !surface) return;
    const rect = surface.getBoundingClientRect(); const startX = event.clientX; const startY = event.clientY;
    const move = (pointer: PointerEvent) => setTextAnnotations((items) => items.map((value) => {
      if (value.id !== id) return value;
      if (mode === "resize") return { ...value, size: Math.max(8, Math.min(72, item.size + (pointer.clientX - startX) * 0.12)) };
      const cx = rect.left + item.x * rect.width; const cy = rect.top + item.y * rect.height;
      const startAngle = Math.atan2(startY - cy, startX - cx); const angle = Math.atan2(pointer.clientY - cy, pointer.clientX - cx);
      return { ...value, rotation: item.rotation + ((angle - startAngle) * 180) / Math.PI };
    }));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  }

  function samakanUkuranSemua() {
    const selected = placements.find(
      (item) => item.id === selectedPlacementId,
    );
    if (!selected) return;

    setPlacements((current) =>
      current.map((item) => ({
        ...item,
        width: selected.width,
        height: selected.height,
      })),
    );
  }

  function pindahkanTandaTangan(event: React.PointerEvent<HTMLDivElement>) {
    const placement = placements.find(
      (item) => item.id === selectedPlacementId && item.page === page,
    );
    if (!placement || !surfaceRef.current) return;
    if (event.button !== 0) return;
    // Di layar sentuh, menyentuh PDF (untuk scroll/zoom) tidak boleh memindahkan
    // tanda tangan. Di HP tanda tangan dipindah dengan menggesernya langsung.
    if (event.pointerType !== "mouse") return;

    const rect = surfaceRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pointerX = (event.clientX - rect.left) / rect.width;
    const pointerY = (event.clientY - rect.top) / rect.height;

    setPlacements((current) =>
      current.map((item) =>
        item.id === placement.id
          ? {
              ...item,
              x: posisiBebas(pointerX, item.width / 2),
              y: posisiBebas(pointerY, item.height / 2),
            }
          : item,
      ),
    );
  }

  function mulaiGeser(
    event: React.PointerEvent,
    placementId: string,
    mode: "drag" | "resize",
  ) {
    const placement = placements.find((item) => item.id === placementId);
    if (!placement || !surfaceRef.current) return;
    event.preventDefault();
    event.stopPropagation();

    const captureTarget = event.currentTarget as HTMLElement;
    const pointerId = event.pointerId;
    const rect = surfaceRef.current.getBoundingClientRect();
    const scrollContainer = canvasAreaRef.current;
    const start = placement;
    const grabOffsetX = (event.clientX - rect.left) / rect.width - start.x;
    const grabOffsetY = (event.clientY - rect.top) / rect.height - start.y;

    captureTarget.setPointerCapture(pointerId);
    setSelectedPlacementId(placementId);

    let lastPointer: PointerEvent | null = null;
    let autoScrollFrame = 0;

    function perbaruiPosisi(pointer: PointerEvent) {
      // Posisi halaman berubah ketika viewer ikut scroll. Baca ulang rect supaya
      // koordinat pointer selalu dihitung terhadap halaman yang sedang terlihat.
      const currentSurface = surfaceRef.current;
      if (!currentSurface) return;
      const currentRect = currentSurface.getBoundingClientRect();
      if (!currentRect.width || !currentRect.height) return;
      const pointerX = (pointer.clientX - currentRect.left) / currentRect.width;
      const pointerY = (pointer.clientY - currentRect.top) / currentRect.height;

      setPlacements((current) =>
        current.map((item) => {
          if (item.id !== placementId) return item;
          if (mode === "drag") {
            return {
              ...start,
              x: posisiBebas(pointerX, grabOffsetX),
              y: posisiBebas(pointerY, grabOffsetY),
            };
          }

          const scaleX = (pointerX - start.x) / start.width;
          const scaleY = (pointerY - start.y) / start.height;
          const requestedScale =
            scaleX < 1 || scaleY < 1
              ? Math.min(scaleX, scaleY)
              : Math.max(scaleX, scaleY);
          // Tidak dibatasi oleh ukuran atau tepi halaman. Nilai minimum teknis
          // hanya mencegah dimensi nol/negatif yang tidak valid untuk PDF.
          const scale = Math.max(0.001, requestedScale);

          return {
            ...start,
            width: start.width * scale,
            height: start.height * scale,
          };
        }),
      );
    }

    function scrollSaatDiTepi() {
      if (!scrollContainer || !lastPointer) {
        autoScrollFrame = window.requestAnimationFrame(scrollSaatDiTepi);
        return;
      }

      const scrollRect = scrollContainer.getBoundingClientRect();
      const batasScroll = Math.min(90, Math.max(48, scrollRect.height * 0.12));
      let scrollDelta = 0;

      if (lastPointer.clientY > scrollRect.bottom - batasScroll) {
        const jarak = Math.min(
          batasScroll,
          lastPointer.clientY - (scrollRect.bottom - batasScroll),
        );
        scrollDelta = Math.max(8, Math.round((jarak / batasScroll) * 28));
      } else if (lastPointer.clientY < scrollRect.top + batasScroll) {
        const jarak = Math.min(
          batasScroll,
          scrollRect.top + batasScroll - lastPointer.clientY,
        );
        scrollDelta = -Math.max(8, Math.round((jarak / batasScroll) * 28));
      }

      if (scrollDelta !== 0) {
        const sebelum = scrollContainer.scrollTop;
        scrollContainer.scrollTop += scrollDelta;
        if (scrollContainer.scrollTop !== sebelum) {
          perbaruiPosisi(lastPointer);
        }
      }

      autoScrollFrame = window.requestAnimationFrame(scrollSaatDiTepi);
    }

    function move(pointer: PointerEvent) {
      if (pointer.pointerId !== pointerId) return;
      pointer.preventDefault();
      lastPointer = pointer;
      perbaruiPosisi(pointer);
    }

    function selesai(pointer: PointerEvent) {
      if (pointer.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", selesai);
      window.removeEventListener("pointercancel", selesai);
      window.cancelAnimationFrame(autoScrollFrame);
      lastPointer = null;

      if (captureTarget.hasPointerCapture(pointerId)) {
        captureTarget.releasePointerCapture(pointerId);
      }
    }

    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", selesai);
    window.addEventListener("pointercancel", selesai);
    autoScrollFrame = window.requestAnimationFrame(scrollSaatDiTepi);
  }

  async function approve() {
    if (!signatureFile) return;
    const penempatanEfektif = placements.length > 0 ? placements : [{
      id: idPlacement(),
      signatureFile,
      page,
      ...DEFAULT_PLACEMENT,
    }];
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        placements: penempatanEfektif.map((placement) => ({
          signatureFile: placement.signatureFile,
          signaturePage: placement.page,
          signatureXRatio: placement.x,
          signatureYRatio: placement.y,
          signatureWidthRatio: placement.width,
          signatureHeightRatio: placement.height,
        })),
        // ID hanya dipakai untuk memilih/menggeser anotasi di browser.
        // Backend memakai whitelist ketat, jadi jangan ikut mengirim ID lokal.
        annotations: inkStrokes.map(({ page, color, width, points }) => ({
          page,
          color,
          width,
          points: normalisasiTitikCoretan(points),
        })),
        textAnnotations: textAnnotations.map(
          ({ page, text, x, y, rotation, size }) => ({
            page,
            text,
            x,
            y,
            rotation,
            size,
          }),
        ),
      };
      if (mode === "financial") await epromApi.financial.approveDenganTandaTangan(documentId, payload);
      else await epromApi.engineer.approveDenganTandaTangan(tipe, documentId, payload);
      window.dispatchEvent(new Event("eprom-engineer-updated"));
      router.push(mode === "financial" ? `/civil/project/financial/${projectId}` : tipe === "checklist-tahapan" ? `/civil/project/konstruksi/${projectId}?tab=checklist-tahapan` : `/civil/project/engineer/${projectId}?tab=${tipe}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval gagal diproses");
    } finally {
      setSubmitting(false);
    }
  }

  async function reject() {
    const komentar = catatanRevisi;
    if (!komentar.trim()) {
      setError("Tulis catatan revisi terlebih dahulu.");
      return;
    }
    setSubmitting(true); setError(null);
    try {
      const annotations = inkStrokes.map(({ page, color, width, points }) => ({
          page,
          color,
          width,
          points: normalisasiTitikCoretan(points),
        }));
      const texts = textAnnotations.map(({ page, text, x, y, rotation, size }) => ({
          page,
          text,
          x,
          y,
          rotation,
          size,
        }));
      if (mode === "financial") await epromApi.financial.review(documentId, "REJECTED", komentar.trim(), annotations, texts);
      else await epromApi.engineer.reject(tipe, documentId, komentar.trim(), annotations, texts);
      window.dispatchEvent(new Event("eprom-engineer-updated"));
      router.push(mode === "financial" ? `/civil/project/financial/${projectId}` : tipe === "checklist-tahapan" ? `/civil/project/konstruksi/${projectId}?tab=checklist-tahapan` : `/civil/project/engineer/${projectId}?tab=${tipe}`);
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Dokumen gagal ditolak"); }
    finally { setSubmitting(false); }
  }

  async function approveTanpaTtd() {
    if (!confirm("Approve dokumen ini tanpa menempel tanda tangan?")) return;
    setSubmitting(true);
    setError(null);
    try {
      if (mode === "financial") await epromApi.financial.approveTanpaTandaTangan(documentId);
      else await epromApi.engineer.approveTanpaTandaTangan(tipe, documentId);
      window.dispatchEvent(new Event("eprom-engineer-updated"));
      router.push(mode === "financial" ? `/civil/project/financial/${projectId}` : tipe === "checklist-tahapan" ? `/civil/project/konstruksi/${projectId}?tab=checklist-tahapan` : `/civil/project/engineer/${projectId}?tab=${tipe}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval gagal diproses");
    } finally {
      setSubmitting(false);
    }
  }

  const selectedPlacement = placements.find(
    (item) => item.id === selectedPlacementId,
  );
  const backUrl = mode === "financial"
    ? `/civil/project/financial/${projectId}`
    : tipe === "checklist-tahapan"
    ? `/civil/project/konstruksi/${projectId}?tab=checklist-tahapan`
    : `/civil/project/engineer/${projectId}?tab=${tipe}`;

  const statusLabel =
    detail?.item.status === "APPROVED"
      ? "Disetujui"
      : detail?.item.status === "REJECTED"
      ? "Diminta Revisi"
      : "Menunggu Approval";
  const halamanBerTtd = new Set(placements.map((item) => item.page));
  const alatAktif: "pilih" | "coret" | "hapus" = !inkMode ? "pilih" : eraserMode ? "hapus" : "coret";
  const pilihAlat = (alat: "pilih" | "coret" | "hapus") => {
    setInkMode(alat !== "pilih");
    setEraserMode(alat === "hapus");
  };
  const coretanHalamanIni = inkStrokes.filter((stroke) => stroke.page === page).length;

  if (loading)
    return <p className={styles.stateText}>Memuat Review & Approval...</p>;
  if (!detail) {
    return (
      <div className={styles.stateText}>
        <p>{error ?? "Dokumen tidak ditemukan."}</p>
        <Link href={backUrl}>Kembali</Link>
      </div>
    );
  }

  const tombolKeputusan = (
    <div className={styles.decision}>
      {detail.canSign && (
        <>
          <button
            type="button"
            className={styles.approveButton}
            onClick={approve}
            disabled={!signatureFile || submitting}
          >
            <Check size={18} />
            {submitting ? "Memproses PDF..." : detail.item.status === "APPROVED" ? "Simpan Tanda Tangan" : "Setujui & Tanda Tangani"}
          </button>
          {placements.length === 0 && signatureFile && (
            <p className={styles.decisionHint}>
              Belum ditempel — tanda tangan otomatis diletakkan di kanan bawah halaman {page}.
            </p>
          )}
        </>
      )}
      <div className={styles.decisionRow}>
        <button
          type="button"
          className={styles.dangerOutline}
          onClick={() => { setError(null); setRevisiMode(true); }}
          disabled={submitting}
        >
          Minta Revisi
        </button>
        {detail.item.status !== "APPROVED" && (
          <button
            type="button"
            className={detail.canSign ? styles.secondaryButton : styles.approveButton}
            onClick={approveTanpaTtd}
            disabled={submitting}
          >
            {submitting ? "Memproses..." : "Setujui tanpa TTD"}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <Link href={backUrl} className={styles.backButton}>
          <ChevronLeft size={18} /> Kembali
        </Link>
        <div className={styles.titleBlock}>
          <div className={styles.titleRow}>
            <h1>
              {detail.project.namaProject} · {detail.documentLabel}
            </h1>
            <span className={`${styles.status} ${styles[`status_${detail.item.status}`] ?? ""}`}>
              {statusLabel}
            </span>
          </div>
          <p>
            {namaPekerjaan(detail)} · {detail.project.kontrak.nomorKontrak} ·{" "}
            {detail.project.kontrak.vendor.namaVendor} · diunggah{" "}
            {formatWaktuWITA(detail.item.createdAt)}
          </p>
        </div>
        {pdfUrl && (
          <a href={urlFileEprom(pdfUrl)} target="_blank" rel="noreferrer" className={styles.fileChip}>
            <FileText size={16} />
            <span>{detail.item.originalFileName ?? "Lihat file"}</span>
          </a>
        )}
      </header>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.workspace}>
        {detail.canSign ? (
          <>
            {pageCount > 1 && (
              <>
              <nav
                className={styles.pageRail}
                aria-label="Halaman dokumen"
                style={{ "--lebar-miniatur": `${lebarMiniatur}px` } as React.CSSProperties}
              >
                <div className={styles.railHead}>
                  <span className={styles.railTitle}>{pageCount} halaman</span>
                  <span className={styles.railZoom}>
                    <button
                      type="button"
                      onClick={() => setLebarMiniatur(lebarMiniatur - LANGKAH_MINIATUR)}
                      disabled={lebarMiniatur <= LEBAR_MINIATUR_MIN}
                      aria-label="Perkecil miniatur"
                      title="Perkecil miniatur"
                    >
                      <Minus size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLebarMiniatur(lebarMiniatur + LANGKAH_MINIATUR)}
                      disabled={lebarMiniatur >= LEBAR_MINIATUR_MAKS}
                      aria-label="Perbesar miniatur"
                      title="Perbesar miniatur"
                    >
                      <Plus size={13} />
                    </button>
                  </span>
                </div>
                {Array.from({ length: pageCount }, (_, index) => index + 1).map((nomor) => (
                  <button
                    key={nomor}
                    type="button"
                    className={`${styles.railItem} ${nomor === page ? styles.railItemActive : ""}`}
                    onClick={() => bukaHalaman(nomor)}
                    aria-label={`Buka halaman ${nomor}${halamanBerTtd.has(nomor) ? " (sudah ditandatangani)" : ""}`}
                    aria-current={nomor === page ? "page" : undefined}
                  >
                    <span className={styles.railSheet} aria-hidden="true">
                      <MiniaturHalaman pdf={pdfDok} nomor={nomor} lebar={lebarMiniatur} />
                      {halamanBerTtd.has(nomor) && (
                        <span className={styles.railCheck}><Check size={11} strokeWidth={3} /></span>
                      )}
                    </span>
                    {nomor}
                  </button>
                ))}
              </nav>
              <div
                className={styles.railHandle}
                role="separator"
                aria-orientation="vertical"
                aria-label="Seret untuk mengubah lebar panel halaman"
                title="Seret untuk mengubah lebar panel halaman"
                onPointerDown={mulaiSeretPanel}
                onDoubleClick={() => setLebarMiniatur(LEBAR_MINIATUR_AWAL)}
              />
              </>
            )}

            <section className={styles.viewer}>
              <div className={styles.toolbar} role="toolbar" aria-label="Alat anotasi">
                <div className={styles.toolGroup}>
                  <button type="button" className={`${styles.tool} ${alatAktif === "pilih" ? styles.toolActive : ""}`} aria-pressed={alatAktif === "pilih"} onClick={() => pilihAlat("pilih")}>
                    <MousePointer2 size={16} /> Pilih
                  </button>
                  <button type="button" className={`${styles.tool} ${alatAktif === "coret" ? styles.toolActive : ""}`} aria-pressed={alatAktif === "coret"} onClick={() => pilihAlat("coret")}>
                    <PenLine size={16} /> Coret
                  </button>
                  <button type="button" className={styles.tool} onClick={tambahTeks}>
                    <Type size={16} /> Teks
                  </button>
                  <button type="button" className={`${styles.tool} ${alatAktif === "hapus" ? styles.toolActive : ""}`} aria-pressed={alatAktif === "hapus"} onClick={() => pilihAlat("hapus")} title="Klik pada PDF untuk menghapus coretan terakhir di halaman ini">
                    <Eraser size={16} /> Hapus
                  </button>
                </div>

                {alatAktif === "coret" && (
                  <div className={styles.toolGroup}>
                    {WARNA_CORETAN.map((warna) => (
                      <button
                        key={warna.nilai}
                        type="button"
                        className={`${styles.swatch} ${inkColor === warna.nilai ? styles.swatchActive : ""}`}
                        onClick={() => setInkColor(warna.nilai)}
                        aria-label={`Warna ${warna.nama}`}
                        aria-pressed={inkColor === warna.nilai}
                      >
                        <span style={{ background: warna.nilai }} />
                      </button>
                    ))}
                    <label className={styles.customColor} title="Warna lain">
                      <input type="color" value={inkColor} onChange={(event) => setInkColor(event.target.value)} aria-label="Warna lain" />
                    </label>
                    <select className={styles.penSelect} value={inkWidth} onChange={(event) => setInkWidth(Number(event.target.value))} aria-label="Jenis pena">
                      <option value={0.2}>Tipis</option>
                      <option value={0.35}>Sedang</option>
                      <option value={0.6}>Tebal</option>
                      <option value={1}>Stabilo</option>
                    </select>
                  </div>
                )}

                <div className={styles.toolGroup}>
                  {selectedTextId && (
                    <button type="button" className={styles.tool} onClick={() => { setTextAnnotations((items) => items.filter((item) => item.id !== selectedTextId)); setSelectedTextId(null); }}>
                      <Trash2 size={16} /> Hapus teks
                    </button>
                  )}
                  <button type="button" className={styles.tool} onClick={urungkanCoretan} disabled={coretanHalamanIni === 0} title="Hapus coretan terakhir di halaman ini">
                    <Undo2 size={16} /> Urungkan
                  </button>
                  <button type="button" className={styles.tool} onClick={() => setInkStrokes((items) => items.filter((item) => item.page !== page))} disabled={coretanHalamanIni === 0} title="Hapus semua coretan di halaman ini">
                    <RotateCcw size={15} /> Reset
                  </button>
                </div>
              </div>

              <div ref={canvasAreaRef} className={styles.canvasArea}>
                <div
                  ref={surfaceRef}
                  className={styles.pageSurface}
                  onPointerDown={pindahkanTandaTangan}
                  title={
                    selectedPlacement?.page === page
                      ? "Klik pada PDF untuk memindahkan tanda tangan"
                      : undefined
                  }
                >
                  <canvas ref={canvasRef} className={styles.canvas} />
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ pointerEvents: inkMode ? "auto" : "none" }} className={styles.inkLayer} onPointerDown={mulaiCoret} onPointerMove={lanjutCoret} onPointerUp={selesaiCoret} onPointerCancel={selesaiCoret}>
                    {inkStrokes.filter((stroke) => stroke.page === page).map((stroke) => <polyline key={stroke.id} points={stroke.points} fill="none" stroke={stroke.color} strokeWidth={stroke.width} strokeLinecap="round" strokeLinejoin="round" />)}
                  </svg>
                  {textAnnotations.filter((item) => item.page === page).map((item) => <div key={item.id} className={`${styles.textAnnotation} ${selectedTextId === item.id ? styles.textAnnotationActive : ""}`} onPointerDown={(event) => geserTeks(event, item.id)} onDoubleClick={() => { const text = window.prompt("Edit komentar:", item.text); if (text?.trim()) setTextAnnotations((items) => items.map((current) => current.id === item.id ? { ...current, text: text.trim() } : current)); }} style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, fontSize: item.size, transform: `rotate(${item.rotation}deg)` }}><span>{item.text}</span>{selectedTextId === item.id && <><span className={styles.textRotateHandle} onPointerDown={(event) => ubahTeks(event, item.id, "rotate")} /> <span className={styles.textResizeHandle} onPointerDown={(event) => ubahTeks(event, item.id, "resize")} /></>}</div>)}
                  {placements
                    .filter((placement) => placement.page === page)
                    .map((placement) => {
                      const signature = signatures.find(
                        (item) => item.filename === placement.signatureFile,
                      );
                      if (!signature) return null;
                      const active = placement.id === selectedPlacementId;

                      return (
                        <div
                          key={placement.id}
                          className={`${styles.signatureOverlay} ${
                            active ? styles.signatureOverlayActive : ""
                          }`}
                          style={{
                            left: `${placement.x * 100}%`,
                            top: `${placement.y * 100}%`,
                            width: `${placement.width * 100}%`,
                            height: `${placement.height * 100}%`,
                          }}
                          onPointerDown={(event) =>
                            mulaiGeser(event, placement.id, "drag")
                          }
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img loading="lazy" decoding="async"
                            src={signaturePreviews[signature.filename] ?? urlFileEprom(signature.path)}
                            alt={`Tanda tangan ${signature.name}`}
                            draggable={false}
                          />
                          {active && (
                            <>
                              <button
                                type="button"
                                className={styles.signatureDelete}
                                aria-label="Hapus tanda tangan ini"
                                onPointerDown={(event) => event.stopPropagation()}
                                onClick={hapusPlacementTerpilih}
                              >
                                <X size={14} strokeWidth={2.6} />
                              </button>
                              <button
                                type="button"
                                className={styles.signatureResize}
                                aria-label="Ubah ukuran tanda tangan"
                                onPointerDown={(event) => {
                                  event.stopPropagation();
                                  mulaiGeser(event, placement.id, "resize");
                                }}
                              />
                            </>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className={styles.pager}>
                <button type="button" onClick={() => bukaHalaman(page - 1)} disabled={page <= 1} aria-label="Halaman sebelumnya">
                  <ChevronLeft size={18} />
                </button>
                <label className={styles.pageJump}>
                  <span className={styles.hideSmall}>Halaman</span>
                  <input
                    type="number"
                    min={1}
                    max={pageCount || 1}
                    value={page}
                    onChange={(event) => bukaHalaman(Number(event.target.value))}
                  />
                  dari {pageCount || "..."}
                </label>
                <button type="button" onClick={() => bukaHalaman(page + 1)} disabled={!pageCount || page >= pageCount} aria-label="Halaman berikutnya">
                  <ChevronRight size={18} />
                </button>
                <span className={styles.pagerDivider} aria-hidden="true" />
                <button type="button" onClick={() => { setModeMuat(false); setZoom((value) => Math.max(ZOOM_MIN, +(value - 0.25).toFixed(2))); }} disabled={zoom <= ZOOM_MIN} aria-label="Perkecil"><Minus size={16} /></button>
                <span className={styles.zoomValue}>{Math.round(zoom * 100)}%</span>
                <button type="button" onClick={() => { setModeMuat(false); setZoom((value) => Math.min(ZOOM_MAKS, +(value + 0.25).toFixed(2))); }} disabled={zoom >= ZOOM_MAKS} aria-label="Perbesar"><Plus size={16} /></button>
                <button type="button" className={modeMuat ? styles.pagerOn : undefined} onClick={() => setModeMuat(true)} aria-pressed={modeMuat} aria-label="Muat selebar layar" title="Muat selebar layar"><Maximize2 size={15} /></button>
                {rendering && <small>Memuat halaman...</small>}
              </div>
            </section>
          </>
        ) : (
          <section className={styles.unsupported}>
            <h2>Dokumen tidak dapat ditandatangani</h2>
            <p>Tanda tangan hanya dapat ditempatkan pada dokumen PDF. Dokumen ini tetap bisa disetujui tanpa tanda tangan, atau dikembalikan untuk revisi.</p>
            {pdfUrl && (
              <a href={urlFileEprom(pdfUrl)} target="_blank" rel="noreferrer">
                Lihat / unduh file
              </a>
            )}
          </section>
        )}

        <aside className={styles.panel}>
          {revisiMode ? (
            <div className={styles.revisi}>
              <h2>Minta revisi ke vendor</h2>
              <p>Coretan dan teks yang Anda buat di dokumen ikut terkirim. Tulis poin yang harus diperbaiki.</p>
              <label htmlFor="catatan-revisi">Catatan revisi</label>
              <textarea
                id="catatan-revisi"
                rows={6}
                value={catatanRevisi}
                onChange={(event) => setCatatanRevisi(event.target.value)}
                placeholder="Contoh: Halaman 2 — skala detail bak kontrol belum sesuai, mohon disesuaikan."
                autoFocus
              />
              <button type="button" className={styles.dangerButton} onClick={reject} disabled={submitting || !catatanRevisi.trim()}>
                {submitting ? "Mengirim..." : "Kirim Permintaan Revisi"}
              </button>
              <button type="button" className={styles.secondaryButton} onClick={() => setRevisiMode(false)} disabled={submitting}>
                Batal
              </button>
            </div>
          ) : detail.canSign ? (
            <>
              {modeEdit && (
                <div className={styles.editNotice}>
                  <b>Mode edit tanda tangan.</b> Tanda tangan sebelumnya sudah dimuat ulang. Geser, ubah ukuran, atau hapus,
                  lalu klik <b>Simpan Tanda Tangan</b>. PDF dibuat ulang dari file asli, jadi tanda tangan lama tidak menumpuk.
                  {modeEdit.hilang > 0 && (
                    <><br />{modeEdit.hilang} tanda tangan lama tidak dimuat karena file tanda tangannya sudah tidak tersedia.</>
                  )}
                  {modeEdit.tanpaCoretan && (
                    <><br />Coretan/teks dari approval sebelum pembaruan ini tidak tersimpan terpisah, jadi tidak ikut dimuat. Tambahkan lagi bila perlu.</>
                  )}
                </div>
              )}
              <section className={styles.step}>
                <h2><span className={styles.stepNumber}>1</span> Pilih tanda tangan</h2>
                {signatures.length === 0 ? (
                  <p className={styles.muted}>Tidak ada tanda tangan tersedia.</p>
                ) : (
                  <div className={styles.signerList} role="radiogroup" aria-label="Pilih tanda tangan">
                    {signatures.map((signature) => {
                      const aktif = signature.filename === signatureFile;
                      return (
                        <button
                          key={signature.filename}
                          type="button"
                          role="radio"
                          aria-checked={aktif}
                          className={`${styles.signerCard} ${aktif ? styles.signerCardActive : ""}`}
                          onClick={() => setSignatureFile(signature.filename)}
                        >
                          <span className={styles.radio} aria-hidden="true" />
                          <span className={styles.signerName}>{signature.name}</span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={signaturePreviews[signature.filename] ?? urlFileEprom(signature.path)}
                            alt=""
                            draggable={false}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className={styles.step}>
                <h2><span className={styles.stepNumber}>2</span> Tempel di halaman</h2>
                <div className={styles.twoButtons}>
                  <button type="button" className={styles.primarySoft} onClick={tempatkanTandaTangan} disabled={!signatureFile}>
                    Halaman ini
                  </button>
                  <button type="button" className={styles.secondaryButton} onClick={tempatkanDiSemuaHalaman} disabled={!signatureFile || !pageCount}>
                    Semua halaman
                  </button>
                </div>
                <p className={styles.muted}>
                  Geser tanda tangan langsung di dokumen sampai ke tepi mana pun. Tarik bulatan oranye di pojok untuk ubah ukuran.
                </p>
                <div className={styles.summary}>
                  <span>
                    Tertempel di <b>{halamanBerTtd.size}</b> dari {pageCount || "-"} halaman
                  </span>
                  {placements.length > 0 && (
                    <button type="button" className={styles.linkDanger} onClick={hapusSemuaPlacement}>
                      Hapus semua
                    </button>
                  )}
                </div>
                {selectedPlacement && (
                  <div className={styles.selectedActions}>
                    <span>Tanda tangan terpilih:</span>
                    <button type="button" className={styles.linkButton} onClick={samakanPosisiSemuaHalaman} disabled={!pageCount}>
                      <Copy size={14} /> Samakan posisi ke semua halaman
                    </button>
                    {placements.length > 1 && (
                      <button type="button" className={styles.linkButton} onClick={samakanUkuranSemua}>
                        <Maximize2 size={14} /> Samakan ukuran semua
                      </button>
                    )}
                    <button type="button" className={styles.linkDanger} onClick={hapusPlacementTerpilih}>
                      <Trash2 size={14} /> Hapus yang dipilih
                    </button>
                  </div>
                )}
              </section>

              <section className={styles.step}>
                <h2><span className={styles.stepNumber}>3</span> Setujui atau minta revisi</h2>
                <p className={styles.muted}>Hasil review dokumen ini: disetujui (dengan / tanpa tanda tangan) atau dikembalikan ke vendor untuk revisi.</p>
                {tombolKeputusan}
              </section>
            </>
          ) : (
            <section className={styles.step}>
              <h2>Setujui atau minta revisi</h2>
              {tombolKeputusan}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

/**
 * Miniatur asli satu halaman PDF (seperti panel preview File Explorer).
 * Hanya dirender saat terlihat di panel samping supaya PDF ratusan halaman
 * tetap ringan; hasilnya disimpan sebagai gambar agar tidak dirender ulang.
 */
const LEBAR_MINIATUR_AWAL = 104;
const LEBAR_MINIATUR_MIN = 80;
const LEBAR_MINIATUR_MAKS = 360;
const LANGKAH_MINIATUR = 40;
const KUNCI_LEBAR_MINIATUR = "eprom_approval_lebar_miniatur";

function batasiLebarMiniatur(nilai: number) {
  return Math.round(Math.min(LEBAR_MINIATUR_MAKS, Math.max(LEBAR_MINIATUR_MIN, nilai)));
}

/** Resolusi render dibulatkan per 80px agar tidak dirender ulang tiap piksel saat diseret. */
function resolusiMiniatur(lebar: number) {
  return Math.ceil(lebar / 80) * 80;
}

function MiniaturHalaman({ pdf, nomor, lebar }: { pdf: PDFDocumentProxy | null; nomor: number; lebar: number }) {
  const wadahRef = useRef<HTMLSpanElement>(null);
  const [terlihat, setTerlihat] = useState(false);
  const [gambar, setGambar] = useState<{ pdf: PDFDocumentProxy; resolusi: number; src: string } | null>(null);
  const resolusi = resolusiMiniatur(lebar);

  useEffect(() => {
    const wadah = wadahRef.current;
    if (!wadah || terlihat) return;
    const pengamat = new IntersectionObserver(
      (entri) => {
        if (entri.some((e) => e.isIntersecting)) {
          setTerlihat(true);
          pengamat.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );
    pengamat.observe(wadah);
    return () => pengamat.disconnect();
  }, [terlihat]);

  useEffect(() => {
    // Render ulang hanya bila PDF berganti atau miniatur diperbesar melebihi resolusi yang ada.
    if (!pdf || !terlihat || (gambar?.pdf === pdf && gambar.resolusi >= resolusi)) return;
    let aktif = true;
    let tugas: RenderTask | null = null;

    (async () => {
      try {
        const halaman = await pdf.getPage(nomor);
        const dasar = halaman.getViewport({ scale: 1 });
        const rasioLayar = Math.min(2, window.devicePixelRatio || 1);
        const viewport = halaman.getViewport({ scale: (resolusi / dasar.width) * rasioLayar });
        const kanvas = document.createElement("canvas");
        kanvas.width = Math.ceil(viewport.width);
        kanvas.height = Math.ceil(viewport.height);
        const konteks = kanvas.getContext("2d");
        if (!konteks || !aktif) return;
        tugas = halaman.render({ canvas: kanvas, canvasContext: konteks, viewport });
        await tugas.promise;
        if (aktif) setGambar({ pdf, resolusi, src: kanvas.toDataURL("image/jpeg", 0.82) });
      } catch {
        // Miniatur gagal (mis. halaman rusak): tetap tampil kotak kosong.
      }
    })();

    return () => {
      aktif = false;
      tugas?.cancel();
    };
  }, [pdf, nomor, terlihat, resolusi, gambar?.pdf, gambar?.resolusi]);

  return (
    <span ref={wadahRef} className={styles.railPreview}>
      {gambar?.pdf === pdf && gambar ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL hasil render pdf.js
        <img src={gambar.src} alt="" draggable={false} />
      ) : (
        <span className={styles.railMemuat} />
      )}
    </span>
  );
}
