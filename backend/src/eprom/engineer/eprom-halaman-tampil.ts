// ==================================================
// FILE: backend/src/eprom/engineer/eprom-halaman-tampil.ts
// FUNGSI: Memetakan posisi "seperti terlihat di layar" ke koordinat asli PDF.
//
// Frontend (pdf.js) menampilkan halaman PDF SESUAI tampilannya: hanya area
// CropBox, dan sudah diputar menurut /Rotate halaman. Posisi tanda tangan,
// coretan, dan teks dikirim dalam rasio (0..1) terhadap halaman yang TERLIHAT
// itu, dengan titik (0,0) di pojok kiri atas.
//
// pdf-lib menggambar di ruang koordinat asli halaman (belum diputar, titik
// (0,0) di kiri bawah MediaBox). Tanpa pemetaan ini, PDF yang halamannya
// diputar 90/180/270 derajat (sering pada gambar teknik hasil export CAD)
// atau yang punya CropBox bergeser akan membuat tanda tangan meleset atau
// miring.
// ==================================================

import type { PDFPage } from 'pdf-lib';

export type HalamanTampil = {
  /** Lebar halaman seperti terlihat di layar (point PDF). */
  lebar: number;
  /** Tinggi halaman seperti terlihat di layar (point PDF). */
  tinggi: number;
  /** Rotasi halaman (0/90/180/270). Gambar & teks diputar sebesar ini agar tegak di layar. */
  sudut: 0 | 90 | 180 | 270;
  /**
   * Titik di layar -> koordinat PDF. `dx`,`dy` dalam point, diukur dari pojok
   * kiri ATAS halaman yang terlihat (sumbu y ke bawah).
   */
  titik: (dx: number, dy: number) => { x: number; y: number };
};

type Kotak = { x: number; y: number; width: number; height: number };

function normalSudut(angle: number): 0 | 90 | 180 | 270 {
  const sudut = (((Math.round(angle / 90) * 90) % 360) + 360) % 360;
  return sudut as 0 | 90 | 180 | 270;
}

/** Versi murni (tanpa PDFPage) supaya mudah diuji. */
export function petaHalaman(kotak: Kotak, rotasi: number): HalamanTampil {
  const sudut = normalSudut(rotasi);
  const { x: bx, y: by, width: W, height: H } = kotak;
  const tegak = sudut === 0 || sudut === 180;
  const lebar = tegak ? W : H;
  const tinggi = tegak ? H : W;

  const titik = (dx: number, dy: number) => {
    switch (sudut) {
      case 90:
        // Diputar searah jarum jam: kiri-atas layar = kiri-bawah halaman asli.
        return { x: bx + dy, y: by + dx };
      case 180:
        return { x: bx + W - dx, y: by + dy };
      case 270:
        return { x: bx + W - dy, y: by + H - dx };
      default:
        return { x: bx + dx, y: by + H - dy };
    }
  };

  return { lebar, tinggi, sudut, titik };
}

/** Area yang terlihat = CropBox (dibatasi MediaBox), sama seperti pdf.js. */
export function halamanTampil(page: PDFPage): HalamanTampil {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const x1 = Math.max(media.x, crop.x);
  const y1 = Math.max(media.y, crop.y);
  const x2 = Math.min(media.x + media.width, crop.x + crop.width);
  const y2 = Math.min(media.y + media.height, crop.y + crop.height);
  const kotak =
    x2 > x1 && y2 > y1
      ? { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
      : media;
  return petaHalaman(kotak, page.getRotation().angle);
}
