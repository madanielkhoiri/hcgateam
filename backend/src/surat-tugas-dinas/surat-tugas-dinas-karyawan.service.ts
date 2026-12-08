import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { StatusSuratTugas, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SuratTugasDinasAdvancePdfService } from './surat-tugas-dinas-advance-pdf.service';
import { SuratTugasDinasPdfService } from './surat-tugas-dinas-pdf.service';

type AktorKaryawan = {
  id: number;
  nrp?: string | null;
};

const SECTION_HEAD_DEFAULT = {
  name: 'SINGGIEH PRANANDA',
  role: UserRole.SECTION_HEAD,
  isActive: true,
};

const INCLUDE_DATA_KARYAWAN = {
  suratTugas: {
    include: {
      suratTugasAsal: {
        select: { id: true, nomor: true, filePdf: true },
      },
      disetujuiShOleh: { select: { name: true } },
    },
  },
} as const;

/** Penanda versi file BA Advance yang sudah memuat cap APPROVED. */
const VERSI_PDF_ADVANCE = '-v2.pdf';

@Injectable()
export class SuratTugasDinasKaryawanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly advancePdf: SuratTugasDinasAdvancePdfService,
    @Optional() private readonly suratPdf?: SuratTugasDinasPdfService,
  ) {}

  async pdfKaryawan(id: number, aktor: AktorKaryawan) {
    const identitas = await this.identitasAktor(aktor);
    const item = await this.prisma.suratTugasKaryawan.findUnique({
      where: { id },
      include: { suratTugas: { include: { karyawan: true } } },
    });
    if (!item || !identitas.nrp.includes(item.nrp)) {
      throw new ForbiddenException('Surat Tugas Dinas ini bukan milik Anda');
    }
    if (item.suratTugas.status !== StatusSuratTugas.DISETUJUI) {
      throw new BadRequestException('Surat Tugas Dinas belum mendapatkan persetujuan lengkap dari SH dan PJO');
    }
    if (!this.suratPdf) throw new BadRequestException('Layanan PDF belum tersedia');
    const filePdf = await this.suratPdf.buatFileKaryawan(item.suratTugas, item.id);
    return { filePdf };
  }

  async daftar(aktor: AktorKaryawan) {
    const identitas = await this.identitasAktor(aktor);
    const daftar = await this.prisma.suratTugasKaryawan.findMany({
      where: {
        nrp: { in: identitas.nrp },
        suratTugas: {
          denganAkomodasi: false,
          status: StatusSuratTugas.DISETUJUI,
        },
      },
      include: INCLUDE_DATA_KARYAWAN,
      orderBy: { suratTugas: { disetujuiPjoPada: 'desc' } },
    });

    const hasil = await Promise.all(
      daftar.map((item) => this.perbaruiPdfAdvanceLama(item)),
    );
    return hasil.map((item) => this.bentukRespons(item));
  }

  async konfirmasiAdvance(id: number, aktor: AktorKaryawan) {
    const identitas = await this.identitasAktor(aktor);
    const item = await this.prisma.suratTugasKaryawan.findUnique({
      where: { id },
      include: INCLUDE_DATA_KARYAWAN,
    });

    if (!item) {
      throw new NotFoundException('Surat Tugas Dinas karyawan tidak ditemukan');
    }
    if (!identitas.nrp.includes(item.nrp)) {
      throw new ForbiddenException('Surat Tugas Dinas ini bukan milik Anda');
    }
    if (item.suratTugas.status !== StatusSuratTugas.DISETUJUI) {
      throw new BadRequestException(
        'Surat Tugas Dinas belum mendapatkan persetujuan lengkap dari SH dan PJO',
      );
    }
    if (item.advanceDikonfirmasiPada) {
      return this.bentukRespons(item);
    }

    const master = await this.prisma.karyawan.findUnique({
      where: { nik: item.nrp },
      include: {
        departemen: {
          include: { adminAkun: true },
        },
      },
    });
    if (!master) {
      throw new BadRequestException('Data karyawan tidak ditemukan');
    }

    const sh = await this.temukanSectionHead(
      master.departemen.namaDepartemen,
      master.departemen.adminAkun,
    );
    // Gunakan penanda tangan Section Head default bila akun SH departemen
    // belum dipetakan. Status STD tetap divalidasi DISETUJUI oleh PJO.
    const sectionHead = sh ?? SECTION_HEAD_DEFAULT;

    const nominalAdvance =
      (item.uangPerjalananNominal ?? 0) +
      (item.akomodasiNominal ?? 0) +
      (item.laundryNominal ?? 0);
    const pembuatNama = identitas.nama;
    // Nama SH mengikuti akun yang benar-benar menyetujui STD.
    const shNama = item.suratTugas.disetujuiShOleh?.name ?? sectionHead.name;
    const shJabatan = `SH ${master.departemen.namaDepartemen}`;
    const dikonfirmasiPada = new Date();
    const advanceFilePdf = await this.advancePdf.buatFile({
      karyawanTugasId: item.id,
      nomorSurat: item.suratTugas.nomor,
      jenisKegiatan: item.suratTugas.keteranganTugas,
      nominalAdvance,
      tanggalBerakhir: item.suratTugas.tanggalSelesai,
      pembuatNama,
      shNama,
      shJabatan,
      pembuatTanggal: dikonfirmasiPada,
      shTanggal: item.suratTugas.disetujuiShPada ?? null,
    });

    const diperbarui = await this.prisma.suratTugasKaryawan.update({
      where: { id: item.id },
      data: {
        advanceDikonfirmasiPada: dikonfirmasiPada,
        advanceDikonfirmasiOlehId: aktor.id,
        advancePembuatNama: pembuatNama,
        advanceShNama: shNama,
        advanceShJabatan: shJabatan,
        advanceFilePdf,
      },
      include: INCLUDE_DATA_KARYAWAN,
    });

    return this.bentukRespons(diperbarui);
  }

  /**
   * BA Advance yang dibuat sebelum ada cap APPROVED dibuat ulang sekali
   * memakai data persetujuan yang sudah tersimpan.
   */
  private async perbaruiPdfAdvanceLama(item: any) {
    if (
      !item.advanceDikonfirmasiPada ||
      !item.advanceFilePdf ||
      String(item.advanceFilePdf).endsWith(VERSI_PDF_ADVANCE)
    ) {
      return item;
    }
    try {
      const advanceFilePdf = await this.advancePdf.buatFile({
        karyawanTugasId: item.id,
        nomorSurat: item.suratTugas.nomor,
        jenisKegiatan: item.suratTugas.keteranganTugas,
        nominalAdvance:
          (item.uangPerjalananNominal ?? 0) +
          (item.akomodasiNominal ?? 0) +
          (item.laundryNominal ?? 0),
        tanggalBerakhir: item.suratTugas.tanggalSelesai,
        pembuatNama: item.advancePembuatNama ?? item.nama,
        shNama: item.advanceShNama ?? SECTION_HEAD_DEFAULT.name,
        shJabatan: item.advanceShJabatan ?? 'Section Head',
        pembuatTanggal: item.advanceDikonfirmasiPada,
        shTanggal: item.suratTugas.disetujuiShPada ?? null,
      });
      return await this.prisma.suratTugasKaryawan.update({
        where: { id: item.id },
        data: { advanceFilePdf },
        include: INCLUDE_DATA_KARYAWAN,
      });
    } catch {
      return item;
    }
  }

  private async identitasAktor(aktor: AktorKaryawan) {
    const user = await this.prisma.user.findUnique({
      where: { id: aktor.id },
      select: {
        name: true,
        nrp: true,
        profilKaryawan: { select: { nik: true } },
      },
    });
    if (!user) throw new NotFoundException('Akun karyawan tidak ditemukan');

    const nrp = [
      ...new Set([user.nrp, user.profilKaryawan?.nik].filter(Boolean)),
    ] as string[];
    if (nrp.length === 0) {
      throw new BadRequestException(
        'NRP akun belum terhubung ke data karyawan',
      );
    }
    return { nama: user.name, nrp };
  }

  private async temukanSectionHead(
    departemen: string,
    adminAkun: {
      id: number;
      name: string;
      role: UserRole;
      isActive: boolean;
    } | null,
  ) {
    if (adminAkun?.isActive && adminAkun.role === UserRole.SECTION_HEAD) {
      return adminAkun;
    }

    return this.prisma.user.findFirst({
      where: {
        role: UserRole.SECTION_HEAD,
        isActive: true,
        departemen: { equals: departemen, mode: 'insensitive' },
      },
      select: { id: true, name: true, role: true, isActive: true },
    });
  }

  private bentukRespons(item: any) {
    const nominalAdvance =
      (item.uangPerjalananNominal ?? 0) +
      (item.akomodasiNominal ?? 0) +
      (item.laundryNominal ?? 0);
    return {
      id: item.id,
      nrp: item.nrp,
      nama: item.nama,
      nominalAdvance,
      advanceDikonfirmasiPada: item.advanceDikonfirmasiPada,
      advancePembuatNama: item.advancePembuatNama,
      advanceShNama: item.advanceShNama,
      advanceShJabatan: item.advanceShJabatan,
      advanceFilePdf: item.advanceFilePdf,
      surat: {
        id: item.suratTugas.id,
        nomor: item.suratTugas.nomor,
        tujuanLokasi: item.suratTugas.tujuanLokasi,
        tanggalMulai: item.suratTugas.tanggalMulai,
        tanggalSelesai: item.suratTugas.tanggalSelesai,
        keteranganTugas: item.suratTugas.keteranganTugas,
        filePdf: item.suratTugas.filePdf,
        suratTugasAsal: item.suratTugas.suratTugasAsal,
      },
    };
  }
}
