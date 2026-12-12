import {
  apakahFotoDiizinkan,
  apakahFotoHeic,
  galatTipeFoto,
} from './tipe-foto.bantuan';

describe('tipe-foto.bantuan', () => {
  it('menerima JPG (termasuk varian image/jpg & image/pjpeg), PNG, dan WEBP', () => {
    for (const mimetype of [
      'image/jpeg',
      'image/jpg',
      'image/pjpeg',
      'image/png',
      'image/webp',
      'IMAGE/JPEG',
    ]) {
      expect(apakahFotoDiizinkan({ mimetype })).toBe(true);
    }
  });

  it('menolak PDF dan HEIC yang belum dikonversi', () => {
    expect(apakahFotoDiizinkan({ mimetype: 'application/pdf' })).toBe(false);
    expect(apakahFotoDiizinkan({ mimetype: 'image/heic' })).toBe(false);
  });

  it('mengenali HEIC dari MIME atau ekstensi nama file', () => {
    expect(apakahFotoHeic({ mimetype: 'image/heic' })).toBe(true);
    expect(apakahFotoHeic({ mimetype: 'image/heif' })).toBe(true);
    expect(
      apakahFotoHeic({
        mimetype: 'application/octet-stream',
        originalname: 'IMG_0001.HEIC',
      }),
    ).toBe(true);
    expect(
      apakahFotoHeic({ mimetype: 'image/jpeg', originalname: 'foto.jpg' }),
    ).toBe(false);
  });

  it('pesan galat HEIC menjelaskan cara memperbaiki, pesan lain menyebut format', () => {
    expect(
      galatTipeFoto('File nota', { mimetype: 'image/heic' }).message,
    ).toMatch(/HEIC \(iPhone\)/);
    expect(
      galatTipeFoto('File nota', { mimetype: 'application/pdf' }).message,
    ).toBe('File nota harus berupa JPG, PNG, atau WEBP.');
  });
});
