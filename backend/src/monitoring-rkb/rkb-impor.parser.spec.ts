import {
  angkaMirip,
  betulkanBulanRomawi,
  bacaTabelRkbLengkap,
  cariCatatan,
  cariNomorRkb,
  cariTanggal,
  isiJumlahPerBaris,
  tebakSatuan,
  type KataOcr,
} from './rkb-impor.parser';

/** Susun kata tiruan: teks dipecah per spasi, lebar 6px per huruf + spasi 4px. */
function kalimat(teks: string, x: number, y: number, tinggi = 8): KataOcr[] {
  const hasil: KataOcr[] = [];
  let posisi = x;
  for (const kata of teks.split(' ')) {
    hasil.push({ teks: kata, x0: posisi, x1: posisi + kata.length * 6, y0: y, y1: y + tinggi });
    posisi += kata.length * 6 + 4;
  }
  return hasil;
}

// Kolom (x): NO 10 | NAMA 40-330 | MERK 360-450 | JUMLAH 470 | SATUAN 530 | KETERANGAN 580
function dokumenTiruan(opsi: { tanpaNo?: boolean; tanpaJumlahBaris2?: boolean } = {}): KataOcr[] {
  const kata: KataOcr[] = [
    ...kalimat('RENCANA KEBUTUHAN BARANG', 200, 10),
    ...kalimat('NO', 10, 100),
    ...kalimat('NAMA BARANG', 160, 100),
    ...kalimat('MERK/TYPE/UKURAN', 360, 100),
    ...kalimat('JUMLAH', 466, 100),
    ...kalimat('SATUAN', 520, 100),
    ...kalimat('KETERANGAN', 600, 100),
  ];
  // Baris 1: satu baris teks
  if (!opsi.tanpaNo) kata.push(...kalimat('1', 12, 124));
  kata.push(...kalimat('KERTAS HVS A4 80 GSM', 40, 124), ...kalimat('-', 362, 124), ...kalimat('5', 480, 124));
  kata.push(...kalimat('Rim', 530, 124), ...kalimat('STOK KANTOR', 582, 124));
  // Baris 2: nama 2 baris, nomor di tengah
  if (!opsi.tanpaNo) kata.push(...kalimat('2', 12, 152));
  kata.push(...kalimat('KABEL NYM 3 X 2.5 MM', 40, 146), ...kalimat('ROLL 50 METER', 40, 158));
  kata.push(...kalimat('ETERNA', 362, 152));
  if (!opsi.tanpaJumlahBaris2) kata.push(...kalimat('10', 476, 152));
  kata.push(...kalimat('Pcs', 530, 152), ...kalimat('PERBAIKAN', 582, 146), ...kalimat('LISTRIK -', 582, 158));
  // Baris 3
  if (!opsi.tanpaNo) kata.push(...kalimat('3', 12, 182));
  kata.push(...kalimat('LAMPU LED 18 WATT', 40, 182), ...kalimat('-', 362, 182), ...kalimat('12', 476, 182));
  kata.push(...kalimat('Pes', 530, 182), ...kalimat('PENGGANTIAN', 582, 182));
  // Penutup (tidak boleh ikut tabel)
  kata.push(...kalimat('Catatan: URGENT', 10, 220), ...kalimat('Dibuat oleh,', 40, 260), ...kalimat('1 Set', 470, 260));
  return kata;
}

describe('impor RKB dari gambar - pembaca teks', () => {
  it('membaca nomor RKB, tanggal, dan catatan', () => {
    const teks = 'RENCANA KEBUTUHAN BARANG\n0121/RKB/HCG/PPA-ADW/XII/2026\nTANGGAL : 08 December 2026\nCatatan: URGENT, UNIT BREAK DOWN\n';
    expect(cariNomorRkb(teks)).toBe('0121/RKB/HCG/PPA-ADW/XII/2026');
    expect(cariTanggal(teks)).toBe('2026-12-08');
    expect(cariCatatan(teks)).toBe('URGENT, UNIT BREAK DOWN');
  });

  it('tanggal bulan bahasa Indonesia dan angka', () => {
    expect(cariTanggal('Tanggal : 5 Agustus 2026')).toBe('2026-08-05');
    expect(cariTanggal('TANGGAL: 07/01/2027')).toBe('2027-01-07');
    expect(cariTanggal('tanpa tanggal')).toBeNull();
  });

  it('satuan dikenali, dan salah baca 1 huruf ditebak tapi ditandai', () => {
    expect(tebakSatuan('Pcs')).toEqual({ satuan: 'PC', pasti: true });
    expect(tebakSatuan('Roll')).toEqual({ satuan: 'ROLL', pasti: true });
    expect(tebakSatuan('Pes')).toEqual({ satuan: 'PC', pasti: false });
    expect(tebakSatuan('Ser')).toEqual({ satuan: 'SET', pasti: false });
    expect(tebakSatuan('Pc:')).toEqual({ satuan: 'PC', pasti: true });
    expect(tebakSatuan('xyzqw')).toBeNull();
  });

  it('angka mirip huruf dinormalkan hanya untuk token pendek', () => {
    expect(angkaMirip('З')).toBe('3');
    expect(angkaMirip('1O')).toBe('10');
    expect(angkaMirip('SOUND')).toBe('SOUND');
  });
});

