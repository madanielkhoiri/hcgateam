import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import sharp from 'sharp';
import { EpromReportPdfService } from '../reports/eprom-report-pdf.service';
import { EpromSafetyMeetingService } from '../safety-meeting/eprom-safety-meeting.service';
import { EpromProgressService } from './eprom-progress.service';
import { checklistPeralatan } from './katalog-inspeksi-peralatan';

const aktor = { id: 7, username: 'pengawas', role: UserRole.ADMIN };
const project = { namaProject: 'Sport Hall', kontrak: { vendor: { namaVendor: 'PT OPP' } } };

async function foto(): Promise<Express.Multer.File> {
  const buffer = await sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 200, g: 60, b: 40 } } }).png().toBuffer();
  return { buffer, originalname: 'foto.png', mimetype: 'image/png', size: buffer.length } as Express.Multer.File;
}

function siapkanProgress(itemTersimpan?: any) {
  const create = jest.fn(({ data }) => Promise.resolve({ id: 1, ...data }));
  const update = jest.fn(({ data }) => Promise.resolve({ id: 1, ...data }));
  const prisma: any = {
    project: { findUnique: jest.fn().mockResolvedValue(project) },
    user: { findUnique: jest.fn().mockResolvedValue({ name: 'Budi Pengawas' }) },
    inspeksiPeralatan: { create, update, findUnique: jest.fn().mockResolvedValue(itemTersimpan ?? null) },
  };
  const akses: any = { wajibAksesProject: jest.fn(), isVendor: () => false };
  const file: any = {
    simpanDokumen: jest.fn((f: any, folder: string) => `${folder}/${Math.random()}.png`),
    simpanBuffer: jest.fn((_b: Buffer, nama: string, folder: string) => `${folder}/${nama}`),
    hapus: jest.fn(), resolveAbsolut: jest.fn(() => '/tidak/ada.png'),
  };
  const service = new EpromProgressService(prisma, akses, file, new EpromReportPdfService());
  return { service, create, update, file };
}

const isianGerinda = (hasil: (i: number) => [string, string]) => {
  const template = checklistPeralatan('Gerinda Tangan')!;
  return {
    tanggal: '2026-12-02', pengawas: 'Budi', jenisPeralatan: 'Gerinda Tangan', merk: 'Bosch', nomorUnit: 'KIP-01', jenisInspeksi: 'Awal',
    checklist: template.map((_, i) => ({ hasil: hasil(i)[0], catatan: hasil(i)[1] })),
  };
};

describe('Katalog Inspeksi Peralatan', () => {
  it('urut Fungsi dulu lalu Safety, plus 2 item umum', () => {
    const daftar = checklistPeralatan('Gerinda Tangan')!;
    expect(daftar).toHaveLength(11);
    expect(daftar[0].aspek).toBe('Fungsi');
    expect(daftar.at(-1)).toEqual({ item: 'Dokumen dan label inspeksi sesuai jika diwajibkan', aspek: 'Safety' });
    expect(daftar.some((x) => x.item === 'Kondisi fisik dan kelengkapan aman')).toBe(true);
  });

  it('alat di luar katalog = null', () => {
    expect(checklistPeralatan('Alat Fiktif')).toBeNull();
  });

  it('semua alat di katalog punya checklist khusus dengan pemeriksaan Fungsi dan Safety', () => {
    const { KATALOG_INSPEKSI_PERALATAN } = jest.requireActual('./katalog-inspeksi-peralatan');
    const semua = Object.keys(KATALOG_INSPEKSI_PERALATAN);
    expect(semua.length).toBe(66);
    for (const nama of semua) {
      const daftar = checklistPeralatan(nama);
      expect(daftar).not.toBeNull();
      expect(daftar!.some((item) => item.aspek === 'Fungsi')).toBe(true);
      expect(daftar!.some((item) => item.aspek === 'Safety')).toBe(true);
      // Tidak ada item ganda dalam satu alat.
      expect(new Set(daftar!.map((item) => item.item)).size).toBe(daftar!.length);
    }
    expect(checklistPeralatan('Palu')!.map((item) => item.item)).toContain('Kepala palu terpasang kuat, tidak goyang atau retak');
  });
});

