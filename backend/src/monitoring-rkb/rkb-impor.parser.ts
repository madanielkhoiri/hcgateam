// ==================================================
// Pembaca dokumen RKB (Rencana Kebutuhan Barang) dari hasil OCR.
// Masukan: kata-kata hasil OCR beserta posisinya (overlay OCR.space).
// Keluaran: nomor RKB, tanggal, dan daftar barang (nama, qty, satuan).
//
// Cara kerja tabel:
// 1. Cari baris judul tabel (NO, NAMA BARANG, MERK, JUMLAH, SATUAN,
//    KETERANGAN) untuk tahu letak tiap kolom.
// 2. Kata di bawah judul sampai "Catatan"/"Dibuat oleh" = isi tabel.
//    Kolom dipisah berdasarkan celah kosong vertikal di antara kata
//    (garis tabel tidak terbaca OCR), lalu tiap celah dicocokkan ke
//    judul kolom terdekat.
// 3. Angka di kolom NO menandai baris; kata lain ikut ke nomor baris
//    yang posisi vertikalnya paling dekat (isi sel bisa 2-3 baris).
// ==================================================

export type KataOcr = { teks: string; x0: number; x1: number; y0: number; y1: number };

export type BarangImpor = {
  namaBarang: string;
  qty: number;
  satuan: string;
  /** Teks satuan seperti tertulis di dokumen (mis. "Pcs"). */
  satuanAsli: string;
  keteranganDokumen: string;
  /** false bila angka jumlah tidak terbaca (qty diisi 1, wajib dicek). */
  qtyTerbaca: boolean;
  /** false bila satuan tidak dikenali (diisi UNIT, wajib dicek). */
  satuanDikenali: boolean;
};

export type HasilImporRkb = {
  nomorRkb: string | null;
  tanggal: string | null;
  barang: BarangImpor[];
  catatan: string | null;
};

const BULAN: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2, pebruari: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, agt: 8, agus: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, nopember: 11, november: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

/** Satuan di dokumen -> satuan inventory (enum ItemUnit). */
const PETA_SATUAN: Record<string, string> = {
  set: 'SET', sets: 'SET',
  pc: 'PC', pcs: 'PC', piece: 'PC', pieces: 'PC', biji: 'PC', bh: 'BUAH', buah: 'BUAH',
  unit: 'UNIT', unt: 'UNIT',
  roll: 'ROLL', rol: 'ROLL', rl: 'ROLL',
  m: 'METER', mtr: 'METER', meter: 'METER',
  cm: 'CM', mm: 'MM', m2: 'M2', m3: 'M3',
  kg: 'KG', kilo: 'KG', kilogram: 'KG',
  l: 'LITER', ltr: 'LITER', liter: 'LITER', litre: 'LITER',
  btl: 'BOTOL', botol: 'BOTOL', bottle: 'BOTOL',
  btg: 'BATANG', batang: 'BATANG',
  dus: 'DUS', dos: 'DUS', box: 'KOTAK', bx: 'KOTAK', kotak: 'KOTAK', ktk: 'KOTAK',
  krg: 'KARUNG', karung: 'KARUNG',
  koli: 'KOLI', coli: 'KOLI',
  lbr: 'LEMBAR', lembar: 'LEMBAR', sheet: 'LEMBAR',
  lusin: 'LUSI', lsn: 'LUSI', lusi: 'LUSI', dozen: 'LUSI',
  pac: 'PAC', pack: 'PAC', pak: 'PAC', pck: 'PAC', pax: 'PAC',
  ret: 'RET', rit: 'RET',
  rim: 'RIM', ream: 'RIM',
  sak: 'SAK', zak: 'SAK',
  tabung: 'TABUNG', tbg: 'TABUNG', tube: 'TUBE',
  derijen: 'DERIJEN', jerigen: 'DERIJEN', jerrycan: 'DERIJEN', drijen: 'DERIJEN',
};

export function petakanSatuan(teks: string): string | null {
  const kunci = teks.toLowerCase().replace(/[^a-z0-9]/g, '');
  return PETA_SATUAN[kunci] ?? null;
}

/** Satuan umum, urut dari yang paling sering dipakai (penentu bila mirip dua-duanya). */
const SATUAN_UMUM = ['pcs', 'set', 'unit', 'roll', 'buah', 'meter', 'box', 'dus', 'pack', 'liter', 'botol', 'lembar', 'rim', 'sak', 'kg'];

