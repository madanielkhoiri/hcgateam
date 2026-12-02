import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString } from 'class-validator';
import { EpromSafetyMeetingType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EpromAksesService } from '../common/eprom-akses.service';
import { AktorEprom } from '../common/eprom-aktor';
import { EpromFileService } from '../common/eprom-file.service';
import { EpromReportPdfService } from '../reports/eprom-report-pdf.service';

export const TIPE_SAFETY_MEETING = [
  'p5m',
  'safety-talk',
  'fatigue-test',
  'dokpro',
  'izin-kerja-khusus',
] as const;

export type TipeSafetyMeeting = (typeof TIPE_SAFETY_MEETING)[number];

const TIPE_DATABASE: Record<TipeSafetyMeeting, EpromSafetyMeetingType> = {
  p5m: EpromSafetyMeetingType.P5M,
  'safety-talk': EpromSafetyMeetingType.SAFETY_TALK,
  'fatigue-test': EpromSafetyMeetingType.FATIGUE_TEST,
  dokpro: EpromSafetyMeetingType.DOKPRO,
  'izin-kerja-khusus': EpromSafetyMeetingType.IZIN_KERJA_KHUSUS,
};

const LABEL_TIPE: Record<TipeSafetyMeeting, string> = {
  p5m: 'P5M',
  'safety-talk': 'Safety Talk',
  'fatigue-test': 'Fatigue Test',
  dokpro: 'Dokpro',
  'izin-kerja-khusus': 'Izin Kerja Khusus',
};

const BATAS_UPLOAD_P5M_MENIT_WITA = 10 * 60;

/** P5M Vendor dapat diunggah sampai sebelum pukul 10.00 WITA. */
function lewatBatasUploadP5m(): boolean {
  const wita = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return wita.getUTCHours() * 60 + wita.getUTCMinutes() >= BATAS_UPLOAD_P5M_MENIT_WITA;
}

export class UploadSafetyMeetingDto {
  @Type(() => Number)
  @IsInt()
  projectId: number;

  @IsOptional()
  @IsString()
  formData?: string;
}

