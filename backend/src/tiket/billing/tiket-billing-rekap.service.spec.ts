import { BadRequestException } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import AdmZip from 'adm-zip';
import { TiketBillingRekapService } from './tiket-billing-rekap.service';

/**
 * bacaHalaman() sungguhan pakai pdfjs-dist (ESM murni) yang tidak bisa
 * di-load di lingkungan Jest tanpa --experimental-vm-modules — sudah
 * diverifikasi terpisah lewat node bahwa kodenya jalan normal di
 * runtime Nest asli. Di test ini di-mock lewat jest.spyOn supaya fokus
 * menguji logika grid/potongan/jumlah milik service sendiri, bukan
 * pdfjs-nya. Satu nilai mock = hasil baca SATU file PDF (array per halaman).
 */
type Hal = { y?: number | null; jumlah?: number | null; nomor?: string | null };

function buatSpyHalaman() {
  return jest.spyOn(TiketBillingRekapService.prototype as any, 'bacaHalaman');
}

/** Tiap argumen = 1 file PDF; isinya daftar halaman file itu. */
function mockFile(spy: jest.SpyInstance, ...files: Hal[][]) {
  for (const halaman of files) {
    spy.mockResolvedValueOnce(
      halaman.map((h) => ({ y: h.y ?? null, jumlah: h.jumlah ?? null, nomor: h.nomor ?? null })),
    );
  }
  return spy;
}

/** Versi ringkas: tiap file 1 halaman, hanya posisi Y yang penting. */
function mockBatasGrandTotal(...urutanY: (number | null)[]) {
  return mockFile(buatSpyHalaman(), ...urutanY.map((y) => [{ y, jumlah: 1 }]));
}

async function buatPdfPolos(width = 595, height = 842, jumlahHalaman = 1): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < jumlahHalaman; i += 1) {
    const page = doc.addPage([width, height]);
    // pdf-lib tidak bisa embed halaman tanpa content stream sama sekali -
    // gambar 1 titik nyaris tak terlihat supaya halaman punya isi minimal.
    page.drawRectangle({ x: 0, y: 0, width: 1, height: 1, opacity: 0 });
  }
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

