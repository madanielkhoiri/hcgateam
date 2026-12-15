import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { promises as fs } from 'node:fs';
import { PrismaService } from '../../prisma/prisma.service';

import { buatKodeDeklarasi } from '../bantuan/kode-deklarasi.bantuan';
import { wajibPenyetujuDeklarasi } from '../bantuan/deklarasi-akses.bantuan';
import { DatabaseSettlementService } from '../database-settlement/database-settlement.service';
import { BuatDeklarasiDto } from './dto/buat-deklarasi.dto';
import { EditDeklarasiDto } from './dto/edit-deklarasi.dto';
import { UbahStatusDeklarasiDto } from './dto/ubah-status-deklarasi.dto';
import { Prisma, UserRole } from '@prisma/client';

// <--- fitur service deklarasi perjalanan dinas --->
/** Dikosongkan saat ditolak / diajukan ulang agar cap lama tidak terbawa. */
const JEJAK_PERSETUJUAN_KOSONG = {
  diverifikasiOlehId: null,
  diverifikasiNama: null,
  diverifikasiJabatan: null,
  diverifikasiPeran: null,
  tanggalDiverifikasi: null,
  disetujuiOlehId: null,
  disetujuiNama: null,
  disetujuiJabatan: null,
  glOlehId: null,
  glNama: null,
  glJabatan: null,
  tanggalGl: null,
  shOlehId: null,
  shNama: null,
  shJabatan: null,
  tanggalSh: null,
  pjoOlehId: null,
  pjoNama: null,
  pjoJabatan: null,
  tanggalPjo: null,
};

/** Status deklarasi yang masih berjalan di rantai persetujuan. */
const STATUS_DALAM_PROSES = [
  'DIAJUKAN',
  'DIVERIFIKASI',
  'MENUNGGU_GL',
  'MENUNGGU_SH',
  'MENUNGGU_PJO',
  'MENUNGGU_FA',
];