function jarakEdit(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

/**
 * Satuan hasil OCR yang salah baca 1 huruf (Pes, Pc:, Ser, Sct) ditebak ke
 * satuan umum terdekat. Hasil tebakan ditandai supaya dicek pengguna.
 */
export function tebakSatuan(teks: string): { satuan: string; pasti: boolean } | null {
  const pasti = petakanSatuan(teks);
  if (pasti) return { satuan: pasti, pasti: true };
  const kunci = teks.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (kunci.length < 2) return null;
  if (kunci.startsWith('pc')) return { satuan: 'PC', pasti: false };
  for (const calon of SATUAN_UMUM) {
    if (Math.abs(calon.length - kunci.length) <= 1 && jarakEdit(kunci, calon) <= 1) {
      return { satuan: PETA_SATUAN[calon], pasti: false };
    }
  }
  return null;
}

function rapikan(teks: string): string {
  return teks.replace(/\s+/g, ' ').trim();
}

export function cariNomorRkb(teks: string): string | null {
  const m = teks.match(/\b[0-9A-Z]{1,6}\s*\/\s*RKB\s*\/[A-Z0-9/.\- ]*?\d{4}\b/i);
  return m ? m[0].replace(/\s+/g, '').toUpperCase() : null;
}

export function cariTanggal(teks: string): string | null {
  // Utamakan yang berlabel "TANGGAL", baru tanggal apa pun di dokumen.
  const pola = /(\d{1,2})[\s\-/.]+([A-Za-z]{3,10})[\s\-/.,]+(\d{4})/g;
  const sesudahLabel = teks.match(/tanggal\s*[:.]?\s*(\d{1,2}[\s\-/.]+[A-Za-z]{3,10}[\s\-/.,]+\d{4})/i);
  const kandidat = sesudahLabel ? [sesudahLabel[1]] : [...teks.matchAll(pola)].map((m) => m[0]);
  for (const k of kandidat) {
    const m = k.match(/(\d{1,2})[\s\-/.]+([A-Za-z]{3,10})[\s\-/.,]+(\d{4})/);
    if (!m) continue;
    const bulan = BULAN[m[2].toLowerCase()] ?? BULAN[m[2].toLowerCase().slice(0, 3)];
    const hari = Number(m[1]);
    if (!bulan || hari < 1 || hari > 31) continue;
    return `${m[3]}-${String(bulan).padStart(2, '0')}-${String(hari).padStart(2, '0')}`;
  }
  const angka = teks.match(/tanggal\s*[:.]?\s*(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/i);
  if (angka) return `${angka[3]}-${angka[2].padStart(2, '0')}-${angka[1].padStart(2, '0')}`;
  return null;
}

export function cariCatatan(teks: string): string | null {
  const m = teks.match(/catatan\s*:?\s*([^\n]+)/i);
  return m ? rapikan(m[1]) || null : null;
}

function angkaQty(teks: string): number | null {
  const t = teks.replace(/[^0-9.,]/g, '');
  if (!t) return null;
  // 1.000 -> 1000 ; 2,5 -> 2.5 ; 2.5 -> 2.5
  let normal = t;
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) normal = t.replace(/\./g, '');
  else normal = t.replace(',', '.');
  const n = Number(normal);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const tengahX = (k: KataOcr) => (k.x0 + k.x1) / 2;
const tengahY = (k: KataOcr) => (k.y0 + k.y1) / 2;

type JenisKolom = 'no' | 'nama' | 'merk' | 'jumlah' | 'satuan' | 'keterangan';

/** Cari posisi judul kolom tabel. */
function cariJudul(kata: KataOcr[]): { y: number; bawah: number; jumlah: KataOcr | null; kolom: Array<{ jenis: JenisKolom; x: number }> } | null {
  const upper = (k: KataOcr) => k.teks.toUpperCase().replace(/[^A-Z/]/g, '');
  const nama = kata.find((k, i) => upper(k) === 'NAMA' && kata.some((l, j) => j !== i && upper(l) === 'BARANG' && Math.abs(tengahY(l) - tengahY(k)) < (k.y1 - k.y0) && l.x0 > k.x0));
  if (!nama) return null;
  const tinggi = Math.max(4, nama.y1 - nama.y0);
  const sebaris = kata.filter((k) => Math.abs(tengahY(k) - tengahY(nama)) < tinggi);
  const barang = sebaris.find((k) => upper(k) === 'BARANG' && k.x0 > nama.x0);
  const kolom: Array<{ jenis: JenisKolom; x: number }> = [
    { jenis: 'nama', x: (nama.x0 + (barang?.x1 ?? nama.x1)) / 2 },
  ];
  for (const k of sebaris) {
    const u = upper(k);
    if (u === 'NO' || u === 'NO.') kolom.push({ jenis: 'no', x: tengahX(k) });
    else if (u.startsWith('MERK') || u.startsWith('MEREK') || u.startsWith('TYPE') || u.startsWith('SPESIFIKASI')) kolom.push({ jenis: 'merk', x: tengahX(k) });
    else if (u.startsWith('JUMLAH') || u === 'QTY' || u === 'VOL') kolom.push({ jenis: 'jumlah', x: tengahX(k) });
    else if (u.startsWith('SATUAN') || u === 'UNIT' || u === 'SAT') kolom.push({ jenis: 'satuan', x: tengahX(k) });
    else if (u.startsWith('KETERANGAN') || u === 'KET') kolom.push({ jenis: 'keterangan', x: tengahX(k) });
  }
  // Satu judul per jenis (ambil yang pertama).
  const unik = kolom.filter((k, i) => kolom.findIndex((l) => l.jenis === k.jenis) === i);
  if (!unik.some((k) => k.jenis === 'jumlah')) return null;
  const jumlah = sebaris.find((k) => /^(JUMLAH|QTY|VOL)/.test(upper(k))) ?? null;
  return { y: tengahY(nama), bawah: Math.max(...sebaris.map((k) => k.y1)), jumlah, kolom: unik.sort((a, b) => a.x - b.x) };
}

/** Bagi rentang x menjadi segmen kolom berdasarkan celah kosong di antara kata. */
function segmenKolom(kata: KataOcr[]): Array<{ x0: number; x1: number }> {
  // Spasi antar kata dalam satu sel lebih sempit dari celah antar kolom:
  // celah < 0,6 x tinggi huruf dianggap masih satu kolom.
  const tinggi = [...kata.map((k) => k.y1 - k.y0)].sort((a, b) => a - b)[Math.floor(kata.length / 2)] || 8;
  const celah = Math.max(2, tinggi * 0.6);
  const urut = [...kata].sort((a, b) => a.x0 - b.x0);
  const segmen: Array<{ x0: number; x1: number }> = [];
  for (const k of urut) {
    const akhir = segmen[segmen.length - 1];
    if (akhir && k.x0 <= akhir.x1 + celah) akhir.x1 = Math.max(akhir.x1, k.x1);
    else segmen.push({ x0: k.x0, x1: k.x1 });
  }
  return segmen;
}

/** Posisi tabel untuk membaca ulang kolom JUMLAH (angka satu digit sering terlewat). */
export type LetakTabel = {
  kolomJumlah: { x0: number; x1: number };
  y0: number;
  y1: number;
  /** Titik tengah vertikal tiap baris barang, urut sesuai hasil.barang. */
  barisY: number[];
  tinggiHuruf: number;
};

export function bacaTabelRkb(kata: KataOcr[]): BarangImpor[] {
  return bacaTabelRkbLengkap(kata).barang;
}

export function bacaTabelRkbLengkap(kata: KataOcr[]): { barang: BarangImpor[]; letak: LetakTabel | null } {
  const kosong = { barang: [] as BarangImpor[], letak: null };
  const judul = cariJudul(kata);
  if (!judul) return kosong;

  // Isi tabel: di bawah judul, berhenti di "Catatan" / "Dibuat oleh".
  const penutup = kata
    .filter((k) => tengahY(k) > judul.bawah && /^(catatan|dibuat|diperiksa|disetujui)/i.test(k.teks))
    .map((k) => k.y0);
  const batasBawah = penutup.length ? Math.min(...penutup) : Infinity;
  const isi = kata.filter((k) => k.y0 >= judul.bawah - 1 && tengahY(k) < batasBawah && rapikan(k.teks));
  if (!isi.length) return kosong;

  // Segmen kolom -> jenis kolom. Kolom NO hanya untuk segmen berisi angka
  // pendek. Judul yang letaknya di dalam segmen diutamakan; bila tidak ada,
  // pakai judul terdekat dari tengah segmen.
  const segmen = segmenKolom(isi).map((s) => {
    const kataSegmen = isi.filter((k) => k.x0 >= s.x0 && k.x1 <= s.x1);
    const semuaAngka = kataSegmen.every((k) => /^\d{1,3}\.?$/.test(k.teks.trim()));
    const calon = judul.kolom.filter((j) => j.jenis !== 'no' || semuaAngka);
    const tengah = (s.x0 + s.x1) / 2;
    const terdekat = (daftar: typeof calon) =>
      daftar.reduce((a, b) => (Math.abs(b.x - tengah) < Math.abs(a.x - tengah) ? b : a));
    const didalam = calon.filter((j) => j.x >= s.x0 && j.x <= s.x1);
    const pilih = didalam.length ? terdekat(didalam) : calon.length ? terdekat(calon) : null;
    return { ...s, jenis: (pilih?.jenis ?? 'nama') as JenisKolom };
  });
  const jenisKata = (k: KataOcr): JenisKolom => {
    const s = segmen.find((g) => k.x0 >= g.x0 - 0.5 && k.x1 <= g.x1 + 0.5);
    return s?.jenis ?? 'nama';
  };

  // Penanda baris: isi kolom NO, JUMLAH, dan SATUAN (selalu di tengah
  // tinggi baris). Ketiganya digabung karena OCR kadang melewatkan salah
  // satu (angka satu digit, satuan pendek); posisi yang berdekatan
  // dianggap satu baris.
  const tinggiHuruf = [...isi.map((k) => k.y1 - k.y0)].sort((a, b) => a - b)[Math.floor(isi.length / 2)] || 8;
  const posisiPenanda = isi
    .filter(
      (k) =>
        (jenisKata(k) === 'no' && /^\d{1,3}\.?$/.test(k.teks.trim())) ||
        (jenisKata(k) === 'jumlah' && angkaQty(k.teks) !== null) ||
        (jenisKata(k) === 'satuan' && /[a-z]/i.test(k.teks)),
    )
    .map(tengahY)
    .sort((a, b) => a - b);
  if (!posisiPenanda.length) return kosong;
  const kelompok: number[][] = [];
  for (const y of posisiPenanda) {
    const akhir = kelompok[kelompok.length - 1];
    if (akhir && y - akhir[akhir.length - 1] < tinggiHuruf * 1.2) akhir.push(y);
    else kelompok.push([y]);
  }
  const penanda = kelompok.map((g) => g.reduce((a, b) => a + b, 0) / g.length);

  const baris = penanda.map(() => ({ nama: [] as KataOcr[], merk: [] as KataOcr[], jumlah: [] as KataOcr[], satuan: [] as KataOcr[], keterangan: [] as KataOcr[] }));
  for (const k of isi) {
    const jenis = jenisKata(k);
    if (jenis === 'no') continue;
    const y = tengahY(k);
    let terdekat = 0;
    for (let i = 1; i < penanda.length; i++) {
      if (Math.abs(penanda[i] - y) < Math.abs(penanda[terdekat] - y)) terdekat = i;
    }
    baris[terdekat][jenis].push(k);
  }

  const gabung = (daftar: KataOcr[]) => {
    const tinggi = daftar.length ? Math.max(...daftar.map((k) => k.y1 - k.y0)) : 0;
    return rapikan(
      [...daftar]
        .sort((a, b) => (Math.abs(tengahY(a) - tengahY(b)) < tinggi / 2 ? a.x0 - b.x0 : tengahY(a) - tengahY(b)))
        .map((k) => k.teks)
        .join(' '),
    );
  };

  const hasil: BarangImpor[] = [];
  const barisY: number[] = [];
  for (const [i, b] of baris.entries()) {
    const nama = gabung(b.nama);
    if (!nama) continue;
    barisY.push(penanda[i]);
    const merk = gabung(b.merk).replace(/^[-–—\s]+$/, '');
    const qty = angkaQty(gabung(b.jumlah));
    const satuanAsli = gabung(b.satuan);
    const satuan = tebakSatuan(satuanAsli.split(' ')[0] ?? '');
    hasil.push({
      namaBarang: merk ? `${nama} (${merk})` : nama,
      qty: qty ?? 1,
      satuan: satuan?.satuan ?? 'UNIT',
      satuanAsli,
      keteranganDokumen: gabung(b.keterangan).replace(/\s*-\s*$/, ''),
      qtyTerbaca: qty !== null,
      satuanDikenali: satuan?.pasti ?? false,
    });
  }
  const segJumlah = segmen.filter((g) => g.jenis === 'jumlah');
  const x0 = Math.min(judul.jumlah?.x0 ?? Infinity, ...segJumlah.map((g) => g.x0));
  const x1 = Math.max(judul.jumlah?.x1 ?? -Infinity, ...segJumlah.map((g) => g.x1));
  const letak: LetakTabel | null = Number.isFinite(x0) && Number.isFinite(x1) && hasil.length
    ? {
        kolomJumlah: { x0, x1 },
        y0: judul.bawah,
        y1: Number.isFinite(batasBawah) ? batasBawah : Math.max(...isi.map((k) => k.y1)),
        barisY,
        tinggiHuruf,
      }
    : null;
  return { barang: hasil, letak };
}

/** Huruf yang sering terbaca OCR sebagai pengganti angka (mis. З Kiril untuk 3). */
const HURUF_MIRIP_ANGKA: Record<string, string> = {
  'З': '3', 'з': '3', 'Ӡ': '3', 'ӡ': '3',
  'O': '0', 'o': '0', 'О': '0', 'о': '0', 'D': '0',
  'I': '1', 'l': '1', '|': '1', '!': '1', 'І': '1', 'i': '1',
  'S': '5', 's': '5', 'Б': '6', 'b': '6', 'Z': '2', 'z': '2', 'B': '8',
};

export function angkaMirip(teks: string): string {
  const t = teks.trim();
  // Hanya untuk token pendek (isi sel JUMLAH), bukan kata biasa.
  if (t.length > 4) return t;
  return [...t].map((c) => HURUF_MIRIP_ANGKA[c] ?? c).join('');
}

/**
 * Gabungkan angka hasil baca ulang kolom JUMLAH ke baris yang jumlahnya
 * belum terbaca. Angka dicocokkan ke baris terdekat secara vertikal.
 */
export function isiJumlahTerlewat(barang: BarangImpor[], barisY: number[], angka: Array<{ teks: string; y: number }>): BarangImpor[] {
  const hasil = barang.map((b) => ({ ...b }));
  const jarakBaris = barisY.length > 1 ? Math.min(...barisY.slice(1).map((y, i) => y - barisY[i])) : Infinity;
  for (const a of angka) {
    const teks = angkaMirip(a.teks);
    const qty = angkaQty(teks);
    if (qty === null || !/^\d+([.,]\d+)?$/.test(teks)) continue;
    let i = 0;
    for (let j = 1; j < barisY.length; j++) if (Math.abs(barisY[j] - a.y) < Math.abs(barisY[i] - a.y)) i = j;
    if (Math.abs(barisY[i] - a.y) > jarakBaris / 2 || hasil[i].qtyTerbaca) continue;
    hasil[i].qty = qty;
    hasil[i].qtyTerbaca = true;
  }
  return hasil;
}

const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/**
 * Nomor RKB biasanya memuat bulan romawi sebelum tahun (.../XII/2026).
 * OCR sering salah baca (MII, XI1); bila bagian itu bukan romawi yang sah,
 * ganti dengan bulan romawi dari tanggal dokumen.
 */
export function betulkanBulanRomawi(nomor: string | null, tanggal: string | null): string | null {
  if (!nomor || !tanggal) return nomor;
  const bulan = Number(tanggal.slice(5, 7));
  if (!bulan) return nomor;
  return nomor.replace(/\/([A-Z0-9]{1,5})\/(\d{4})$/, (utuh, bagian: string, tahun: string) => {
    if (ROMAWI.includes(bagian) || /^\d{1,2}$/.test(bagian)) return utuh;
    // Hanya bila mirip romawi (huruf I/V/X/L/M/1), bukan kode lain.
    if (!/^[IVXLM1l]+$/.test(bagian)) return utuh;
    return `/${ROMAWI[bulan - 1]}/${tahun}`;
  });
}

export function bacaDokumenRkb(teks: string, kata: KataOcr[]): HasilImporRkb {
  const tanggal = cariTanggal(teks);
  return {
    nomorRkb: betulkanBulanRomawi(cariNomorRkb(teks), tanggal),
    tanggal,
    barang: bacaTabelRkb(kata),
    catatan: cariCatatan(teks),
  };
}