function buatZip(files: { nama: string; data: Buffer }[]): Buffer {
  const zip = new AdmZip();

  for (const file of files) {
    zip.addFile(file.nama, file.data);
  }

  return zip.toBuffer();
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('TiketBillingRekapService.generate', () => {
  it('menolak ZIP yang rusak/bukan format ZIP', async () => {
    const service = new TiketBillingRekapService();

    await expect(
      service.generate(Buffer.from('bukan zip sama sekali')),
    ).rejects.toThrow(BadRequestException);
  });

  it('menolak ZIP yang tidak berisi file PDF sama sekali', async () => {
    const service = new TiketBillingRekapService();
    const zip = buatZip([{ nama: 'catatan.txt', data: Buffer.from('halo') }]);

    await expect(service.generate(zip)).rejects.toThrow(
      'ZIP tidak berisi file PDF sama sekali',
    );
  });

  it('menolak kalau salah satu entry .pdf ternyata bukan PDF valid', async () => {
    const service = new TiketBillingRekapService();
    const zip = buatZip([
      { nama: '001.pdf', data: Buffer.from('bukan pdf beneran') },
    ]);

    await expect(service.generate(zip)).rejects.toThrow(
      '001.pdf bukan PDF yang valid',
    );
  });

  it('8 invoice yang muat proporsional -> jadi 1 halaman rekap (grid 8)', async () => {
    mockBatasGrandTotal(450, 450, 450, 450, 450, 450, 450, 450);

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();
    const files = Array.from({ length: 8 }, (_, i) => ({
      nama: `${String(i + 1).padStart(3, '0')}.pdf`,
      data,
    }));

    const hasil = await service.generate(buatZip(files));
    const dokumenHasil = await PDFDocument.load(hasil.pdf);

    expect(dokumenHasil.getPageCount()).toBe(1);
  });

  it('9 invoice yang muat proporsional -> jadi 2 halaman rekap (8 + 1)', async () => {
    mockBatasGrandTotal(450, 450, 450, 450, 450, 450, 450, 450, 450);

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();
    const files = Array.from({ length: 9 }, (_, i) => ({
      nama: `${String(i + 1).padStart(3, '0')}.pdf`,
      data,
    }));

    const hasil = await service.generate(buatZip(files));
    const dokumenHasil = await PDFDocument.load(hasil.pdf);

    expect(dokumenHasil.getPageCount()).toBe(2);
  });

  it('8 invoice yang "kepanjangan" (Grand Total jauh dari atas) cuma muat 6 di halaman pertama, sisanya lanjut halaman kedua', async () => {
    // Semua invoice sama-sama panjang (potongan tinggi) - baris demi baris
    // dipasang rapat mengikuti tinggi asli, begitu baris ke-4 (item 7 & 8)
    // sudah tidak muat lagi di sisa halaman, berhenti di 6 (3 baris) dan
    // sisa 2 invoice lanjut ke halaman berikutnya.
    mockBatasGrandTotal(300, 300, 300, 300, 300, 300, 300, 300);

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();
    const files = Array.from({ length: 8 }, (_, i) => ({
      nama: `${String(i + 1).padStart(3, '0')}.pdf`,
      data,
    }));

    const hasil = await service.generate(buatZip(files));
    const dokumenHasil = await PDFDocument.load(hasil.pdf);

    expect(dokumenHasil.getPageCount()).toBe(2);
  });

  it('invoice tanpa baris "Grand Total" tetap diproses (fallback tinggi halaman penuh, tidak error)', async () => {
    mockBatasGrandTotal(null);

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();
    const hasil = await service.generate(buatZip([{ nama: '001.pdf', data }]));

    const dokumenHasil = await PDFDocument.load(hasil.pdf);
    expect(dokumenHasil.getPageCount()).toBe(1);
  });

  it('mengurutkan file berdasarkan nama secara numerik sebelum diproses', async () => {
    mockBatasGrandTotal(450, 450, 450);

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();

    // Nama sengaja dibalik urutan penulisannya di ZIP.
    const hasil = await service.generate(
      buatZip([
        { nama: '2.pdf', data },
        { nama: '10.pdf', data },
        { nama: '1.pdf', data },
      ]),
    );

    const dokumenHasil = await PDFDocument.load(hasil.pdf);
    expect(dokumenHasil.getPageCount()).toBe(1);
  });

  it('mengabaikan entry ZIP yang bukan .pdf (mis. gambar/README)', async () => {
    mockBatasGrandTotal(450);

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();

    const hasil = await service.generate(
      buatZip([
        { nama: '001.pdf', data },
        { nama: 'readme.txt', data: Buffer.from('bukan invoice') },
      ]),
    );

    const dokumenHasil = await PDFDocument.load(hasil.pdf);
    expect(dokumenHasil.getPageCount()).toBe(1);
  });

  it('menjumlahkan nominal Sub Total tiap invoice jadi subTotal', async () => {
    mockFile(
      buatSpyHalaman(),
      [{ y: 450, jumlah: 1_313_819, nomor: '04261100001' }],
      [{ y: 450, jumlah: 3_581_666, nomor: '04261100002' }],
      [{ y: 450, jumlah: 250_000, nomor: '04261100003' }],
    );

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();

    const hasil = await service.generate(
      buatZip([
        { nama: '1.pdf', data },
        { nama: '2.pdf', data },
        { nama: '3.pdf', data },
      ]),
    );

    expect(hasil.subTotal).toBe(1_313_819 + 3_581_666 + 250_000);
    expect(hasil.jumlahInvoice).toBe(3);
    expect(hasil.peringatan).toEqual([]);
  });

  it('2 invoice dalam 1 file PDF (halaman 2 = invoice lain) -> keduanya terhitung', async () => {
    mockFile(
      buatSpyHalaman(),
      [{ y: 450, jumlah: 1_000_000, nomor: '04261100001' }],
      [
        { y: 450, jumlah: 2_000_000, nomor: '04261100002' },
        { y: 450, jumlah: 2_825_305, nomor: '04261100003' },
      ],
    );

    const service = new TiketBillingRekapService();
    const hasil = await service.generate(
      buatZip([
        { nama: '1.pdf', data: await buatPdfPolos() },
        { nama: '2.pdf', data: await buatPdfPolos(595, 842, 2) },
      ]),
    );

    expect(hasil.jumlahInvoice).toBe(3);
    expect(hasil.subTotal).toBe(1_000_000 + 2_000_000 + 2_825_305);
  });

  it('halaman lanjutan invoice yang sama (penumpang banyak) tidak dihitung invoice baru; Sub Total diambil dari halaman lanjutan', async () => {
    mockFile(
      buatSpyHalaman(),
      [
        { y: null, jumlah: null, nomor: '04261100009' },
        { y: 600, jumlah: 9_397_822, nomor: null },
        { y: null, jumlah: null, nomor: null },
      ],
    );

    const service = new TiketBillingRekapService();
    const hasil = await service.generate(buatZip([{ nama: '1.pdf', data: await buatPdfPolos(595, 842, 3) }]));

    expect(hasil.jumlahInvoice).toBe(1);
    expect(hasil.subTotal).toBe(9_397_822);
    expect(hasil.peringatan).toEqual([]);
  });

  it('nomor invoice yang sama di dua file hanya dihitung sekali dan diberi peringatan', async () => {
    mockFile(
      buatSpyHalaman(),
      [{ y: 450, jumlah: 1_000_000, nomor: '04261100001' }],
      [{ y: 450, jumlah: 1_000_000, nomor: '04261100001' }],
    );

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();
    const hasil = await service.generate(buatZip([{ nama: '1.pdf', data }, { nama: '1-copy.pdf', data }]));

    expect(hasil.jumlahInvoice).toBe(1);
    expect(hasil.subTotal).toBe(1_000_000);
    expect(hasil.peringatan[0]).toMatch(/04261100001.*lebih dari sekali/);
  });

  it('invoice yang Sub Total-nya tidak terbaca dilaporkan di peringatan (tidak diam-diam 0)', async () => {
    mockFile(
      buatSpyHalaman(),
      [{ y: 450, jumlah: 1_000_000, nomor: '04261100001' }],
      [{ y: 450, jumlah: null, nomor: '04261100002' }],
    );

    const service = new TiketBillingRekapService();
    const data = await buatPdfPolos();
    const hasil = await service.generate(buatZip([{ nama: '1.pdf', data }, { nama: '2.pdf', data }]));

    expect(hasil.subTotal).toBe(1_000_000);
    expect(hasil.jumlahInvoice).toBe(2);
    expect(hasil.peringatan).toEqual([expect.stringMatching(/#04261100002 \(2\.pdf\).*tidak terbaca/)]);
  });
});