@Injectable()
export class DeklarasiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly databaseSettlementService: DatabaseSettlementService,
  ) {}

  // <--- membuat deklarasi manual lama, tetap dipertahankan untuk kompatibilitas --->
  async buatDeklarasi(data: BuatDeklarasiDto) {
    const idPengguna = Number(data.id_pengguna);
    const idSaldo = Number(data.id_saldo);

    if (!Number.isInteger(idPengguna) || idPengguna <= 0) {
      throw new BadRequestException('ID pengguna tidak valid.');
    }

    if (!Number.isInteger(idSaldo) || idSaldo <= 0) {
      throw new BadRequestException('Saldo wajib dipilih.');
    }

    const saldo = await this.prisma.saldo.findUnique({
      where: {
        id: idSaldo,
      },
    });

    if (!saldo) {
      throw new NotFoundException('Saldo yang dipilih tidak ditemukan.');
    }

    if (Number(saldo.idPengguna) !== idPengguna) {
      throw new BadRequestException(
        'Saldo tersebut bukan milik pengguna ini.',
      );
    }

    if (saldo.jenisSaldo !== data.jenis_deklarasi) {
      throw new BadRequestException(
        'Jenis saldo tidak sesuai dengan jenis deklarasi.',
      );
    }

    if (saldo.statusSaldo === 'SELESAI') {
      throw new BadRequestException(
        'Saldo ini sudah selesai dan tidak dapat digunakan lagi.',
      );
    }

    const deklarasiDenganSaldoSama = await this.prisma.deklarasi.findFirst({
      where: {
        idSaldo: idSaldo,
      },
    });

    if (deklarasiDenganSaldoSama) {
      throw new BadRequestException(
        `Saldo ini sudah digunakan oleh deklarasi ${deklarasiDenganSaldoSama.kodeDeklarasi}.`,
      );
    }

    const nrp = data.nrp.trim();
    const namaPengguna = data.nama_pengguna.trim();
    const lokasi = data.lokasi.trim();
    const keterangan = data.keterangan.trim();

    if (!nrp) {
      throw new BadRequestException('NRP wajib diisi.');
    }

    if (!namaPengguna) {
      throw new BadRequestException('Nama pengguna wajib diisi.');
    }

    if (!lokasi) {
      throw new BadRequestException('Lokasi wajib diisi.');
    }

    if (!keterangan) {
      throw new BadRequestException('Keterangan wajib diisi.');
    }

    return this.prisma.deklarasi.create({
      data: {
        kodeDeklarasi: buatKodeDeklarasi(),
        idPengguna: idPengguna,
        idSaldo: idSaldo,
        nrp,
        namaPengguna: namaPengguna,
        jenisDeklarasi: data.jenis_deklarasi,
        tanggalKegiatan: new Date(data.tanggal_kegiatan),
        lokasi,
        keterangan,
        totalNominal: 0,
        status: 'DRAFT',
      }
    });
  }
  // <--- end --->

  // <--- mengambil semua deklarasi --->
  async ambilSemuaDeklarasi() {
    return this.prisma.deklarasi.findMany({
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
  // <--- end --->

  // <--- mengambil deklarasi pengguna --->
  async ambilDeklarasiBerdasarkanPengguna(idPengguna: number) {
    return this.prisma.deklarasi.findMany({
      where: {
        idPengguna: idPengguna,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
  // <--- end --->

  // <--- mengambil detail deklarasi --->
  async ambilDetailDeklarasi(id: number) {
    const deklarasi = await this.prisma.deklarasi.findUnique({
      where: {
        id,
      },
    });

    if (!deklarasi) {
      throw new NotFoundException('Deklarasi tidak ditemukan.');
    }

    // Departemen diambil dari Database Karyawan (NRP = NIK) agar cetakan
    // sesuai karyawannya.
    const karyawan = await this.prisma.karyawan.findUnique({
      where: { nik: deklarasi.nrp },
      select: { departemen: { select: { namaDepartemen: true } } },
    });

    return {
      ...deklarasi,
      departemen: karyawan?.departemen.namaDepartemen ?? null,
    };
  }
  // <--- end --->

  // <--- mengedit data deklarasi --->
  private apakahAdminAtauFa(aktor: { role: UserRole }) {
    const roleDiizinkan: UserRole[] = [
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.FA,
    ];

    return roleDiizinkan.includes(aktor.role);
  }

  private pastikanAdminAtauFa(aktor: { role: UserRole }) {
    if (!this.apakahAdminAtauFa(aktor)) {
      throw new ForbiddenException(
        'Edit dan hapus deklarasi hanya dapat dilakukan Admin HC atau FA.',
      );
    }
  }

  async editDeklarasi(
    idDeklarasi: number,
    data: EditDeklarasiDto,
    aktor: { role: UserRole },
  ) {
    const deklarasi = await this.prisma.deklarasi.findUnique({
      where: {
        id: idDeklarasi,
      },
    });

    if (!deklarasi) {
      throw new NotFoundException('Deklarasi tidak ditemukan.');
    }

    const adminAtauFa = this.apakahAdminAtauFa(aktor);
    // Elektrik juga karyawan: boleh mengedit deklarasinya sendiri.
    const karyawan: UserRole[] = [UserRole.KARYAWAN, UserRole.ELEKTRIK];
    if (!adminAtauFa && !karyawan.includes(aktor.role)) {
      throw new ForbiddenException('Anda tidak berhak mengedit deklarasi ini.');
    }
    if (
      !adminAtauFa &&
      !['DRAFT', 'DITOLAK'].includes(deklarasi.status)
    ) {
      throw new BadRequestException(
        'Deklarasi hanya dapat diedit karyawan ketika berstatus DRAFT atau DITOLAK.',
      );
    }

    const lokasi = data.lokasi.trim();
    const keterangan = data.keterangan.trim();

    if (!data.tanggal_kegiatan) {
      throw new BadRequestException('Tanggal kegiatan wajib diisi.');
    }

    if (!lokasi) {
      throw new BadRequestException('Lokasi wajib diisi.');
    }

    if (!keterangan) {
      throw new BadRequestException('Keterangan wajib diisi.');
    }

    const hasil = await this.prisma.deklarasi.update({
      where: { id: idDeklarasi },
      data: {
        tanggalKegiatan: new Date(data.tanggal_kegiatan),
        lokasi,
        keterangan,
      }
    });

    if (deklarasi.status === 'DISETUJUI') {
      await this.databaseSettlementService.sinkronkanDariDeklarasi(hasil);
    }

    return hasil;
  }
  // <--- end --->

  // <--- hapus deklarasi beserta nota, settlement, dan reset saldo --->
  async hapusDeklarasi(
    idDeklarasi: number,
    aktor: { role: UserRole },
  ) {
    this.pastikanAdminAtauFa(aktor);

    if (!Number.isInteger(idDeklarasi) || idDeklarasi <= 0) {
      throw new BadRequestException('ID deklarasi tidak valid.');
    }

    const deklarasi = await this.prisma.deklarasi.findUnique({
      where: { id: idDeklarasi },
    });

    if (!deklarasi) {
      throw new NotFoundException('Deklarasi tidak ditemukan.');
    }

    const daftarNota = await this.prisma.nota.findMany({
      where: { idDeklarasi },
      select: { pathFile: true },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.databaseSettlement.deleteMany({ where: { idDeklarasi } });
      await tx.nota.deleteMany({ where: { idDeklarasi } });
      await tx.deklarasi.delete({ where: { id: idDeklarasi } });

      if (deklarasi.idSaldo) {
        const saldo = await tx.saldo.findUnique({
          where: { id: deklarasi.idSaldo },
        });

        if (saldo) {
          await tx.saldo.update({
            where: { id: saldo.id },
            data: {
              totalPenggunaan: 0,
              sisaSaldo: 0,
              nominalPengembalian: 0,
              statusSaldo: 'SELESAI',
              statusBuktiPengembalian: 'BELUM_UPLOAD',
              alasanBuktiPengembalianDitolak: null,
              tanggalVerifikasiPengembalian: null,
            },
          });
        }
      }
    });

    await Promise.all(
      daftarNota.map(async (nota) => {
        if (!nota.pathFile) return;
        try {
          await fs.unlink(`.${nota.pathFile}`);
        } catch {
          // File mungkin sudah tidak ada; penghapusan data tetap berhasil.
        }
      }),
    );

    return {
      message: 'Deklarasi berhasil dihapus dan saldo karyawan telah menjadi 0.',
      id_deklarasi: idDeklarasi,
      id_saldo: deklarasi.idSaldo,
    };
  }
  // <--- end --->

  // <--- karyawan mengajukan / mengajukan ulang deklarasi tanpa menutup saldo --->
  async ajukanDeklarasi(idDeklarasi: number) {
    if (!Number.isInteger(idDeklarasi) || idDeklarasi <= 0) {
      throw new BadRequestException('ID deklarasi tidak valid.');
    }

    const deklarasi = await this.prisma.deklarasi.findUnique({
      where: {
        id: idDeklarasi,
      },
    });

    if (!deklarasi) {
      throw new NotFoundException('Deklarasi tidak ditemukan.');
    }

    if (!['DRAFT', 'DITOLAK'].includes(deklarasi.status)) {
      throw new BadRequestException(
        'Deklarasi hanya dapat diajukan ketika status DRAFT atau DITOLAK.',
      );
    }

    if (!deklarasi.idSaldo) {
      throw new BadRequestException('Deklarasi belum memiliki saldo.');
    }

    if (Number(deklarasi.totalNominal || 0) <= 0) {
      throw new BadRequestException(
        'Minimal harus ada satu nota sebelum deklarasi diajukan.',
      );
    }

    const saldo = await this.prisma.saldo.findUnique({
      where: {
        id: deklarasi.idSaldo,
      },
    });

    if (!saldo) {
      throw new NotFoundException('Saldo tidak ditemukan.');
    }

    if (saldo.statusSaldo === 'SELESAI') {
      throw new BadRequestException(
        'Saldo sudah selesai. Deklarasi tidak dapat diajukan ulang.',
      );
    }

    return this.prisma.deklarasi.update({
      where: { id: idDeklarasi },
      data: {
        status: 'DIAJUKAN',
        alasanDitolak: null,
        tanggalDisetujui: null,
        ...JEJAK_PERSETUJUAN_KOSONG,
        tanggalDiajukan: new Date(),
      }
    });
  }
  // <--- end --->

  // <--- update status saldo berdasarkan hasil akhir deklarasi --->
  private async updateStatusSaldoSetelahDeklarasiDisetujui(
    idSaldo: number | null,
  ) {
    if (!idSaldo) {
      return null;
    }

    const saldo = await this.prisma.saldo.findUnique({
      where: {
        id: idSaldo,
      },
    });

    if (!saldo) {
      throw new NotFoundException('Saldo tidak ditemukan.');
    }

    const sisaSaldo = Number(saldo.sisaSaldo || 0);

    /*
     * Jika sisa > 0:
     * karyawan wajib upload bukti pengembalian.
     *
     * Jika sisa = 0:
     * saldo langsung selesai.
     *
     * Jika sisa < 0:
     * saldo minus, tidak perlu upload bukti pengembalian,
     * tapi tetap terdata sebagai MELEBIHI_NOMINAL.
     */
    let updateData: Prisma.SaldoUpdateInput = {};

    if (sisaSaldo > 0) {
      updateData.statusSaldo = 'MENUNGGU_PENGEMBALIAN';

      if (
        !saldo.statusBuktiPengembalian ||
        saldo.statusBuktiPengembalian === 'DISETUJUI'
      ) {
        updateData.statusBuktiPengembalian = 'BELUM_UPLOAD';
      }

      updateData.alasanBuktiPengembalianDitolak = null;
      updateData.tanggalVerifikasiPengembalian = null;
    } else if (sisaSaldo === 0) {
      updateData.statusSaldo = 'SELESAI';
      updateData.statusBuktiPengembalian = 'BELUM_UPLOAD';
      updateData.alasanBuktiPengembalianDitolak = null;
    } else {
      updateData.statusSaldo = 'MELEBIHI_NOMINAL';
      updateData.statusBuktiPengembalian = 'BELUM_UPLOAD';
      updateData.alasanBuktiPengembalianDitolak = null;
    }

    return this.prisma.saldo.update({
      where: { id: idSaldo },
      data: updateData
    });
  }
  // <--- end --->

  // <--- update status saldo saat deklarasi ditolak agar tetap aktif untuk revisi --->
  private async updateStatusSaldoSaatDeklarasiDitolak(idSaldo: number | null) {
    if (!idSaldo) {
      return null;
    }

    const saldo = await this.prisma.saldo.findUnique({
      where: {
        id: idSaldo,
      },
    });

    if (!saldo) {
      throw new NotFoundException('Saldo tidak ditemukan.');
    }

    const sisaSaldo = Number(saldo.sisaSaldo || 0);
    const totalPenggunaan = Number(saldo.totalPenggunaan || 0);
    
    let nextStatus = saldo.statusSaldo;

    if (sisaSaldo < 0) {
      nextStatus = 'MELEBIHI_NOMINAL';
    } else if (sisaSaldo === 0) {
      nextStatus = 'PAS';
    } else if (totalPenggunaan > 0 && sisaSaldo > 0) {
      nextStatus = 'ADA_SISA';
    } else {
      nextStatus = 'AKTIF';
    }

    return this.prisma.saldo.update({
      where: { id: idSaldo },
      data: {
        statusSaldo: nextStatus
      }
    });
  }
  // <--- end --->

  /** Snapshot nama & jabatan akun yang menyetujui, untuk cap di PDF. */
  private async jejakPenyetuju(
    aktor: { id?: number; role: UserRole },
    tahap: 'diverifikasi' | 'gl' | 'sh' | 'pjo' | 'disetujui',
  ) {
    const user = aktor.id
      ? await this.prisma.user.findUnique({
          where: { id: aktor.id },
          select: { name: true, jabatan: true },
        })
      : null;
    if (tahap === 'diverifikasi') {
      return {
        diverifikasiOlehId: aktor.id ?? null,
        diverifikasiNama: user?.name ?? null,
        diverifikasiJabatan: user?.jabatan ?? null,
        diverifikasiPeran: aktor.role,
        tanggalDiverifikasi: new Date(),
      };
    }
    if (tahap === 'gl') {
      return {
        glOlehId: aktor.id ?? null,
        glNama: user?.name ?? null,
        glJabatan: user?.jabatan ?? null,
        tanggalGl: new Date(),
      };
    }
    if (tahap === 'pjo') {
      return {
        pjoOlehId: aktor.id ?? null,
        pjoNama: user?.name ?? null,
        pjoJabatan: user?.jabatan ?? null,
        tanggalPjo: new Date(),
      };
    }
    if (tahap === 'sh') {
      return {
        shOlehId: aktor.id ?? null,
        shNama: user?.name ?? null,
        shJabatan: user?.jabatan ?? null,
        tanggalSh: new Date(),
      };
    }
    return {
      disetujuiOlehId: aktor.id ?? null,
      disetujuiNama: user?.name ?? null,
      disetujuiJabatan: user?.jabatan ?? null,
    };
  }

  // <--- mengubah status deklarasi: khusus Admin/Admin HC/Section Head --->
  async ubahStatusDeklarasi(
    idDeklarasi: number,
    data: UbahStatusDeklarasiDto,
    aktor: { id?: number; role: UserRole },
  ) {
    wajibPenyetujuDeklarasi(aktor.role);
    if (aktor.role === UserRole.PJO) {
      throw new ForbiddenException(
        'PJO tidak memiliki tahap persetujuan digital pada Deklarasi Dinas; tanda tangan dilakukan manual.',
      );
    }

    let deklarasi = await this.prisma.deklarasi.findUnique({
      where: {
        id: idDeklarasi,
      },
    });

    if (!deklarasi) {
      throw new NotFoundException('Deklarasi tidak ditemukan.');
    }

    const role = aktor.role;
    // Tahap HC = Admin HC (SUPER_ADMIN) atau Admin.
    const bolehTahapHc =
      role === UserRole.ADMIN ||
      role === UserRole.SUPER_ADMIN;
    const bolehTahapFa = role === UserRole.FA;
    const bolehTahapGl = role === UserRole.GRUP_LEADER_RND;
    const bolehTahapSh = role === UserRole.SECTION_HEAD;
    const bolehTahapPjo = role === UserRole.PJO;

    if (data.status === 'DIVERIFIKASI') {
      if (!bolehTahapHc) {
        throw new BadRequestException('Tahap ini hanya dapat diproses Admin HC.');
      }
      if (deklarasi.status !== 'DIAJUKAN') {
        throw new BadRequestException(
          'Hanya deklarasi DIAJUKAN yang dapat diverifikasi.',
        );
      }

      deklarasi = await this.prisma.deklarasi.update({
        where: { id: idDeklarasi },
        data: {
          status: 'MENUNGGU_GL',
          alasanDitolak: null,
          ...(await this.jejakPenyetuju(aktor, 'diverifikasi')),
        }
      });
    }

    // Approval bertingkat: GL R&D -> Section Head -> FA (akhir).
    if (data.status === 'DISETUJUI' && deklarasi.status === 'MENUNGGU_GL') {
      if (!bolehTahapGl) {
        throw new BadRequestException(
          'Tahap ini menunggu approval Group Leader R&D.',
        );
      }
      return this.prisma.deklarasi.update({
        where: { id: idDeklarasi },
        data: {
          status: 'MENUNGGU_SH',
          alasanDitolak: null,
          ...(await this.jejakPenyetuju(aktor, 'gl')),
        },
      });
    }

    if (data.status === 'DISETUJUI' && deklarasi.status === 'MENUNGGU_SH') {
      if (!bolehTahapSh) {
        throw new BadRequestException(
          'Tahap ini menunggu approval Section Head.',
        );
      }
      return this.prisma.deklarasi.update({
        where: { id: idDeklarasi },
        data: {
          status: 'MENUNGGU_PJO',
          alasanDitolak: null,
          ...(await this.jejakPenyetuju(aktor, 'sh')),
        },
      });
    }

    if (data.status === 'DISETUJUI' && deklarasi.status === 'MENUNGGU_PJO') {
      if (!bolehTahapPjo) {
        throw new BadRequestException(
          'Tahap ini menunggu approval Project Manager (PJO).',
        );
      }
      return this.prisma.deklarasi.update({
        where: { id: idDeklarasi },
        data: {
          status: 'MENUNGGU_FA',
          alasanDitolak: null,
          ...(await this.jejakPenyetuju(aktor, 'pjo')),
        },
      });
    }

    if (data.status === 'DISETUJUI') {
      if (!bolehTahapFa) {
        throw new BadRequestException('Persetujuan akhir hanya dapat dilakukan FA.');
      }
      if (deklarasi.status !== 'MENUNGGU_FA' && deklarasi.status !== 'DIVERIFIKASI') {
        throw new BadRequestException(
          'Deklarasi harus melewati Admin HC, GL R&D, Section Head, dan PJO sebelum diproses FA.',
        );
      }

      deklarasi = await this.prisma.deklarasi.update({
        where: { id: idDeklarasi },
        data: {
          status: 'DISETUJUI',
          alasanDitolak: null,
          tanggalDisetujui: new Date(),
          ...(await this.jejakPenyetuju(aktor, 'disetujui')),
        }
      });

      await this.updateStatusSaldoSetelahDeklarasiDisetujui(
        deklarasi.idSaldo,
      );

      await this.databaseSettlementService.sinkronkanDariDeklarasi(deklarasi);
    }

    if (data.status === 'DITOLAK') {
      // Admin HC & FA boleh menolak di tahap mana pun selama masih proses;
      // GL R&D / Section Head hanya di tahapnya sendiri.
      const bolehTolak =
        ((bolehTahapHc || bolehTahapFa) &&
          STATUS_DALAM_PROSES.includes(deklarasi.status)) ||
        (bolehTahapGl && deklarasi.status === 'MENUNGGU_GL') ||
        (bolehTahapSh && deklarasi.status === 'MENUNGGU_SH') ||
        (bolehTahapPjo && deklarasi.status === 'MENUNGGU_PJO');
      if (!bolehTolak) {
        throw new BadRequestException(
          'Deklarasi tidak dapat ditolak pada tahap ini.',
        );
      }

      const alasan = data.alasan_ditolak?.trim();

      if (!alasan) {
        throw new BadRequestException('Alasan penolakan wajib diisi.');
      }

      deklarasi = await this.prisma.deklarasi.update({
        where: { id: idDeklarasi },
        data: {
          status: 'DITOLAK',
          alasanDitolak: alasan,
          tanggalDisetujui: null,
          ...JEJAK_PERSETUJUAN_KOSONG,
        }
      });

      await this.updateStatusSaldoSaatDeklarasiDitolak(deklarasi.idSaldo);
    }

    return deklarasi;
  }
  // <--- end --->

  // <--- ringkasan dashboard admin --->
  async ambilRingkasanAdmin() {
    const daftarDeklarasi = await this.prisma.deklarasi.findMany({
      orderBy: {
        createdAt: 'desc',
      },
    });

    const totalDeklarasi = daftarDeklarasi.length;

    const totalDraft = daftarDeklarasi.filter(
      (deklarasi) => deklarasi.status === 'DRAFT',
    ).length;

    const totalDiajukan = daftarDeklarasi.filter(
      (deklarasi) => deklarasi.status === 'DIAJUKAN',
    ).length;

    const totalDiverifikasi = daftarDeklarasi.filter(
      (deklarasi) => deklarasi.status === 'DIVERIFIKASI',
    ).length;

    const totalMenungguGl = daftarDeklarasi.filter(
      (deklarasi) => deklarasi.status === 'MENUNGGU_GL',
    ).length;

    const totalMenungguSh = daftarDeklarasi.filter(
      (deklarasi) => deklarasi.status === 'MENUNGGU_SH',
    ).length;

    const totalMenungguFa = daftarDeklarasi.filter(
      (deklarasi) => deklarasi.status === 'MENUNGGU_FA',
    ).length;

    const totalDisetujui = daftarDeklarasi.filter(
      (deklarasi) => deklarasi.status === 'DISETUJUI',
    ).length;

    const totalDitolak = daftarDeklarasi.filter(
      (deklarasi) => deklarasi.status === 'DITOLAK',
    ).length;

    const totalPenggunaan = daftarDeklarasi.reduce((total, deklarasi) => {
      return total + Number(deklarasi.totalNominal || 0);
    }, 0);

    return {
      total_deklarasi: totalDeklarasi,

      total_draft: totalDraft,

      total_diajukan: totalDiajukan,

      total_diverifikasi: totalDiverifikasi,

      total_menunggu_gl: totalMenungguGl,

      total_menunggu_sh: totalMenungguSh,

      total_menunggu_fa: totalMenungguFa,

      total_disetujui: totalDisetujui,

      total_ditolak: totalDitolak,

      total_penggunaan: totalPenggunaan,

      daftar_deklarasi: daftarDeklarasi,
    };
  }
  // <--- end --->
}
// <--- end --->
