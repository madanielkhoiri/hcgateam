// ==================================================
// FILE: backend/src/eprom/tender/eprom-tender.service.ts
// FUNGSI: Tender, Undangan Tender, dan Klasifikasi & Evaluasi (SPH)
// Referensi: alur-workflow-tender-kontrak-project-area.md bagian 4.1
// ==================================================

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { ArahPesanTenderChat, JenisTender, Prisma, StatusTender } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EpromFileService } from '../common/eprom-file.service';
import { AktorEprom } from '../common/eprom-aktor';
import { MailgunService } from '../../mailgun/mailgun.service';
import { EpromTenderChatGateway } from './eprom-tender-chat.gateway';
import { alamatInboundUndangan } from './eprom-tender-chat.util';

export class BuatTenderDto {
  @IsString()
  @IsNotEmpty()
  namaTender: string;

  @IsOptional()
  @IsDateString()
  tanggalMulai?: string;

  @IsOptional()
  @IsDateString()
  tanggalSelesai?: string;

  @IsOptional()
  @IsEnum(JenisTender)
  jenisTender?: JenisTender;
}

export class UbahStatusInternalDto {
  @IsBoolean()
  aktif: boolean;
}

export class UbahTenderDto extends PartialType(BuatTenderDto) {}

export class KirimUndanganDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  vendorIds: number[];
}

