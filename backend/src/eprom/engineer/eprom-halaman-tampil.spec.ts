import { PDFDocument, degrees } from 'pdf-lib';
import { halamanTampil, petaHalaman } from './eprom-halaman-tampil';

// Halaman asli 600 x 800 (portrait). Pojok layar: kiri-atas (0,0),
// kanan-atas (lebar,0), kiri-bawah (0,tinggi).
const KOTAK = { x: 0, y: 0, width: 600, height: 800 };

describe('petaHalaman', () => {
  it('rotasi 0: sama dengan perhitungan lama (y dibalik)', () => {
    const h = petaHalaman(KOTAK, 0);
    expect([h.lebar, h.tinggi, h.sudut]).toEqual([600, 800, 0]);
    expect(h.titik(0, 0)).toEqual({ x: 0, y: 800 });
    expect(h.titik(600, 800)).toEqual({ x: 600, y: 0 });
  });

  it('rotasi 90: halaman tampil landscape, kiri-atas layar = kiri-bawah asli', () => {
    const h = petaHalaman(KOTAK, 90);
    expect([h.lebar, h.tinggi]).toEqual([800, 600]);
    expect(h.titik(0, 0)).toEqual({ x: 0, y: 0 });
    expect(h.titik(800, 0)).toEqual({ x: 0, y: 800 }); // kanan-atas layar = kiri-atas asli
    expect(h.titik(0, 600)).toEqual({ x: 600, y: 0 }); // kiri-bawah layar = kanan-bawah asli
  });

  it('rotasi 180: kiri-atas layar = kanan-bawah asli', () => {
    const h = petaHalaman(KOTAK, 180);
    expect([h.lebar, h.tinggi]).toEqual([600, 800]);
    expect(h.titik(0, 0)).toEqual({ x: 600, y: 0 });
    expect(h.titik(600, 800)).toEqual({ x: 0, y: 800 });
  });

  it('rotasi 270 (dan -90): kiri-atas layar = kanan-atas asli', () => {
    for (const r of [270, -90]) {
      const h = petaHalaman(KOTAK, r);
      expect([h.lebar, h.tinggi, h.sudut]).toEqual([800, 600, 270]);
      expect(h.titik(0, 0)).toEqual({ x: 600, y: 800 });
      expect(h.titik(800, 600)).toEqual({ x: 0, y: 0 });
    }
  });

  it('CropBox bergeser: koordinat ikut offset CropBox', () => {
    const h = petaHalaman({ x: 50, y: 100, width: 500, height: 600 }, 0);
    expect([h.lebar, h.tinggi]).toEqual([500, 600]);
    expect(h.titik(0, 0)).toEqual({ x: 50, y: 700 });
    expect(h.titik(500, 600)).toEqual({ x: 550, y: 100 });
  });
});

describe('halamanTampil (PDFPage sungguhan)', () => {
  it('membaca rotasi & CropBox dari halaman', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    page.setRotation(degrees(90));
    page.setCropBox(20, 30, 500, 700);
    const h = halamanTampil(page);
    expect([h.lebar, h.tinggi, h.sudut]).toEqual([700, 500, 90]);
    expect(h.titik(0, 0)).toEqual({ x: 20, y: 30 });
  });

  it('CropBox lebih besar dari MediaBox dipotong ke MediaBox (seperti pdf.js)', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    page.setCropBox(-10, -10, 1000, 1000);
    const h = halamanTampil(page);
    expect([h.lebar, h.tinggi]).toEqual([600, 800]);
  });
});