describe('impor RKB dari gambar - tabel barang', () => {
  it('memecah baris & kolom, menggabung sel 2 baris, mengabaikan penutup', () => {
    const { barang, letak } = bacaTabelRkbLengkap(dokumenTiruan());
    expect(barang).toHaveLength(3);
    expect(barang[0]).toMatchObject({ namaBarang: 'KERTAS HVS A4 80 GSM', qty: 5, satuan: 'RIM', qtyTerbaca: true, satuanDikenali: true });
    expect(barang[1]).toMatchObject({
      namaBarang: 'KABEL NYM 3 X 2.5 MM ROLL 50 METER (ETERNA)',
      qty: 10,
      satuan: 'PC',
      keteranganDokumen: 'PERBAIKAN LISTRIK',
    });
    expect(barang[2]).toMatchObject({ namaBarang: 'LAMPU LED 18 WATT', qty: 12, satuan: 'PC', satuanDikenali: false });
    expect(letak?.barisY).toHaveLength(3);
  });

  it('tetap terbaca bila nomor baris (kolom NO) tidak terbaca OCR', () => {
    const { barang } = bacaTabelRkbLengkap(dokumenTiruan({ tanpaNo: true }));
    expect(barang.map((b) => b.namaBarang)).toEqual([
      'KERTAS HVS A4 80 GSM',
      'KABEL NYM 3 X 2.5 MM ROLL 50 METER (ETERNA)',
      'LAMPU LED 18 WATT',
    ]);
  });

  it('jumlah tidak terbaca ditandai, lalu diisi dari baca ulang sel JUMLAH', () => {
    const { barang } = bacaTabelRkbLengkap(dokumenTiruan({ tanpaJumlahBaris2: true }));
    expect(barang[1]).toMatchObject({ qty: 1, qtyTerbaca: false });
    const terisi = isiJumlahPerBaris(barang, ['99', 'З', null]);
    expect(terisi[0].qty).toBe(5); // sudah terbaca: tidak ditimpa
    expect(terisi[1]).toMatchObject({ qty: 3, qtyTerbaca: true });
    expect(terisi[2].qty).toBe(12);
    // jumlah nilai tidak sama dengan jumlah baris -> diabaikan
    expect(isiJumlahPerBaris(barang, ['3'])).toBe(barang);
  });

  it('tanpa judul tabel tidak menghasilkan barang', () => {
    expect(bacaTabelRkbLengkap(kalimat('FOTO ACAK TANPA TABEL', 10, 10)).barang).toEqual([]);
  });
});

describe('impor RKB dari gambar - perbaikan hasil OCR', () => {
  it('bulan romawi salah baca di nomor RKB dibetulkan dari tanggal', () => {
    expect(betulkanBulanRomawi('0121/RKB/HCG/PPA-ADW/MII/2026', '2026-12-08')).toBe('0121/RKB/HCG/PPA-ADW/XII/2026');
    expect(betulkanBulanRomawi('0121/RKB/HCG/PPA-ADW/XI1/2026', '2026-12-08')).toBe('0121/RKB/HCG/PPA-ADW/XII/2026');
    expect(betulkanBulanRomawi('0121/RKB/HCG/PPA-ADW/XI/2026', '2026-12-08')).toBe('0121/RKB/HCG/PPA-ADW/XI/2026');
    expect(betulkanBulanRomawi('0121/RKB/HCG/ADW/2026', '2026-12-08')).toBe('0121/RKB/HCG/ADW/2026');
    expect(betulkanBulanRomawi('0121/RKB/HCG/ADW/2026', null)).toBe('0121/RKB/HCG/ADW/2026');
  });

  it('baris tetap utuh walau satuan satu baris tidak terbaca (penanda dari kolom lain)', () => {
    const kata = [
      ...kalimat('NO', 10, 100), ...kalimat('NAMA BARANG', 160, 100), ...kalimat('JUMLAH', 466, 100), ...kalimat('SATUAN', 520, 100),
      ...kalimat('MIXER AUDIO', 40, 124), ...kalimat('1', 480, 124), ...kalimat('Set', 530, 124),
      // baris 2: nama 2 baris, hanya JUMLAH yang terbaca (satuan & NO hilang)
      ...kalimat('TRIPOD STAND SPEAKER', 40, 146), ...kalimat('INCH SPS-502M', 40, 158), ...kalimat('2', 480, 152),
      ...kalimat('LAMPU LED', 40, 182), ...kalimat('Pcs', 530, 182),
    ];
    const { barang } = bacaTabelRkbLengkap(kata);
    expect(barang.map((b) => b.namaBarang)).toEqual(['MIXER AUDIO', 'TRIPOD STAND SPEAKER INCH SPS-502M', 'LAMPU LED']);
    expect(barang.map((b) => b.qtyTerbaca)).toEqual([true, true, false]);
  });
});
