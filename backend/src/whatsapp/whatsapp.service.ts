// ==================================================
// FILE: backend/src/whatsapp/whatsapp.service.ts
// FUNGSI: Kirim notifikasi WhatsApp keluar lewat Fonnte (fonnte.com).
// Kredensial diisi lewat env: FONNTE_TOKEN (device default/GA),
// FONNTE_TOKEN_HC (device WA milik HC) dan FONNTE_TOKEN_COMBEN
// (device WA Comben). Bila token belum diisi, pengiriman notifikasi
// dilewati (fitur lain tetap jalan) dan dicatat di log.
// ==================================================

import { Injectable, Logger } from '@nestjs/common';

const FONNTE_ENDPOINT = 'https://api.fonnte.com/send';
const FONNTE_VALIDATE_ENDPOINT = 'https://api.fonnte.com/validate';
const FONNTE_FETCH_GROUP_ENDPOINT = 'https://api.fonnte.com/fetch-group';
const FONNTE_GET_GROUP_ENDPOINT = 'https://api.fonnte.com/get-whatsapp-group';

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly token: string | undefined;
  private readonly tokenHc: string | undefined;
  private readonly tokenComben: string | undefined;

  constructor() {
    this.token = process.env.FONNTE_TOKEN || undefined;
    this.tokenHc = process.env.FONNTE_TOKEN_HC || undefined;
    this.tokenComben = process.env.FONNTE_TOKEN_COMBEN || undefined;

    if (!this.token && !this.tokenHc && !this.tokenComben) {
      this.logger.warn(
        'FONNTE_TOKEN belum diisi di .env — notifikasi WhatsApp dilewati.',
      );
    }
  }

  get aktif(): boolean {
    return Boolean(this.token || this.tokenHc || this.tokenComben);
  }

  private pilihToken(departemen?: 'HC' | 'COMBEN'): string | undefined {
    // Sender Comben tidak boleh fallback supaya notifikasi Kwitansi Obat
    // tidak terkirim dari nomor HC/GA tanpa disadari.
    if (departemen === 'COMBEN') return this.tokenComben;
    return departemen === 'HC' ? this.tokenHc || this.token : this.token;
  }

  /**
   * URL publik dari path relatif uploads/ — dipakai untuk parameter `url`
   * lampiran Fonnte (WAJIB URL publik, Fonnte tidak bisa akses localhost).
   * Kembalikan null kalau BACKEND_PUBLIC_URL belum di-set di .env server —
   * pemanggil harus fallback ke kirim pesan teks biasa tanpa lampiran.
   */
  urlPublikLampiran(pathRelatifUploads: string): string | null {
    const base = process.env.BACKEND_PUBLIC_URL?.trim().replace(/\/+$/, '');

    if (!base) {
      return null;
    }

    const bersih = pathRelatifUploads.replace(/^\/+/, '');

    return `${base}/uploads/${bersih}`;
  }

  /**
   * Kirim satu pesan WA ke satu nomor tujuan (format bebas: 08xx atau 62xx).
   * `lampiran.url` WAJIB URL publik (lihat urlPublikLampiran) — Fonnte hanya
   * mendukung lampiran di paket Super/Advanced/Ultra; paket di bawah itu
   * akan mengabaikan parameter `url` (pesan teks tetap terkirim).
   * `departemen: 'HC'` mengirim dari device WA HC (FONNTE_TOKEN_HC),
   * fallback ke device default kalau belum dikonfigurasi.
   */
  async kirim(
    tujuan: string | undefined | null,
    pesan: string,
    lampiran?: { url: string; namaFile?: string },
    departemen?: 'HC' | 'COMBEN',
  ): Promise<boolean> {
    const token = this.pilihToken(departemen);

    if (!token || !tujuan) {
      return false;
    }

    try {
      const response = await fetch(FONNTE_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: token,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          target: tujuan,
          message: pesan,
          ...(lampiran
            ? {
                url: lampiran.url,
                ...(lampiran.namaFile ? { filename: lampiran.namaFile } : {}),
              }
            : {}),
        }),
      });

      if (!response.ok) {
        this.logger.error(
          `Fonnte membalas status ${response.status} untuk tujuan ${tujuan}`,
        );
        return false;
      }

      const hasil = (await response.json().catch(() => null)) as
        | { status?: boolean; reason?: string; detail?: string }
        | null;
      if (hasil?.status !== true) {
        this.logger.error(
          `Fonnte menolak pesan ke ${tujuan}: ${hasil?.reason ?? hasil?.detail ?? 'respons tidak menyatakan berhasil'}`,
        );
        return false;
      }

      return true;
    } catch (error) {
      this.logger.error(
        `Gagal kirim WA ke ${tujuan}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  /**
   * Cek apakah satu nomor terdaftar di WhatsApp lewat Fonnte /validate.
   * Return `true`/`false` kalau berhasil dicek, `null` kalau tidak bisa
   * dipastikan (token/nomor kosong, request gagal, atau respons Fonnte
   * error) — pemanggil sebaiknya TIDAK menimpa status lama dengan `null`.
   */
  async validasiTerdaftar(
    nomor: string | undefined | null,
    departemen?: 'HC' | 'COMBEN',
  ): Promise<boolean | null> {
    const token = this.pilihToken(departemen);

    if (!token || !nomor?.trim()) {
      return null;
    }

    try {
      const response = await fetch(FONNTE_VALIDATE_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: token,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ target: nomor.trim() }),
      });

      if (!response.ok) {
        this.logger.error(`Fonnte validate membalas status ${response.status} untuk ${nomor}`);
        return null;
      }

      const data = (await response.json().catch(() => null)) as {
        status?: boolean;
        reason?: string;
        registered?: string[];
        not_registered?: string[];
      } | null;

      if (!data || data.status !== true) {
        this.logger.error(`Fonnte validate gagal untuk ${nomor}: ${data?.reason ?? 'respons tidak dikenal'}`);
        return null;
      }

      if ((data.registered?.length ?? 0) > 0) {
        return true;
      }

      if ((data.not_registered?.length ?? 0) > 0) {
        return false;
      }

      return null;
    } catch (error) {
      this.logger.error(`Gagal validasi nomor WA ${nomor}: ${(error as Error).message}`);
      return null;
    }
  }

  /**
   * Daftar grup WA yang diikuti nomor pengirim default (FONNTE_TOKEN).
   * Fonnte hanya bisa kirim ke grup yang nomor pengirimnya ikut sebagai
   * anggota. `fetch-group` menyegarkan daftar di Fonnte lebih dulu.
   * ID grup (…@g.us) dipakai sebagai `target` pada kirim().
   */
  async daftarGrup(): Promise<Array<{ id: string; nama: string }>> {
    const token = this.pilihToken();
    if (!token) {
      throw new Error('FONNTE_TOKEN belum diisi di .env');
    }
    const panggil = async (url: string) => {
      const response = await fetch(url, { method: 'POST', headers: { Authorization: token } });
      return (await response.json().catch(() => null)) as {
        status?: boolean;
        reason?: string;
        detail?: string;
        data?: Array<{ id?: string; name?: string }>;
      } | null;
    };
    const segar = await panggil(FONNTE_FETCH_GROUP_ENDPOINT);
    if (segar && segar.status === false) {
      this.logger.warn(`Fonnte fetch-group: ${segar.reason ?? segar.detail ?? 'gagal'}`);
    }
    const hasil = await panggil(FONNTE_GET_GROUP_ENDPOINT);
    if (!hasil || hasil.status !== true) {
      throw new Error(hasil?.reason ?? hasil?.detail ?? 'Daftar grup WA tidak dapat diambil dari Fonnte');
    }
    return (hasil.data ?? [])
      .filter((g) => g.id)
      .map((g) => ({ id: String(g.id), nama: String(g.name ?? g.id) }))
      .sort((a, b) => a.nama.localeCompare(b.nama));
  }
}