@Injectable()
export class EpromTenderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly file: EpromFileService,
    private readonly mailgun: MailgunService,
    private readonly gateway: EpromTenderChatGateway,
  ) {}

  /**
   * Tender Internal otomatis diberi vendor bayangan + kontrak + project supaya
   * bisa dipilih di Engineer, Konstruksi, dst. dan submenunya bisa diatur
   * lewat Data Vendor, sama seperti project Vendor. Idempoten.
   */
  private async pastikanProyekInternal(tender: {
    id: number;
    namaTender: string;
    jenisTender: JenisTender;
    tanggalMulai: Date | null;
    tanggalSelesai: Date | null;
  }) {
    if (tender.jenisTender !== JenisTender.INTERNAL) return;

    const ada = await this.prisma.kontrak.findUnique({
      where: { tenderId: tender.id },
      select: { id: true },
    });
    if (ada) return;

    const mulai = tender.tanggalMulai ?? new Date();
    const selesai =
      tender.tanggalSelesai ??
      new Date(Date.UTC(mulai.getUTCFullYear() + 1, mulai.getUTCMonth(), mulai.getUTCDate()));

    await this.prisma.$transaction(async (tx) => {
      const vendor = await tx.vendor.create({
        data: {
          namaVendor: `${tender.namaTender} (Internal)`,
          internal: true,
        },
      });
      const kontrak = await tx.kontrak.create({
        data: {
          tenderId: tender.id,
          vendorId: vendor.id,
          nomorKontrak: 'INTERNAL',
          tanggalMulai: mulai,
          tanggalSelesai: selesai,
        },
      });
      await tx.project.create({
        data: { kontrakId: kontrak.id, namaProject: tender.namaTender },
      });
    });
  }

  async daftar() {
    // Tender Internal lama (dibuat sebelum fitur ini) dilengkapi otomatis.
    const internalTanpaKontrak = await this.prisma.tenderProcess.findMany({
      where: { jenisTender: JenisTender.INTERNAL, kontrak: null },
    });
    for (const tender of internalTanpaKontrak) {
      await this.pastikanProyekInternal(tender);
    }

    const list = await this.prisma.tenderProcess.findMany({
      include: {
        _count: { select: { undangan: true, sph: true } },
        kontrak: { select: { id: true, vendor: { select: { id: true, menuNonaktif: true } } } },
        sph: {
          where: { statusPemenang: true },
          take: 1,
          include: { vendor: { select: { id: true, namaVendor: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return list.map(({ sph, ...tender }) => ({ ...tender, pemenang: sph[0] ?? null }));
  }

  async detail(id: number) {
    const tender = await this.prisma.tenderProcess.findUnique({
      where: { id },
      include: {
        undangan: { include: { vendor: true }, orderBy: { id: 'asc' } },
        sph: { include: { vendor: true }, orderBy: [{ vendorId: 'asc' }, { roundKe: 'asc' }] },
        kontrak: true,
      },
    });

    if (!tender) {
      throw new NotFoundException('Tender tidak ditemukan');
    }

    return tender;
  }

  async buat(dto: BuatTenderDto) {
    const dibuat = await this.prisma.tenderProcess.create({
      data: {
        namaTender: dto.namaTender.trim(),
        jenisTender: dto.jenisTender ?? JenisTender.VENDOR,
        tanggalMulai: dto.tanggalMulai ? new Date(dto.tanggalMulai) : null,
        tanggalSelesai: dto.tanggalSelesai ? new Date(dto.tanggalSelesai) : null,
      },
    });

    await this.pastikanProyekInternal(dibuat);
    return dibuat;
  }

  async ubah(id: number, dto: UbahTenderDto) {
    const tender = await this.detail(id);
    if (dto.jenisTender !== undefined && dto.jenisTender !== tender.jenisTender) {
      throw new BadRequestException('Jenis tender tidak dapat diubah setelah tender dibuat');
    }

    return this.prisma.tenderProcess.update({
      where: { id },
      data: {
        ...(dto.namaTender !== undefined ? { namaTender: dto.namaTender.trim() } : {}),
        ...(dto.tanggalMulai !== undefined
          ? { tanggalMulai: dto.tanggalMulai ? new Date(dto.tanggalMulai) : null }
          : {}),
        ...(dto.tanggalSelesai !== undefined
          ? { tanggalSelesai: dto.tanggalSelesai ? new Date(dto.tanggalSelesai) : null }
          : {}),
      },
    });
  }

  async ubahStatusInternal(id: number, aktif: boolean) {
    const tender = await this.detail(id);
    if (tender.jenisTender !== JenisTender.INTERNAL) {
      throw new BadRequestException('Status submenu hanya berlaku untuk tender Internal');
    }
    return this.prisma.tenderProcess.update({ where: { id }, data: { internalAktif: aktif } });
  }

  private async wajibTenderVendor(tenderId: number) {
    const tender = await this.detail(tenderId);
    if (tender.jenisTender === JenisTender.INTERNAL) {
      throw new BadRequestException('Tender Internal hanya memiliki fitur Upload Dokumen');
    }
    return tender;
  }

  async hapus(id: number) {
    const tender = await this.prisma.tenderProcess.findUnique({
      where: { id },
      include: { kontrak: { select: { id: true } } },
    });

    if (!tender) {
      throw new NotFoundException('Tender tidak ditemukan');
    }

    if (tender.kontrak && tender.jenisTender === JenisTender.INTERNAL) {
      // Kontrak tender Internal dibuat otomatis; ikut dihapus bersama
      // project dan vendor bayangannya selama project belum berisi data.
      const kontrakId = tender.kontrak.id;
      try {
        await this.prisma.$transaction(async (tx) => {
          const kontrak = await tx.kontrak.findUnique({
            where: { id: kontrakId },
            select: { vendorId: true },
          });
          await tx.project.deleteMany({ where: { kontrakId } });
          await tx.kontrak.delete({ where: { id: kontrakId } });
          if (kontrak) await tx.vendor.delete({ where: { id: kontrak.vendorId } });
          await tx.tenderProcess.delete({ where: { id } });
        });
      } catch {
        throw new BadRequestException(
          'Tender Internal ini sudah berisi data project, tidak dapat dihapus',
        );
      }

      return { message: 'Tender berhasil dihapus' };
    }

    if (tender.kontrak) {
      throw new BadRequestException(
        'Tender ini sudah memiliki Kontrak, tidak dapat dihapus',
      );
    }

    await this.prisma.tenderProcess.delete({ where: { id } });

    return { message: 'Tender berhasil dihapus' };
  }

  /**
   * Kirim undangan ke satu/beberapa vendor sekaligus — tiap vendor boleh
   * punya lampiran file berbeda (`filesPerVendor`, dari fieldname
   * `files_<vendorId>` di controller). Undangan pertama ini otomatis jadi
   * pesan pembuka chat (arah KELUAR) dan dikirim sungguhan ke email vendor
   * lewat Mailgun (dilewati kalau Mailgun belum dikonfigurasi — lihat
   * ringkasanEmail.mailAktif pada hasil).
   */
  async kirimUndangan(
    tenderId: number,
    dto: KirimUndanganDto,
    filesPerVendor: Map<number, Express.Multer.File[]> = new Map(),
  ) {
    const tender = await this.wajibTenderVendor(tenderId);
    const vendors = await this.prisma.vendor.findMany({
      where: { id: { in: dto.vendorIds } },
      select: { id: true, namaVendor: true, email: true },
    });

    const ringkasanEmail = { mailAktif: this.mailgun.aktif, terkirim: [] as string[], gagal: [] as string[], tanpaEmail: [] as string[] };

    for (const vendorId of dto.vendorIds) {
      const vendor = vendors.find((item) => item.id === vendorId);
      const files = filesPerVendor.get(vendorId) ?? [];

      const undangan = await this.prisma.tenderUndangan.upsert({
        where: { tenderId_vendorId: { tenderId, vendorId } },
        update: { tanggalKirim: new Date() },
        create: { tenderId, vendorId, tanggalKirim: new Date() },
      });

      const lampiranTersimpan = files.map((berkas) => ({
        namaFile: berkas.originalname,
        urlFile: this.file.simpanDokumen(berkas, `tender/${tenderId}/undangan/${vendorId}`),
      }));

      const isiUndangan =
        `Yth. ${vendor?.namaVendor ?? 'Bapak/Ibu'},\n\nDengan ini kami mengundang perusahaan Anda untuk berpartisipasi pada tender "${tender.namaTender}".` +
        `${lampiranTersimpan.length ? ' Dokumen undangan terlampir pada email ini.' : ''}\n\nTerima kasih.`;

      const pesan = await this.prisma.tenderPesan.create({
        data: {
          undanganId: undangan.id,
          arah: ArahPesanTenderChat.KELUAR,
          isiPesan: isiUndangan,
          lampiran: { create: lampiranTersimpan },
        },
        include: { lampiran: true, pengirim: { select: { id: true, name: true } } },
      });

      this.gateway.emitPesanBaru(undangan.id, pesan);

      if (!vendor?.email) {
        ringkasanEmail.tanpaEmail.push(vendor?.namaVendor ?? `Vendor #${vendorId}`);
        continue;
      }

      const hasilEmail = await this.mailgun.kirim({
        to: vendor.email,
        subjek: `Undangan Tender: ${tender.namaTender}`,
        teks: isiUndangan,
        replyTo: alamatInboundUndangan(undangan.id, this.mailgun.domainAktif),
        lampiran: files.map((berkas) => ({ namaFile: berkas.originalname, data: berkas.buffer })),
      });

      if (hasilEmail.berhasil) {
        ringkasanEmail.terkirim.push(vendor.namaVendor);

        if (hasilEmail.messageId) {
          await this.prisma.tenderPesan.update({
            where: { id: pesan.id },
            data: { messageId: hasilEmail.messageId },
          });
        }
      } else {
        ringkasanEmail.gagal.push(vendor.namaVendor);
      }
    }

    if (tender.status === StatusTender.PERSIAPAN) {
      await this.prisma.tenderProcess.update({
        where: { id: tenderId },
        data: { status: StatusTender.UNDANGAN_TERKIRIM },
      });
    }

    return { ...(await this.detail(tenderId)), ringkasanEmail };
  }

  /** Batalkan undangan vendor — hanya boleh sebelum vendor punya SPH sama sekali. */
  async hapusUndangan(tenderId: number, vendorId: number) {
    await this.wajibTenderVendor(tenderId);
    const undangan = await this.prisma.tenderUndangan.findUnique({
      where: { tenderId_vendorId: { tenderId, vendorId } },
    });

    if (!undangan) {
      throw new NotFoundException('Undangan tidak ditemukan');
    }

    const jumlahSph = await this.prisma.tenderSPH.count({ where: { tenderId, vendorId } });

    if (jumlahSph > 0) {
      throw new BadRequestException(
        'Vendor ini sudah mengunggah SPH, undangan tidak dapat dibatalkan',
      );
    }

    await this.prisma.tenderUndangan.delete({
      where: { tenderId_vendorId: { tenderId, vendorId } },
    });

    return { message: 'Undangan berhasil dibatalkan' };
  }

  /**
   * Menambah SPH baru (SPH 1, SPH 2, dst — independen per vendor). Harga
   * penawaran opsional dan TIDAK otomatis final — vendor/owner tetap bisa
   * menambah SPH baru lagi kapan pun (negosiasi bisa berkali-kali). Owner
   * yang menentukan kapan "cukup" lewat aksi finalisasiVendor terpisah.
   */
  async buatRoundSph(
    aktor: AktorEprom,
    tenderId: number,
    vendorId: number,
    files: Express.Multer.File[] | Express.Multer.File = [],
    hargaPenawaran?: number,
  ) {
    await this.wajibTenderVendor(tenderId);
    const undangan = await this.prisma.tenderUndangan.findUnique({
      where: { tenderId_vendorId: { tenderId, vendorId } },
    });

    if (!undangan) {
      throw new BadRequestException('Vendor ini belum diundang pada tender tersebut');
    }

    const roundTerakhir = await this.prisma.tenderSPH.findFirst({
      where: { tenderId, vendorId },
      orderBy: { roundKe: 'desc' },
    });

    if (roundTerakhir?.isFinal) {
      throw new BadRequestException('SPH vendor ini sudah final, tidak bisa menambah SPH baru');
    }

    const roundKe = (roundTerakhir?.roundKe ?? 0) + 1;
    const daftarFile = Array.isArray(files) ? files : files ? [files] : [];
    const fileSphFiles = daftarFile.map((file) => this.file.simpan(file, `tender/${tenderId}/sph`, this.file.tebakTipe(file.originalname)));
    const fileSph = fileSphFiles[0] ?? null;

    const round = await this.prisma.tenderSPH.create({
      data: { tenderId, vendorId, roundKe, fileSph, fileSphFiles, hargaPenawaran },
    });

    await this.prisma.tenderProcess.updateMany({
      where: { id: tenderId, status: StatusTender.UNDANGAN_TERKIRIM },
      data: { status: StatusTender.EVALUASI_SPH },
    });

    return round;
  }

  /**
   * Ubah file/harga pada satu SPH yang sudah ada (bukan bikin round baru) —
   * dipakai untuk membetulkan salah unggah/harga sebelum SPH itu final.
   */
  async ubahRoundSph(
    tenderId: number,
    vendorId: number,
    roundId: number,
    files: Express.Multer.File[] = [],
    hargaPenawaran?: number,
  ) {
    await this.wajibTenderVendor(tenderId);
    const round = await this.prisma.tenderSPH.findUnique({ where: { id: roundId } });

    if (!round || round.tenderId !== tenderId || round.vendorId !== vendorId) {
      throw new NotFoundException('SPH tidak ditemukan');
    }

    if (round.isFinal) {
      throw new BadRequestException('SPH ini sudah final, tidak dapat diubah lagi');
    }

    const fileSphFiles = files.length
      ? files.map((file) =>
          this.file.simpan(file, `tender/${tenderId}/sph`, this.file.tebakTipe(file.originalname)),
        )
      : undefined;
    const fileSph = fileSphFiles?.[0];

    return this.prisma.tenderSPH.update({
      where: { id: roundId },
      data: {
        ...(fileSphFiles !== undefined ? { fileSph, fileSphFiles } : {}),
        ...(hargaPenawaran !== undefined ? { hargaPenawaran } : {}),
      },
    });
  }

  /** Hapus satu SPH yang belum final (salah unggah, batal negosiasi). */
  async hapusRoundSph(tenderId: number, vendorId: number, roundId: number) {
    await this.wajibTenderVendor(tenderId);
    const round = await this.prisma.tenderSPH.findUnique({ where: { id: roundId } });

    if (!round || round.tenderId !== tenderId || round.vendorId !== vendorId) {
      throw new NotFoundException('SPH tidak ditemukan');
    }

    if (round.isFinal) {
      throw new BadRequestException('SPH ini sudah final, tidak dapat dihapus');
    }

    await this.prisma.tenderSPH.delete({ where: { id: roundId } });

    return { message: 'SPH berhasil dihapus' };
  }

  /**
   * Owner menandai SPH terbaru SEMUA vendor undangan sebagai final sekaligus
   * (satu tombol Final untuk seluruh tender) — setiap vendor wajib sudah
   * mengisi harga pada SPH terbarunya. Pemenang TIDAK lagi ditentukan
   * otomatis dari harga termurah — Owner memilih sendiri lewat
   * tetapkanPemenang(), mempertimbangkan harga (SPH) DAN Evaluasi Vendor.
   */
  async finalisasiTender(tenderId: number) {
    await this.wajibTenderVendor(tenderId);
    const undangan = await this.prisma.tenderUndangan.findMany({
      where: { tenderId },
      include: { vendor: { select: { namaVendor: true } } },
    });

    if (undangan.length === 0) {
      throw new BadRequestException('Belum ada vendor diundang pada tender ini');
    }

    const roundTerakhirPerVendor = await Promise.all(
      undangan.map(({ vendorId, vendor }) =>
        this.prisma.tenderSPH
          .findFirst({ where: { tenderId, vendorId }, orderBy: { roundKe: 'desc' } })
          .then((round) => ({ vendorId, namaVendor: vendor.namaVendor, round })),
      ),
    );

    const belumSiap = roundTerakhirPerVendor.filter(
      ({ round }) => !round || round.hargaPenawaran === null,
    );

    if (belumSiap.length > 0) {
      throw new BadRequestException(
        `Vendor berikut belum isi harga penawaran: ${belumSiap.map((v) => v.namaVendor).join(', ')}`,
      );
    }

    const perluDifinalkan = roundTerakhirPerVendor.filter(({ round }) => !round!.isFinal);

    if (perluDifinalkan.length > 0) {
      await this.prisma.$transaction(
        perluDifinalkan.map(({ round }) =>
          this.prisma.tenderSPH.update({ where: { id: round!.id }, data: { isFinal: true } }),
        ),
      );
    }

    return this.detail(tenderId);
  }

  /**
   * Owner menetapkan pemenang secara manual (mempertimbangkan harga SPH dan
   * Evaluasi Vendor bersamaan) — vendor yang dipilih wajib sudah punya SPH
   * final berharga. Menggantikan tender lain yang mungkin pernah ditetapkan.
   */
  async tetapkanPemenang(tenderId: number, vendorId: number) {
    await this.wajibTenderVendor(tenderId);

    const undangan = await this.prisma.tenderUndangan.findUnique({
      where: { tenderId_vendorId: { tenderId, vendorId } },
    });
    if (!undangan) {
      throw new BadRequestException('Vendor bukan peserta tender ini');
    }

    let roundFinal = await this.prisma.tenderSPH.findFirst({
      where: { tenderId, vendorId, isFinal: true, hargaPenawaran: { not: null } },
      orderBy: { roundKe: 'desc' },
    });

    if (!roundFinal) {
      const evaluasi = await this.prisma.evaluasiVendor.findUnique({
        where: { tenderId_vendorId: { tenderId, vendorId } },
      });
      const data = (evaluasi?.evaluasiData ?? {}) as Record<string, any>;
      const rounds = Array.isArray(data.sphRounds) ? data.sphRounds : [];
      const last = rounds.at(-1);
      const harga = last?.verification === 'yes' && Number(last?.value) > 0
        ? Number(last.value)
        : Number(data.finalSph) > 0 ? Number(data.finalSph) : null;

      if (!harga) {
        throw new BadRequestException(
          'Vendor ini belum memiliki SPH sah dan berharga pada evaluasi',
        );
      }

      const latest = await this.prisma.tenderSPH.findFirst({
        where: { tenderId, vendorId },
        orderBy: { roundKe: 'desc' },
      });
      roundFinal = latest
        ? await this.prisma.tenderSPH.update({
            where: { id: latest.id },
            data: { hargaPenawaran: harga, isFinal: true },
          })
        : await this.prisma.tenderSPH.create({
            data: { tenderId, vendorId, roundKe: 1, hargaPenawaran: harga, isFinal: true },
          });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.tenderSPH.updateMany({
        where: { tenderId, statusPemenang: true },
        data: { statusPemenang: false },
      });

      await tx.tenderSPH.update({
        where: { id: roundFinal.id },
        data: { statusPemenang: true },
      });

      await tx.tenderProcess.update({
        where: { id: tenderId },
        data: { status: StatusTender.SELESAI },
      });
    });

    return this.detail(tenderId);
  }

  /** Owner dapat membuka tender yang sempat ditutup untuk melanjutkan negosiasi.
   * Round sebelumnya tetap tersimpan; SPH terbaru tiap vendor dibuka kembali
   * agar dapat dikoreksi atau dilanjutkan dengan round penawaran baru.
   */
  async bukaKembaliNegosiasi(tenderId: number) {
    await this.wajibTenderVendor(tenderId);
    const pemenang = await this.prisma.tenderSPH.findFirst({
      where: { tenderId, statusPemenang: true },
      orderBy: { roundKe: 'desc' },
    });
    if (!pemenang) throw new BadRequestException('Tender belum memiliki pemenang final');

    const undangan = await this.prisma.tenderUndangan.findMany({ where: { tenderId } });
    const roundTerakhir = await Promise.all(undangan.map(({ vendorId }) =>
      this.prisma.tenderSPH.findFirst({ where: { tenderId, vendorId }, orderBy: { roundKe: 'desc' } }),
    ));
    const config = (await this.prisma.tenderProcess.findUnique({ where: { id: tenderId }, select: { evaluasiConfig: true } }))?.evaluasiConfig as Record<string, unknown> | null;
    const nextConfig = { ...(config ?? {}) };
    delete nextConfig.finalDecision;

    await this.prisma.$transaction(async (tx) => {
      await tx.tenderSPH.updateMany({ where: { tenderId, statusPemenang: true }, data: { statusPemenang: false } });
      for (const round of roundTerakhir.filter((item): item is NonNullable<typeof item> => Boolean(item?.isFinal))) {
        await tx.tenderSPH.update({ where: { id: round.id }, data: { isFinal: false } });
      }
      await tx.tenderProcess.update({ where: { id: tenderId }, data: { status: StatusTender.EVALUASI_SPH, evaluasiConfig: nextConfig as Prisma.InputJsonValue } });
    });

    return this.detail(tenderId);
  }
}