describe('Inspeksi Peralatan digital', () => {
  it('menolak alat yang checklist-nya belum tersedia', async () => {
    const { service } = siapkanProgress();
    await expect(service.buatForm(aktor, 'inspeksi-peralatan', 1, JSON.stringify({ ...isianGerinda(() => ['Baik', '']), jenisPeralatan: 'Alat Fiktif' }), [await foto()]))
      .rejects.toThrow(/belum tersedia/);
  });

  it('Tidak Baik / N/A wajib ada keterangan', async () => {
    const { service } = siapkanProgress();
    await expect(service.buatForm(aktor, 'inspeksi-peralatan', 1, JSON.stringify(isianGerinda((i) => [i === 2 ? 'N/A' : 'Baik', ''])), [await foto()]))
      .rejects.toThrow(/wajib diisi untuk/);
  });

  it('wajib minimal 1 foto', async () => {
    const { service } = siapkanProgress();
    await expect(service.buatForm(aktor, 'inspeksi-peralatan', 1, JSON.stringify(isianGerinda(() => ['Baik', ''])), []))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('ada Tidak Baik -> NOT READY, temuan Open, PDF dibuat', async () => {
    const { service, create, file } = siapkanProgress();
    await service.buatForm(aktor, 'inspeksi-peralatan', 1, JSON.stringify(isianGerinda((i) => (i === 3 ? ['Tidak Baik', 'Guard retak'] : ['Baik', '']))), [await foto()]);
    const data = create.mock.calls[0][0].data;
    expect(data.formData).toMatchObject({ statusTindakLanjut: 'Open', kesimpulan: expect.stringMatching(/NOT READY/) });
    expect(data.formData.checklist[3]).toMatchObject({ hasil: 'Tidak Baik', catatan: 'Guard retak' });
    const pdf = (file.simpanBuffer as jest.Mock).mock.calls[0][0] as Buffer;
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('closing wajib tindakan perbaikan + foto, lalu status Closed', async () => {
    const tersimpan = { id: 1, projectId: 1, fileUrl: 'lama.pdf', formData: { ...isianGerinda(() => ['Baik', '']), statusTindakLanjut: 'Open', fileUrls: [] } };
    const { service, update } = siapkanProgress(tersimpan);
    await expect(service.ubahStatusTindakLanjut(aktor, 'inspeksi-peralatan', 1, 'Closed', [await foto()], '')).rejects.toThrow(/wajib diisi/);
    await service.ubahStatusTindakLanjut(aktor, 'inspeksi-peralatan', 1, 'Closed', [await foto()], 'Guard diganti baru, uji ulang OK');
    expect(update.mock.calls[0][0].data.formData).toMatchObject({ statusTindakLanjut: 'Closed', catatanClosing: 'Guard diganti baru, uji ulang OK', ditutupOleh: 'Budi Pengawas' });
  });
});

describe('Fatigue Test digital', () => {
  function siapkanFatigue() {
    const create = jest.fn(({ data }) => Promise.resolve({ id: 1, ...data }));
    const prisma: any = { project: { findUnique: jest.fn().mockResolvedValue(project) }, epromSafetyMeetingFile: { create } };
    const akses: any = { wajibAksesMenuProject: jest.fn() };
    const file: any = { simpanDokumen: jest.fn(() => 'foto.png'), simpanBuffer: jest.fn((b: Buffer) => { expect(b.subarray(0, 4).toString()).toBe('%PDF'); return 'laporan.pdf'; }), hapus: jest.fn() };
    return { service: new EpromSafetyMeetingService(prisma, akses, file, new EpromReportPdfService()), create };
  }
  const dasar = { tanggal: '2026-12-02', jam: '07:00', lokasi: 'Workshop', pengawas: 'A', pemateri: 'B', pemeriksa: 'C', materi: 'Fatigue', jumlahDiperiksa: 20, jumlahTemuan: 1 };
  const temuan = { nama: 'Andi', nrp: '123', jabatan: 'Operator', temuan: 'Kurang tidur', tindakan: 'Istirahat', keputusan: 'Tidak diizinkan bekerja', pemberiKeputusan: 'Medic', status: 'Open', catatanClosing: '' };

  it('jumlah temuan tidak boleh melebihi jumlah diperiksa', async () => {
    const { service } = siapkanFatigue();
    await expect(service.buatFatigueForm(aktor, 1, JSON.stringify({ ...dasar, jumlahTemuan: 25, temuan: [] }), [await foto()], [await foto()])).rejects.toThrow(/melebihi/);
  });

  it('closing temuan wajib keterangan & keputusan final', async () => {
    const { service } = siapkanFatigue();
    await expect(service.buatFatigueForm(aktor, 1, JSON.stringify({ ...dasar, temuan: [{ ...temuan, status: 'Closed', keputusan: 'Menunggu evaluasi', catatanClosing: 'ok' }] }), [await foto()], [await foto()]))
      .rejects.toThrow(/keputusan final/);
  });

  it('foto kegiatan & absensi wajib', async () => {
    const { service } = siapkanFatigue();
    await expect(service.buatFatigueForm(aktor, 1, JSON.stringify({ ...dasar, temuan: [temuan] }), [await foto()], [])).rejects.toThrow(/wajib diunggah/);
  });

  it('laporan lengkap tersimpan sebagai FATIGUE_TEST dengan PDF', async () => {
    const { service, create } = siapkanFatigue();
    await service.buatFatigueForm(aktor, 1, JSON.stringify({ ...dasar, temuan: [temuan] }), [await foto()], [await foto(), await foto()]);
    const data = create.mock.calls[0][0].data;
    expect(data).toMatchObject({ tipe: 'FATIGUE_TEST', fileUrl: 'laporan.pdf', formData: { jumlahDiperiksa: 20, jumlahTemuan: 1 } });
    expect(data.formData.fotoAbsensi).toHaveLength(2);
  });
});

describe('Draft Fatigue Test di server (termasuk foto)', () => {
  function siapkanDraft(draftLama: any = null) {
    const upsert = jest.fn(({ create, update }) => Promise.resolve({ id: 3, ...(draftLama ? update : create) }));
    const del = jest.fn().mockResolvedValue({});
    const prisma: any = {
      epromFormDraft: { findUnique: jest.fn().mockResolvedValue(draftLama), upsert, delete: del },
      project: { findUnique: jest.fn().mockResolvedValue(project) },
      epromSafetyMeetingFile: { create: jest.fn(({ data }) => Promise.resolve({ id: 1, ...data })) },
    };
    let n = 0;
    const file: any = { simpanDokumen: jest.fn(() => `draft/foto-${++n}.png`), simpanBuffer: jest.fn(() => 'laporan.pdf'), hapus: jest.fn() };
    const service = new EpromSafetyMeetingService(prisma, { wajibAksesMenuProject: jest.fn() } as any, file, new EpromReportPdfService());
    return { service, upsert, del, file };
  }

  it('menyimpan isian + foto kegiatan & absensi', async () => {
    const { service, upsert } = siapkanDraft();
    await service.simpanDraftFatigue(aktor, 1, JSON.stringify({ lokasi: 'Workshop' }), [await foto()], [await foto(), await foto()]);
    expect(upsert.mock.calls[0][0].create).toMatchObject({ jenis: 'fatigue-test', userId: 7, formData: { lokasi: 'Workshop' }, fotoPaths: { kegiatan: ['draft/foto-1.png'], absensi: ['draft/foto-2.png', 'draft/foto-3.png'] } });
  });

  it('menyimpan ulang mengganti foto draft lama (file lama dihapus)', async () => {
    const { service, file } = siapkanDraft({ id: 3, fotoPaths: { kegiatan: ['lama-1.png'], absensi: ['lama-2.png'] } });
    await service.simpanDraftFatigue(aktor, 1, '{}', [await foto()], []);
    expect(file.hapus).toHaveBeenCalledWith('lama-1.png');
    expect(file.hapus).toHaveBeenCalledWith('lama-2.png');
  });

  it('setelah laporan disubmit, draft & fotonya dihapus', async () => {
    const { service, del, file } = siapkanDraft({ id: 3, fotoPaths: { kegiatan: ['lama-1.png'] } });
    const isian = { tanggal: '2026-12-02', jam: '07:00', lokasi: 'W', pengawas: 'A', pemateri: 'B', pemeriksa: 'C', materi: 'M', jumlahDiperiksa: 5, jumlahTemuan: 0, temuan: [] };
    await service.buatFatigueForm(aktor, 1, JSON.stringify(isian), [await foto()], [await foto()]);
    expect(del).toHaveBeenCalledWith({ where: { id: 3 } });
    expect(file.hapus).toHaveBeenCalledWith('lama-1.png');
  });
});
