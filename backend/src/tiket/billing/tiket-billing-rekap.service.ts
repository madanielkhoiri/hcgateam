// ==================================================
// FILE: backend/src/tiket/billing/tiket-billing-rekap.service.ts
// FUNGSI: Gabungkan banyak PDF invoice (dari 1 file ZIP) jadi satu PDF
// rekap, 2 kolom per baris, urutan kiri-kanan baru turun ke baris
// berikutnya, maksimal 8 invoice per halaman.
//
// Tiap invoice dipotong dulu dari atas halaman sampai baris "Grand
// Total" (bagian "Note" syarat & ketentuan di bawahnya dibuang) —
// posisi Grand Total dicari otomatis lewat ekstraksi teks PDF (posisi
// baris ini beda-beda tiap invoice tergantung jumlah penumpangnya).
//
// Tinggi tiap baris MENGIKUTI tinggi konten invoice yang sebenarnya
// (bukan sel tetap 1/4 atau 1/6 halaman) supaya tidak ada jarak kosong
// besar di antara baris. Kalau invoice-nya panjang, baris berikutnya
// otomatis tidak muat lagi di halaman yang sama -> halaman itu berhenti
// di bawah 8 (mis. 6 atau 4), sisanya lanjut ke halaman berikutnya.
//
// SEMUA halaman tiap PDF dibaca (bukan hanya halaman pertama): vendor
// kadang menaruh beberapa invoice dalam satu file PDF. Halaman dengan
// nomor invoice baru (#0426...) = invoice baru; halaman tanpa nomor /
// nomor sama = lanjutan invoice sebelumnya (penumpang banyak). Nomor
// invoice yang sama di file lain tidak dihitung dua kali. Invoice yang
// Sub Total-nya tidak terbaca dilaporkan lewat `peringatan`, tidak lagi
// diam-diam dianggap 0.
// ==================================================

import { BadRequestException, Injectable } from '@nestjs/common';
import { PDFDocument, PDFPage } from 'pdf-lib';
import AdmZip from 'adm-zip';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';

/** Jarak aman di bawah baseline teks "Grand Total" sebelum dipotong (pt). */
const PADDING_BAWAH_GRAND_TOTAL = 8;

const PAGE_WIDTH = 595.28; // A4 potrait, satuan pt
const PAGE_HEIGHT = 841.89;
const MARGIN = 24;
const GUTTER = 10;
const KOLOM = 2;
const MAKS_PER_HALAMAN = 8;

const LEBAR_SEL = (PAGE_WIDTH - MARGIN * 2 - GUTTER * (KOLOM - 1)) / KOLOM;

/** Hasil baca teks 1 halaman PDF. */
export type InfoHalaman = {
  /** Posisi baris Grand Total (atau Sub Total) untuk batas potong; null = tidak ada. */
  y: number | null;
  /** Nominal Sub Total di halaman ini; null = tidak ada / tidak terbaca. */
  jumlah: number | null;
  /** Nomor invoice (#0426...) di halaman ini; null = tidak ada (halaman lanjutan). */
  nomor: string | null;
};

/** 1 baris rincian invoice yang terbaca dari ZIP (untuk dicocokkan dengan rekap vendor). */
export type RincianInvoice = {
  nomor: string | null;
  file: string;
  halaman: number;
  jumlah: number | null;
};

type InvoiceSumber = {
  nama: string;
  halaman: PDFPage;
  width: number;
  /** Tinggi EFEKTIF setelah dipotong sampai Grand Total (bukan tinggi halaman asli). */
  height: number;
  /** Batas bawah potongan, satuan Y PDF (dari dasar halaman) - untuk boundingBox saat embed. */
  batasBawah: number;
  /** Tinggi invoice setelah diskalakan mengikuti lebar 1 kolom (dipakai untuk susun baris rapat). */
  tinggiTerskala: number;
};

@Injectable()
export class TiketBillingRekapService {
  /** Ambil seluruh entry .pdf dari ZIP, urut berdasarkan nama file (mengikuti urutan penomoran invoice). */
  private bacaZip(zipBuffer: Buffer): { nama: string; data: Buffer }[] {
    let zip: AdmZip;

    try {
      zip = new AdmZip(zipBuffer);
    } catch {
      throw new BadRequestException('File ZIP tidak valid atau rusak');
    }

    const entries = zip
      .getEntries()
      .filter(
        (entry) =>
          !entry.isDirectory && entry.entryName.toLowerCase().endsWith('.pdf'),
      )
      .sort((a, b) =>
        a.entryName.localeCompare(b.entryName, undefined, { numeric: true }),
      );

    if (entries.length === 0) {
      throw new BadRequestException('ZIP tidak berisi file PDF sama sekali');
    }

    return entries.map((entry) => ({
      nama: entry.entryName,
      data: entry.getData(),
    }));
  }

