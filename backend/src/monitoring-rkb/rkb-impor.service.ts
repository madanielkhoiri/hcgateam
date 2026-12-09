// Impor RKB dari gambar/PDF: kirim ke OCR.space (overlay posisi kata),
// lalu susun menjadi nomor RKB, tanggal, dan daftar barang. Hasilnya
// TIDAK langsung disimpan - ditampilkan di form Tambah RKB untuk dicek.
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import sharp from 'sharp';
import {
  bacaTabelRkbLengkap,
  betulkanBulanRomawi,
  cariCatatan,
  cariNomorRkb,
  cariTanggal,
  isiJumlahTerlewat,
  type HasilImporRkb,
  type KataOcr,
  type LetakTabel,
} from './rkb-impor.parser';

type OcrWord = { WordText?: string; Left?: number; Top?: number; Height?: number; Width?: number };
type OcrResponse = {
  ParsedResults?: Array<{ ParsedText?: string; TextOverlay?: { Lines?: Array<{ Words?: OcrWord[] }> } }>;
  IsErroredOnProcessing?: boolean;
  ErrorMessage?: string | string[];
};

const TIPE_DIIZINKAN = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
/** Batas ukuran file paket gratis OCR.space. */
const BATAS_OCR = 1024 * 1024;

@Injectable()
export class RkbImporService {
  async bacaFile(file?: Express.Multer.File): Promise<HasilImporRkb> {
    if (!file) throw new BadRequestException('Pilih gambar atau PDF RKB terlebih dahulu');
    if (!TIPE_DIIZINKAN.includes(file.mimetype)) {
      throw new BadRequestException('Format file harus JPG, PNG, WEBP, atau PDF');
    }
    if (file.size > BATAS_OCR) {
      throw new BadRequestException('Ukuran file maksimal 1 MB. Perkecil gambar/PDF terlebih dahulu.');
    }
    const apiKey = process.env.OCR_SPACE_API_KEY || '';
    if (!apiKey) throw new ServiceUnavailableException('Baca gambar belum aktif (OCR_SPACE_API_KEY belum diisi di server)');

    let hasil: OcrResponse;
    try {
      hasil = await this.ocr(apiKey, file.buffer, file.mimetype, file.originalname || 'rkb');
    } catch (e) {
      throw new ServiceUnavailableException(`Gagal membaca gambar: ${e instanceof Error ? e.message : 'layanan OCR tidak terjangkau'}`);
    }

    // Halaman PDF ditumpuk ke bawah supaya posisi kata tidak bertabrakan.
    const kata: KataOcr[] = [];
    let geser = 0;
    for (const halaman of hasil.ParsedResults ?? []) {
      let terbawah = 0;
      for (const baris of halaman.TextOverlay?.Lines ?? []) {
        for (const w of baris.Words ?? []) {
          const teks = (w.WordText ?? '').trim();
          if (!teks) continue;
          const x0 = w.Left ?? 0;
          const y0 = (w.Top ?? 0) + geser;
          const k = { teks, x0, x1: x0 + (w.Width ?? 0), y0, y1: y0 + (w.Height ?? 0) };
          terbawah = Math.max(terbawah, k.y1);
          kata.push(k);
        }
      }
      geser = terbawah + 1000;
    }
    const teks = (hasil.ParsedResults ?? []).map((r) => r.ParsedText ?? '').join('\n');
    const tabel = bacaTabelRkbLengkap(kata);
    let barang = tabel.barang;

    // Angka satu digit di kolom JUMLAH sering terlewat: baca ulang khusus
    // kolom itu (diperbesar & dipertajam), lalu isi baris yang masih kosong.
    if (tabel.letak && file.mimetype !== 'application/pdf' && barang.some((b) => !b.qtyTerbaca)) {
      try {
        const angka = await this.bacaUlangKolomJumlah(apiKey, file.buffer, tabel.letak);
        barang = isiJumlahTerlewat(barang, tabel.letak.barisY, angka);
      } catch {
        // Baca ulang hanya pelengkap; hasil pertama tetap dipakai.
      }
    }

    const tanggal = cariTanggal(teks);
    return { nomorRkb: betulkanBulanRomawi(cariNomorRkb(teks), tanggal), tanggal, barang, catatan: cariCatatan(teks) };
  }

  private async ocr(apiKey: string, isi: Buffer, mimetype: string, namaFile: string): Promise<OcrResponse> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(isi)], { type: mimetype }), namaFile);
    form.append('apikey', apiKey);
    form.append('language', 'eng');
    form.append('isOverlayRequired', 'true');
    form.append('detectOrientation', 'true');
    form.append('scale', 'true');
    form.append('OCREngine', '2');
    if (mimetype === 'application/pdf') form.append('filetype', 'PDF');
    const res = await fetch('https://api.ocr.space/parse/image', { method: 'POST', body: form });
    const hasil = (await res.json()) as OcrResponse;
    if (!res.ok || hasil.IsErroredOnProcessing) {
      const pesan = Array.isArray(hasil.ErrorMessage) ? hasil.ErrorMessage.join(', ') : hasil.ErrorMessage;
      throw new Error(pesan || 'OCR gagal membaca file');
    }
    return hasil;
  }

  /** Potong kolom JUMLAH, perbesar, lalu OCR ulang. */
  private async bacaUlangKolomJumlah(
    apiKey: string,
    gambar: Buffer,
    letak: LetakTabel,
  ): Promise<Array<{ teks: string; y: number }>> {
    const meta = await sharp(gambar).metadata();
    const lebarGambar = meta.width ?? 0;
    const tinggiGambar = meta.height ?? 0;
    const pad = Math.round(letak.tinggiHuruf);
    const left = Math.max(0, Math.floor(letak.kolomJumlah.x0 - pad));
    const top = Math.max(0, Math.floor(letak.y0));
    const width = Math.min(lebarGambar - left, Math.ceil(letak.kolomJumlah.x1 - letak.kolomJumlah.x0 + pad * 2));
    const height = Math.min(tinggiGambar - top, Math.ceil(letak.y1 - letak.y0));
    if (width < 4 || height < 4) return [];
    // Huruf diperbesar sampai ~55px. Tanpa threshold: angka tipis (1, 3)
    // justru hilang bila gambar dijadikan hitam-putih.
    const skala = Math.min(8, Math.max(2, 55 / Math.max(4, letak.tinggiHuruf)));
    const lebarBaru = Math.round(width * skala);
    const potong = await sharp(gambar)
      .extract({ left, top, width, height })
      .grayscale()
      .resize({ width: lebarBaru, kernel: 'lanczos3' })
      .normalise()
      .extend({ left: lebarBaru, right: lebarBaru, background: '#ffffff' })
      .png()
      .toBuffer();
    const hasil = await this.ocr(apiKey, potong, 'image/png', 'jumlah.png');
    const angka: Array<{ teks: string; y: number }> = [];
    for (const baris of hasil.ParsedResults?.[0]?.TextOverlay?.Lines ?? []) {
      for (const w of baris.Words ?? []) {
        const teks = (w.WordText ?? '').trim();
        if (!teks) continue;
        angka.push({ teks, y: top + ((w.Top ?? 0) + (w.Height ?? 0) / 2) / skala });
      }
    }
    return angka;
  }
}
