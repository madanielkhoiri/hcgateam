// ==================================================
// FILE: backend/src/deklarasi-dinas/bantuan/tipe-foto.bantuan.ts
// FUNGSI: Daftar tipe foto yang diterima upload Deklarasi Dinas (nota,
// bukti pengembalian, lampiran pengajuan) + pesan galat yang jelas.
// Foto HEIC/HEIF (bawaan iPhone) diubah ke JPG di browser sebelum dikirim;
// server tidak bisa membaca HEIC, jadi HEIC yang lolos ditolak dengan pesan
// yang menjelaskan cara memperbaikinya.
// ==================================================

import { BadRequestException } from '@nestjs/common';

type BerkasUpload = { mimetype?: string; originalname?: string };

/** MIME foto yang diterima - termasuk varian JPG dari sebagian HP/kamera. */
export const TIPE_FOTO_DIIZINKAN = [
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
];

export function apakahFotoHeic(file: BerkasUpload): boolean {
  return (
    /^image\/hei[cf]/i.test(file.mimetype ?? '') ||
    /\.(heic|heif)$/i.test(file.originalname ?? '')
  );
}

export function apakahFotoDiizinkan(file: BerkasUpload): boolean {
  return TIPE_FOTO_DIIZINKAN.includes((file.mimetype ?? '').toLowerCase());
}

/** Galat 400 untuk foto yang tidak diterima; `label` mis. "File nota". */
export function galatTipeFoto(
  label: string,
  file: BerkasUpload,
  daftarFormat = 'JPG, PNG, atau WEBP',
) {
  return new BadRequestException(
    apakahFotoHeic(file)
      ? `${label}: foto HEIC (iPhone) belum terkonversi ke JPG. Upload ulang langsung dari iPhone, atau ubah foto ke JPG terlebih dahulu.`
      : `${label} harus berupa ${daftarFormat}.`,
  );
}