  /**
   * Baca teks SETIAP halaman PDF: posisi "Grand Total" (batas potong),
   * nominal "Sub Total", dan nomor invoice (#0426...).
   * Instance method (bukan fungsi lepas) supaya bisa di-mock via
   * jest.spyOn di test — pdfjs-dist v5 murni ESM dan tidak bisa di-load
   * langsung di lingkungan Jest (CommonJS) tanpa --experimental-vm-modules,
   * padahal jalan normal di runtime Nest asli.
   */
  private async bacaHalaman(pdfBytes: Buffer): Promise<InfoHalaman[]> {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');

    const dokumen = await pdfjsLib.getDocument({
      data: new Uint8Array(pdfBytes),
      useSystemFonts: false,
      isEvalSupported: false,
    }).promise;

    try {
      const hasil: InfoHalaman[] = [];
      for (let nomorHalaman = 1; nomorHalaman <= dokumen.numPages; nomorHalaman += 1) {
        const halaman = await dokumen.getPage(nomorHalaman);
        const konten = await halaman.getTextContent();

        // Kelompokkan per baris pakai TOLERANSI jarak (bukan pembulatan ke
        // grid tetap) - label & nominal di baris yang sama kadang beda
        // transform Y sampai ~0.5pt (pernah ketemu 308.45 vs 308.55, atau
        // 374.95 vs 375.05), dan pembulatan ke grid tetap tetap bisa kena
        // batas .5 di titik lain. Urutkan dulu, lalu gabung item yang
        // jaraknya dekat dari anchor baris berjalan.
        const itemUrut = konten.items
          .filter((item): item is TextItem => 'str' in item)
          .sort((a, b) => b.transform[5] - a.transform[5]);

        const TOLERANSI_BARIS = 1.5; // pt
        const baris: Array<{ y: number; bagian: Array<{ x: number; teks: string }> }> = [];

        for (const item of itemUrut) {
          const y = item.transform[5];
          const barisAktif = baris.at(-1);

          if (barisAktif && Math.abs(y - barisAktif.y) <= TOLERANSI_BARIS) {
            barisAktif.bagian.push({ x: item.transform[4], teks: item.str });
          } else {
            baris.push({ y, bagian: [{ x: item.transform[4], teks: item.str }] });
          }
        }

        let yGrandTotal: number | null = null;
        let ySubTotal: number | null = null;
        let jumlahSubTotal: number | null = null;
        let nomor: string | null = null;

        for (const { y, bagian } of baris) {
          const teks = bagian
            .sort((a, b) => a.x - b.x)
            .map((item) => item.teks.trim())
            .filter(Boolean)
            .join(' ');
          const normal = teks.toLowerCase().replace(/\s+/g, '');

          const nomorInvoice = teks.match(/#\s*(\d{8,})/);
          if (nomorInvoice && nomor === null) nomor = nomorInvoice[1];

          if (normal.includes('subtotal')) {
            ySubTotal = y;
            const angka = teks.match(
              /sub\s*total\s*(?:idr)?\s*(\d{1,3}(?:,\d{3})*\.\d{1,2})/i,
            );
            if (angka) jumlahSubTotal = Math.round(parseFloat(angka[1].replace(/,/g, '')));
          }

          if (normal.includes('grandtotal')) yGrandTotal = y;
        }

        hasil.push({ y: yGrandTotal ?? ySubTotal, jumlah: jumlahSubTotal, nomor });
      }
      return hasil;
    } finally {
      await dokumen.destroy();
    }
  }

  async generate(
    zipBuffer: Buffer,
  ): Promise<{
    pdf: Buffer;
    subTotal: number;
    jumlahInvoice: number;
    peringatan: string[];
    rincian: RincianInvoice[];
    jumlahFile: number;
  }> {
    const berkasPdf = this.bacaZip(zipBuffer);

    const sumber: InvoiceSumber[] = [];
    // Satu entri per invoice (bukan per file / per halaman).
    const invoice: Array<{ label: string; nomor: string | null; jumlah: number | null; file: string; halaman: number }> = [];
    const nomorTerpakai = new Set<string>();
    const peringatan: string[] = [];

    for (const berkas of berkasPdf) {
      let dokumenSumber: PDFDocument;

      try {
        dokumenSumber = await PDFDocument.load(berkas.data);
      } catch {
        throw new BadRequestException(
          `File ${berkas.nama} bukan PDF yang valid`,
        );
      }

      const halamanPdf = dokumenSumber.getPages();
      const info = halamanPdf.length ? await this.bacaHalaman(berkas.data) : [];
      // Invoice yang sedang berjalan di file ini (untuk halaman lanjutan).
      let aktif: (typeof invoice)[number] | null = null;
      let lewatiLanjutan = false;

      for (let i = 0; i < halamanPdf.length; i += 1) {
        const halaman = halamanPdf[i];
        const data = info[i] ?? { y: null, jumlah: null, nomor: null };
        const invoiceBaru = i === 0 || (data.nomor !== null && data.nomor !== aktif?.nomor);

        if (invoiceBaru) {
          // Nomor invoice yang sudah ada di file lain: jangan dihitung dua kali.
          if (data.nomor && nomorTerpakai.has(data.nomor)) {
            peringatan.push(`Invoice #${data.nomor} (${berkas.nama}) ada lebih dari sekali di ZIP — hanya dihitung sekali.`);
            aktif = null;
            lewatiLanjutan = true;
            continue;
          }
          if (data.nomor) nomorTerpakai.add(data.nomor);
          lewatiLanjutan = false;
          aktif = {
            label: data.nomor ? `#${data.nomor} (${berkas.nama})` : berkas.nama,
            nomor: data.nomor,
            jumlah: data.jumlah,
            file: berkas.nama,
            halaman: i + 1,
          };
          invoice.push(aktif);
        } else {
          if (lewatiLanjutan) continue;
          // Halaman lanjutan: Sub Total bisa baru muncul di halaman ini.
          if (aktif && aktif.jumlah === null && data.jumlah !== null) aktif.jumlah = data.jumlah;
          // Lanjutan tanpa baris total (mis. hanya "Note") tidak ditampilkan di rekap.
          if (data.y === null) continue;
        }

        this.tambahSel(sumber, berkas.nama, halaman, data.y);
      }
    }

    for (const item of invoice) {
      if (item.jumlah === null) {
        peringatan.push(`Sub Total invoice ${item.label} tidak terbaca — belum ikut dijumlahkan. Cek manual.`);
      }
    }
    const subTotal = invoice.reduce((total, item) => total + (item.jumlah ?? 0), 0);

    if (sumber.length === 0) {
      throw new BadRequestException('Tidak ada halaman PDF yang bisa diproses dari ZIP ini');
    }

    const dokumenHasil = await PDFDocument.create();
    const batasBawahHalaman = MARGIN;

    let index = 0;

    while (index < sumber.length) {
      const halamanBaru = dokumenHasil.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      let yAtasBaris = PAGE_HEIGHT - MARGIN;
      let jumlahDiHalamanIni = 0;

      while (index < sumber.length && jumlahDiHalamanIni < MAKS_PER_HALAMAN) {
        const kiri = sumber[index];
        const kanan = sumber[index + 1];
        const tinggiBaris = Math.max(
          kiri.tinggiTerskala,
          kanan?.tinggiTerskala ?? 0,
        );

        // Kalau baris ini bikin melewati batas bawah halaman, berhenti di
        // sini (kecuali halaman masih kosong sama sekali - tetap ditaruh
        // supaya invoice yang sangat panjang tidak hilang/infinite loop).
        if (
          jumlahDiHalamanIni > 0 &&
          yAtasBaris - tinggiBaris < batasBawahHalaman
        ) {
          break;
        }

        await this.gambarInvoice(dokumenHasil, halamanBaru, kiri, MARGIN, yAtasBaris);
        index += 1;
        jumlahDiHalamanIni += 1;

        if (kanan) {
          await this.gambarInvoice(
            dokumenHasil,
            halamanBaru,
            kanan,
            MARGIN + LEBAR_SEL + GUTTER,
            yAtasBaris,
          );
          index += 1;
          jumlahDiHalamanIni += 1;
        }

        yAtasBaris -= tinggiBaris + GUTTER;
      }
    }

    const bytes = await dokumenHasil.save();

    return {
      pdf: Buffer.from(bytes),
      subTotal,
      jumlahInvoice: invoice.length,
      peringatan,
      rincian: invoice.map(({ nomor, file, halaman, jumlah }) => ({ nomor, file, halaman, jumlah })),
      jumlahFile: berkasPdf.length,
    };
  }

  /**
   * Tambah 1 sel grid: halaman dipotong dari atas sampai baris Grand Total
   * (bagian "Note" di bawahnya dibuang). Tanpa baris total -> halaman penuh.
   */
  private tambahSel(sumber: InvoiceSumber[], nama: string, halaman: PDFPage, yTotal: number | null) {
    const { width, height } = halaman.getSize();
    const batasBawah = yTotal !== null ? Math.max(0, yTotal - PADDING_BAWAH_GRAND_TOTAL) : 0;
    const tinggiEfektif = height - batasBawah;
    sumber.push({
      nama,
      halaman,
      width,
      height: tinggiEfektif,
      batasBawah,
      tinggiTerskala: tinggiEfektif * (LEBAR_SEL / width),
    });
  }

  /** Gambar 1 invoice (rata kolom kiri-atas selnya) di posisi (x, yAtas ke bawah). */
  private async gambarInvoice(
    dokumenHasil: PDFDocument,
    halaman: PDFPage,
    item: InvoiceSumber,
    x: number,
    yAtas: number,
  ): Promise<void> {
    const embedded = await dokumenHasil.embedPage(item.halaman, {
      left: 0,
      right: item.width,
      bottom: item.batasBawah,
      top: item.batasBawah + item.height,
    });

    halaman.drawPage(embedded, {
      x,
      y: yAtas - item.tinggiTerskala,
      width: LEBAR_SEL,
      height: item.tinggiTerskala,
    });
  }
}

// ==================================================
// SELESAI: backend/src/tiket/billing/tiket-billing-rekap.service.ts
// ==================================================