@Injectable()
export class EpromSafetyMeetingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly akses: EpromAksesService,
    private readonly file: EpromFileService,
    private readonly reportPdf: EpromReportPdfService,
  ) {}

  async buatP5mForm(
    aktor: AktorEprom,
    projectId: number,
    formDataRaw: string,
    photos: Express.Multer.File[] = [],
  ) {
    await this.akses.wajibAksesMenuProject(aktor, projectId, 'p5m');
    if (!this.akses.isOwner(aktor) && lewatBatasUploadP5m()) {
      throw new BadRequestException('Batas unggah P5M adalah pukul 10.00 WITA');
    }
    let formData: any;
    try { formData = JSON.parse(formDataRaw); } catch { throw new BadRequestException('Data form P5M tidak valid'); }
    for (const field of ['activityDate', 'location', 'participants', 'topic']) {
      if (!String(formData[field] ?? '').trim()) throw new BadRequestException(`${field} wajib diisi`);
    }
    for (const key of ['speakers', 'supervisors']) {
      if (!Array.isArray(formData[key]) || formData[key].length < 1 || formData[key].length > 5 || formData[key].some((person: any) => !String(person?.name ?? '').trim() || !String(person?.position ?? '').trim())) {
        throw new BadRequestException(`${key} wajib memiliki nama dan jabatan`);
      }
    }
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { namaProject: true, kontrak: { select: { vendor: { select: { namaVendor: true } } } } },
    });
    if (!project) throw new NotFoundException('Project tidak ditemukan');
    const pdf = await this.reportPdf.p5m(formData, project, photos);
    const fileUrl = this.file.simpanBuffer(
      pdf,
      `P5M-${formData.activityDate}.pdf`,
      `project/${projectId}/safety-meeting/p5m`,
    );
    try {
      return await this.prisma.epromSafetyMeetingFile.create({
        data: {
          projectId,
          tipe: EpromSafetyMeetingType.P5M,
          fileUrl,
          originalFileName: `P5M-${formData.activityDate}.pdf`,
          uploadedById: aktor.id,
          formData,
        },
        include: { uploadedBy: { select: { id: true, name: true } } },
      });
    } catch (error) {
      this.file.hapus(fileUrl);
      throw error;
    }
  }

  async perbaikiP5mForm(aktor: AktorEprom, id: number, projectId: number, formDataRaw: string, photos: Express.Multer.File[] = []) {
    const item = await this.prisma.epromSafetyMeetingFile.findUnique({ where: { id } });
    if (!item || item.tipe !== EpromSafetyMeetingType.P5M || item.projectId !== projectId) throw new NotFoundException('Laporan P5M tidak ditemukan');
    await this.akses.wajibAksesMenuProject(aktor, projectId, 'p5m');
    if (!this.akses.isOwner(aktor) && item.uploadedById !== aktor.id) throw new BadRequestException('Laporan P5M hanya dapat diperbaiki oleh pengunggahnya');
    if (!photos.length) throw new BadRequestException('Pilih minimal satu foto pengganti');
    let formData: any;
    try {
      formData = !this.akses.isOwner(aktor) && lewatBatasUploadP5m()
        ? item.formData
        : (formDataRaw ? JSON.parse(formDataRaw) : item.formData);
    } catch { throw new BadRequestException('Data form P5M tidak valid'); }
    for (const field of ['activityDate', 'location', 'participants', 'topic']) if (!String(formData?.[field] ?? '').trim()) throw new BadRequestException(`${field} wajib diisi`);
    const project = await this.prisma.project.findUnique({ where: { id: projectId }, select: { namaProject: true, kontrak: { select: { vendor: { select: { namaVendor: true } } } } } });
    if (!project) throw new NotFoundException('Project tidak ditemukan');
    const photoUrls: string[] = [];
    let newPdfUrl = '';
    try {
      for (const photo of photos) photoUrls.push(this.file.simpanDokumen(photo, `project/${projectId}/safety-meeting/p5m/documentation`));
      const pdf = await this.reportPdf.p5m(formData, project, photos);
      const originalFileName = `P5M-${formData.activityDate}.pdf`;
      newPdfUrl = this.file.simpanBuffer(pdf, originalFileName, `project/${projectId}/safety-meeting/p5m`);
      const updated = await this.prisma.epromSafetyMeetingFile.update({ where: { id }, data: { fileUrl: newPdfUrl, originalFileName, formData: { ...formData, documentationPaths: photoUrls } }, include: { uploadedBy: { select: { id: true, name: true } } } });
      this.file.hapus(item.fileUrl);
      const oldPaths = Array.isArray((item.formData as any)?.documentationPaths) ? (item.formData as any).documentationPaths : [];
      oldPaths.forEach((path: string) => this.file.hapus(path));
      return updated;
    } catch (error) {
      if (newPdfUrl) this.file.hapus(newPdfUrl);
      photoUrls.forEach((path) => this.file.hapus(path));
      throw error;
    }
  }

  /**
   * Laporan Fatigue Test digital (pengganti upload file): informasi kegiatan,
   * rekap jumlah diperiksa / temuan, detail per orang yang ada temuan, foto
   * kegiatan & absensi (masing-masing 1-10). PDF laporan dibuat otomatis.
   */
  async buatFatigueForm(
    aktor: AktorEprom,
    projectId: number,
    formDataRaw: string,
    fotoKegiatan: Express.Multer.File[] = [],
    fotoAbsensi: Express.Multer.File[] = [],
  ) {
    await this.akses.wajibAksesMenuProject(aktor, projectId, 'fatigue-test');
    let input: any;
    try { input = JSON.parse(formDataRaw); } catch { throw new BadRequestException('Data form Fatigue Test tidak valid'); }
    const teks = (value: unknown) => String(value ?? '').trim();
    const wajib: Array<[string, string]> = [['tanggal', 'Tanggal kegiatan'], ['jam', 'Jam kegiatan'], ['lokasi', 'Lokasi'], ['pengawas', 'Nama pengawas'], ['pemateri', 'Nama pemateri'], ['pemeriksa', 'Petugas pemeriksa'], ['materi', 'Materi kegiatan']];
    for (const [kunci, label] of wajib) if (!teks(input?.[kunci])) throw new BadRequestException(`${label} wajib diisi`);
    const total = Number(input?.jumlahDiperiksa);
    const jumlahTemuan = Number(input?.jumlahTemuan);
    if (!Number.isInteger(total) || total < 1 || total > 10000) throw new BadRequestException('Jumlah orang diperiksa harus 1 sampai 10.000');
    if (!Number.isInteger(jumlahTemuan) || jumlahTemuan < 0 || jumlahTemuan > total) throw new BadRequestException('Jumlah orang dengan temuan tidak boleh melebihi jumlah diperiksa');
    const daftar: any[] = Array.isArray(input?.temuan) ? input.temuan : [];
    if (daftar.length !== jumlahTemuan) throw new BadRequestException('Detail temuan harus diisi untuk setiap orang dengan temuan');
    const KEPUTUSAN = ['Diizinkan bekerja', 'Tidak diizinkan bekerja', 'Menunggu evaluasi'];
    const temuan = daftar.map((t, index) => {
      const baris = {
        nama: teks(t?.nama), nrp: teks(t?.nrp), jabatan: teks(t?.jabatan), temuan: teks(t?.temuan), tindakan: teks(t?.tindakan),
        keputusan: teks(t?.keputusan), pemberiKeputusan: teks(t?.pemberiKeputusan), status: teks(t?.status) === 'Closed' ? 'Closed' : 'Open', catatanClosing: teks(t?.catatanClosing),
      };
      if (!baris.nama || !baris.temuan || !baris.tindakan || !baris.pemberiKeputusan) {
        throw new BadRequestException(`Temuan ${index + 1}: nama, temuan, tindakan penanganan, dan petugas pemberi keputusan wajib diisi`);
      }
      if (!KEPUTUSAN.includes(baris.keputusan)) throw new BadRequestException(`Temuan ${index + 1}: keputusan bekerja wajib dipilih`);
      if (baris.status === 'Closed' && (!baris.catatanClosing || baris.keputusan === 'Menunggu evaluasi')) {
        throw new BadRequestException(`Temuan ${index + 1}: closing wajib memiliki keterangan dan keputusan final`);
      }
      return baris;
    });
    if (fotoKegiatan.length < 1 || fotoAbsensi.length < 1) throw new BadRequestException('Foto kegiatan dan foto absensi wajib diunggah');
    if (fotoKegiatan.length > 10 || fotoAbsensi.length > 10) throw new BadRequestException('Maksimal 10 foto per kategori');

    const formData = {
      tanggal: teks(input.tanggal), jam: teks(input.jam), lokasi: teks(input.lokasi), pengawas: teks(input.pengawas),
      pemateri: teks(input.pemateri), pemeriksa: teks(input.pemeriksa), materi: teks(input.materi),
      jumlahDiperiksa: total, jumlahTemuan, temuan,
    };
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { namaProject: true, kontrak: { select: { vendor: { select: { namaVendor: true } } } } },
    });
    if (!project) throw new NotFoundException('Project tidak ditemukan');
    const folder = `project/${projectId}/safety-meeting/fatigue-test`;
    const pathKegiatan: string[] = []; const pathAbsensi: string[] = [];
    let fileUrl = '';
    try {
      for (const foto of fotoKegiatan) pathKegiatan.push(this.file.simpanDokumen(foto, `${folder}/kegiatan`));
      for (const foto of fotoAbsensi) pathAbsensi.push(this.file.simpanDokumen(foto, `${folder}/absensi`));
      const pdf = await this.reportPdf.fatigueTest(formData, project, fotoKegiatan.map((f) => f.buffer), fotoAbsensi.map((f) => f.buffer));
      const originalFileName = `Fatigue-Test-${formData.tanggal}.pdf`;
      fileUrl = this.file.simpanBuffer(pdf, originalFileName, folder);
      const laporan = await this.prisma.epromSafetyMeetingFile.create({
        data: {
          projectId,
          tipe: EpromSafetyMeetingType.FATIGUE_TEST,
          fileUrl,
          originalFileName,
          uploadedById: aktor.id,
          formData: { ...formData, fotoKegiatan: pathKegiatan, fotoAbsensi: pathAbsensi },
        },
        include: { uploadedBy: { select: { id: true, name: true } } },
      });
      // Laporan sudah terkirim: draft (beserta fotonya) tidak dibutuhkan lagi.
      await this.hapusDraftFatigue(aktor, projectId).catch(() => undefined);
      return laporan;
    } catch (error) {
      [...pathKegiatan, ...pathAbsensi].forEach((path) => this.file.hapus(path));
      if (fileUrl) this.file.hapus(fileUrl);
      throw error;
    }
  }

  // ==================================================
  // Draft Fatigue Test di server (per akun & project), termasuk foto.
  // ==================================================

  private draftWhere(aktor: AktorEprom, projectId: number) {
    return { projectId_jenis_userId: { projectId, jenis: 'fatigue-test', userId: aktor.id } };
  }

  private pathFotoDraft(fotoPaths: unknown): string[] {
    const data = (fotoPaths ?? {}) as Record<string, unknown>;
    return Object.values(data).flatMap((daftar) => (Array.isArray(daftar) ? daftar.filter((p): p is string => typeof p === 'string') : []));
  }

  async ambilDraftFatigue(aktor: AktorEprom, projectId: number) {
    await this.akses.wajibAksesMenuProject(aktor, projectId, 'fatigue-test');
    // Selalu objek (draft bisa null) supaya respons tidak kosong.
    return { draft: await this.prisma.epromFormDraft.findUnique({ where: this.draftWhere(aktor, projectId) }) };
  }

  /**
   * Simpan draft: isian + SEMUA foto yang sedang dipilih (foto lama diganti
   * set foto yang dikirim). Validasi lengkap baru dilakukan saat submit.
   */
  async simpanDraftFatigue(aktor: AktorEprom, projectId: number, formDataRaw: string, kegiatan: Express.Multer.File[] = [], absensi: Express.Multer.File[] = []) {
    await this.akses.wajibAksesMenuProject(aktor, projectId, 'fatigue-test');
    let formData: any;
    try { formData = JSON.parse(formDataRaw || '{}'); } catch { throw new BadRequestException('Data draft tidak valid'); }
    if (kegiatan.length > 10 || absensi.length > 10) throw new BadRequestException('Maksimal 10 foto per kategori');
    const lama = await this.prisma.epromFormDraft.findUnique({ where: this.draftWhere(aktor, projectId) });
    const folder = `project/${projectId}/safety-meeting/fatigue-test/draft/${aktor.id}`;
    const baru = { kegiatan: [] as string[], absensi: [] as string[] };
    try {
      for (const foto of kegiatan) baru.kegiatan.push(this.file.simpanDokumen(foto, folder));
      for (const foto of absensi) baru.absensi.push(this.file.simpanDokumen(foto, folder));
      const hasil = await this.prisma.epromFormDraft.upsert({
        where: this.draftWhere(aktor, projectId),
        create: { projectId, jenis: 'fatigue-test', userId: aktor.id, formData, fotoPaths: baru },
        update: { formData, fotoPaths: baru },
      });
      if (lama) this.pathFotoDraft(lama.fotoPaths).forEach((path) => this.file.hapus(path));
      return hasil;
    } catch (error) {
      [...baru.kegiatan, ...baru.absensi].forEach((path) => this.file.hapus(path));
      throw error;
    }
  }

  async hapusDraftFatigue(aktor: AktorEprom, projectId: number) {
    const lama = await this.prisma.epromFormDraft.findUnique({ where: this.draftWhere(aktor, projectId) });
    if (!lama) return { message: 'Tidak ada draft' };
    await this.prisma.epromFormDraft.delete({ where: { id: lama.id } });
    this.pathFotoDraft(lama.fotoPaths).forEach((path) => this.file.hapus(path));
    return { message: 'Draft dihapus' };
  }

  validasiTipe(tipe: string): TipeSafetyMeeting {
    if (!TIPE_SAFETY_MEETING.includes(tipe as TipeSafetyMeeting)) {
      throw new BadRequestException('Tipe Safety Meeting tidak valid');
    }
    return tipe as TipeSafetyMeeting;
  }

  async daftar(aktor: AktorEprom, tipe: TipeSafetyMeeting, projectId: number) {
    await this.akses.wajibAksesMenuProject(aktor, projectId, tipe);

    return this.prisma.epromSafetyMeetingFile.findMany({
      where: { projectId, tipe: TIPE_DATABASE[tipe] },
      include: { uploadedBy: { select: { id: true, name: true } } },
      orderBy: { uploadedAt: 'desc' },
    });
  }

  async unggah(
    aktor: AktorEprom,
    tipe: TipeSafetyMeeting,
    projectId: number,
    files: Express.Multer.File[] = [],
  ) {
    await this.akses.wajibAksesMenuProject(aktor, projectId, tipe);

    if (tipe === 'p5m' && !this.akses.isOwner(aktor) && lewatBatasUploadP5m()) {
      throw new BadRequestException(
        'Batas unggah P5M adalah pukul 10.00 WITA',
      );
    }

    if (files.length === 0) {
      throw new BadRequestException('Pilih minimal satu file');
    }

    const tersimpan: { fileUrl: string; originalFileName: string }[] = [];
    try {
      for (const upload of files) {
        tersimpan.push({
          fileUrl: this.file.simpanDokumen(
            upload,
            `project/${projectId}/safety-meeting/${tipe}`,
          ),
          originalFileName: upload.originalname,
        });
      }

      return await this.prisma.$transaction(
        tersimpan.map((item) =>
          this.prisma.epromSafetyMeetingFile.create({
            data: {
              projectId,
              tipe: TIPE_DATABASE[tipe],
              fileUrl: item.fileUrl,
              originalFileName: item.originalFileName,
              uploadedById: aktor.id,
            },
            include: { uploadedBy: { select: { id: true, name: true } } },
          }),
        ),
      );
    } catch (error) {
      tersimpan.forEach((item) => this.file.hapus(item.fileUrl));
      throw error;
    }
  }

  async hapus(aktor: AktorEprom, tipe: TipeSafetyMeeting, id: number) {
    const item = await this.prisma.epromSafetyMeetingFile.findUnique({
      where: { id },
    });
    if (!item || item.tipe !== TIPE_DATABASE[tipe]) {
      throw new NotFoundException(`${LABEL_TIPE[tipe]} tidak ditemukan`);
    }

    await this.akses.wajibAksesMenuProject(aktor, item.projectId, tipe);
    await this.prisma.epromSafetyMeetingFile.delete({ where: { id } });
    this.file.hapus(item.fileUrl);
    // Foto dokumentasi form (P5M / Fatigue Test) ikut dihapus.
    const data = (item.formData ?? {}) as Record<string, unknown>;
    for (const kunci of ['documentationPaths', 'fotoKegiatan', 'fotoAbsensi']) {
      const daftar = data[kunci];
      if (Array.isArray(daftar)) daftar.filter((path): path is string => typeof path === 'string').forEach((path) => this.file.hapus(path));
    }

    return { message: 'File berhasil dihapus' };
  }
}
