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
  isiJumlahPerBaris,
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

    // Angka satu digit di kolom JUMLAH sering terlewat OCR karena berdiri
    // sendiri di sel yang lebar. Baca ulang khusus sel-sel JUMLAH, lalu isi
    // baris yang jumlahnya masih kosong.
    if (tabel.letak && file.mimetype !== 'application/pdf' && barang.some((b) => !b.qtyTerbaca)) {
      try {
        const nilai = await this.bacaSelJumlah(apiKey, file.buffer, tabel.letak);
        barang = isiJumlahPerBaris(barang, nilai);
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

  /**
   * Baca ulang sel-sel kolom JUMLAH:
   * 1. Tiap sel (per baris barang) dipotong; garis tabel dibuang dan hanya
   *    area angkanya yang diambil.
   * 2. Angka-angka itu disusun berjajar dalam satu baris, masing-masing
   *    diawali tanda "#" (#2 #10 #3 ...). Angka tunggal yang berdiri
   *    sendiri sering dianggap noda oleh OCR; dalam satu baris seperti
   *    kalimat, semuanya terbaca.
   * 3. Hasil OCR dipecah per "#" -> satu nilai per baris (null bila kosong).
   */
  private async bacaSelJumlah(apiKey: string, gambar: Buffer, letak: LetakTabel): Promise<Array<string | null>> {
    const { data, info } = await sharp(gambar).grayscale().raw().toBuffer({ resolveWithObject: true });
    const lebar = info.width;
    const tinggi = info.height;
    const kanal = info.channels;
    const piksel = (x: number, y: number) => data[(y * lebar + x) * kanal];
    const pad = Math.round(letak.tinggiHuruf);
    const xa = Math.max(0, Math.floor(letak.kolomJumlah.x0 - pad));
    const xb = Math.min(lebar, Math.ceil(letak.kolomJumlah.x1 + pad));
    const ys = letak.barisY;
    if (!ys.length || xb - xa < 4) return [];
    const jarakAkhir = ys.length > 1 ? (ys[ys.length - 1] - ys[ys.length - 2]) / 2 : letak.tinggiHuruf * 2;
    const batas = [
      Math.max(0, Math.floor(letak.y0)),
      ...ys.slice(1).map((y, i) => Math.round((y + ys[i]) / 2)),
      Math.min(tinggi, Math.ceil(ys[ys.length - 1] + jarakAkhir)),
    ];

    type Kotak = { left: number; top: number; width: number; height: number };
    const kotak: Array<Kotak | null> = [];
    for (let i = 0; i < ys.length; i++) {
      const y0 = Math.max(0, batas[i]);
      const y1 = Math.min(tinggi, batas[i + 1]);
      const w = xb - xa;
      const h = y1 - y0;
      if (h < 3) {
        kotak.push(null);
        continue;
      }
      let terGelap = 255;
      for (let y = y0; y < y1; y++) for (let x = xa; x < xb; x++) terGelap = Math.min(terGelap, piksel(x, y));
      if (terGelap > 170) {
        kotak.push(null);
        continue;
      }
      // Angka: piksel yang benar-benar gelap. Garis tabel biasanya lebih
      // tipis/terang setelah diperbesar, jadi dideteksi dengan ambang terang.
      const ambang = terGelap + (255 - terGelap) * 0.5;
      const ambangGaris = terGelap + (255 - terGelap) * 0.75;
      const gelap = (x: number, y: number) => piksel(x, y) <= ambang;
      // Garis tabel: baris/kolom piksel yang sebagian besar berwarna (termasuk
      // tepi garis yang samar), ditandai beserta 1 piksel di sebelahnya.
      const barisGaris = new Set<number>();
      for (let y = y0; y < y1; y++) {
        let n = 0;
        for (let x = xa; x < xb; x++) if (piksel(x, y) <= ambangGaris) n++;
        if (n > w * 0.5) [y - 1, y, y + 1].forEach((v) => barisGaris.add(v));
      }
      const kolomGaris = new Set<number>();
      for (let x = xa; x < xb; x++) {
        let n = 0;
        for (let y = y0; y < y1; y++) if (piksel(x, y) <= ambangGaris) n++;
        if (n > h * 0.5) [x - 1, x, x + 1].forEach((v) => kolomGaris.add(v));
      }
      let bx0 = Infinity;
      let by0 = Infinity;
      let bx1 = -1;
      let by1 = -1;
      for (let y = y0; y < y1; y++) {
        if (barisGaris.has(y)) continue;
        for (let x = xa; x < xb; x++) {
          if (kolomGaris.has(x) || !gelap(x, y)) continue;
          bx0 = Math.min(bx0, x);
          bx1 = Math.max(bx1, x);
          by0 = Math.min(by0, y);
          by1 = Math.max(by1, y);
        }
      }
      if (bx1 < 0) {
        kotak.push(null);
        continue;
      }
      // Sisakan tepi di sekitar angka (gambar buram: tepi angka samar).
      const tepi = Math.max(3, Math.round((by1 - by0) * 0.2));
      const left = Math.max(0, bx0 - tepi);
      const top = Math.max(0, by0 - tepi);
      kotak.push({
        left,
        top,
        width: Math.min(lebar - left, bx1 - bx0 + 1 + tepi * 2),
        height: Math.min(tinggi - top, by1 - by0 + 1 + tepi * 2),
      });
    }
    if (!kotak.some(Boolean)) return [];

    // Susun: [#][angka]  [#][angka] ... dalam satu baris.
    const TINGGI = 50;
    const tinggiKanvas = TINGGI * 2;
    const jarak = Math.round(TINGGI * 0.7);
    const ukuranPagar = Math.round(TINGGI * 0.8);
    const pagar = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${ukuranPagar}" height="${ukuranPagar}">` +
        `<g stroke="#000" stroke-width="${Math.round(ukuranPagar * 0.1)}" fill="none">` +
        `<path d="M${ukuranPagar * 0.38} ${ukuranPagar * 0.08} L${ukuranPagar * 0.3} ${ukuranPagar * 0.92}"/>` +
        `<path d="M${ukuranPagar * 0.7} ${ukuranPagar * 0.08} L${ukuranPagar * 0.62} ${ukuranPagar * 0.92}"/>` +
        `<path d="M${ukuranPagar * 0.1} ${ukuranPagar * 0.35} L${ukuranPagar * 0.9} ${ukuranPagar * 0.35}"/>` +
        `<path d="M${ukuranPagar * 0.08} ${ukuranPagar * 0.65} L${ukuranPagar * 0.88} ${ukuranPagar * 0.65}"/>` +
        `</g></svg>`,
    );
    const tempel: sharp.OverlayOptions[] = [];
    let x = jarak;
    for (const k of kotak) {
      tempel.push({ input: pagar, left: x, top: Math.round((tinggiKanvas - ukuranPagar) / 2) });
      x += ukuranPagar + Math.round(TINGGI * 0.15);
      if (k) {
        // Kontras dinaikkan & dipertajam: gambar dari browser sering pucat/buram.
        const potong = await sharp(gambar)
          .extract(k)
          .grayscale()
          .normalise()
          .resize({ height: TINGGI, kernel: 'lanczos3' })
          .sharpen({ sigma: 1.2 })
          .png()
          .toBuffer({ resolveWithObject: true });
        tempel.push({ input: potong.data, left: x, top: Math.round((tinggiKanvas - TINGGI) / 2) });
        x += potong.info.width;
      }
      x += jarak;
    }
    const susunan = await sharp({ create: { width: x, height: tinggiKanvas, channels: 3, background: '#ffffff' } })
      .composite(tempel)
      .png()
      .toBuffer();

    const hasil = await this.ocr(apiKey, susunan, 'image/png', 'jumlah.png');
    const kata = (hasil.ParsedResults?.[0]?.TextOverlay?.Lines ?? [])
      .flatMap((l) => l.Words ?? [])
      .sort((a, b) => (a.Left ?? 0) - (b.Left ?? 0))
      .map((w) => (w.WordText ?? '').trim())
      .join('');
    const bagian = kata.split('#').slice(1);
    // Jumlah tanda # harus sama dengan jumlah baris; kalau tidak, hasilnya
    // tidak bisa dicocokkan dengan aman ke baris -> diabaikan.
    if (bagian.length !== ys.length) return [];
    return bagian.map((b) => b.trim() || null);
  }
}
