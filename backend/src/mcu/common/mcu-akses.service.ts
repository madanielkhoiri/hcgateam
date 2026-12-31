// ==================================================
// FILE: backend/src/mcu/common/mcu-akses.service.ts
// FUNGSI: Penjaga hak akses berdasarkan role akun (satu akun = satu role)
// Referensi: Bagian 2 & 6 alur-workflow-mcu-periodik-v3.md
// ==================================================

import { ForbiddenException, Injectable } from '@nestjs/common';
import { TipePengunggah, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AktorMcu } from './mcu-aktor';

/** Hanya Admin dan Admin Utama yang punya akses penuh ke seluruh peran MCU. */
const ROLE_PORTAL_SUPER: UserRole[] = [
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.GRUP_LEADER_COMBEN,
];

/** Enam kategori akun MCU sesuai Bagian 2 dokumen alur (di luar admin portal). */
const ROLE_MCU: UserRole[] = [
  UserRole.KARYAWAN,
  UserRole.ADMIN_DEPT,
  UserRole.HC,
  UserRole.DOKTER,
  UserRole.SHE,
  UserRole.KLINIK,
];

export const LABEL_PERAN: Partial<Record<UserRole, string>> = {
  KARYAWAN: 'Karyawan',
  ADMIN_DEPT: 'Admin Dept',
  HC: 'Admin HC',
  DOKTER: 'Dokter',
  SHE: 'SHE (K3)',
  KLINIK: 'Klinik Provider',
};

const NAMA_DEPT_PRODUKSI = ['PRODUKSI', 'PRO', 'OPD'];
const NAMA_DEPT_PLANT = ['PLANT', 'PLT'];

@Injectable()
export class McuAksesService {
  constructor(private readonly prisma: PrismaService) {}

  private superAdmin(aktor: AktorMcu): boolean {
    return ROLE_PORTAL_SUPER.includes(aktor.role);
  }

  /**
   * Role efektif akun ini pada alur MCU. Admin portal dianggap memegang
   * seluruh peran MCU sekaligus; akun lain persis satu role (kolom role).
   */
  peranAktor(aktor: AktorMcu): UserRole[] {
    if (this.superAdmin(aktor)) {
      return ROLE_MCU;
    }

    // Section Head memakai akses penuh pada alur MCU sesuai peran portal.
    if (aktor.role === UserRole.SECTION_HEAD) {
      return ROLE_MCU;
    }
    if (
      aktor.role === UserRole.GRUP_LEADER ||
      aktor.role === UserRole.GRUP_LEADER_IR ||
      aktor.role === UserRole.GRUP_LEADER_GA ||
      aktor.role === UserRole.GRUP_LEADER_RND ||
      aktor.role === UserRole.ELEKTRIK
    ) {
      return [UserRole.KARYAWAN];
    }

    return [aktor.role];
  }

  punyaPeran(aktor: AktorMcu, ...peran: UserRole[]): boolean {
    const dimiliki = this.peranAktor(aktor);
    return peran.some((item) => dimiliki.includes(item));
  }

  /** Pengunggah berkas induksi ditentukan oleh penugasan jabatan dan departemen.
   * Admin OPD mengurus Operator Produksi; Admin Plant mengurus karyawan Plant.
   */
  async bolehUnggahBerkasInduksi(aktor: AktorMcu): Promise<boolean> {
    if (this.punyaPeran(aktor, UserRole.HC)) return true;
    const akun = await this.prisma.user.findUnique({
      where: { id: aktor.id },
      select: {
        isActive: true,
        jabatan: true,
        departemen: true,
        profilKaryawan: { select: { jabatan: true, departemen: { select: { namaDepartemen: true } } } },
      },
    });
    if (!akun?.isActive) return false;
    const dept = (akun.departemen?.trim() || akun.profilKaryawan?.departemen.namaDepartemen || '').toLocaleUpperCase('id-ID');
    const jabatan = (akun.jabatan?.trim() || akun.profilKaryawan?.jabatan || '').toLocaleUpperCase('id-ID').replace(/[._-]+/g, ' ');
    return (NAMA_DEPT_PRODUKSI.includes(dept) && /\bADMIN\s+OPD\b|\bOPD\s+ADMIN\b/.test(jabatan)) ||
      (NAMA_DEPT_PLANT.includes(dept) && /\bADMIN\s+PLANT\b|\bPLANT\s+ADMIN\b/.test(jabatan));
  }

  async wajibBolehUnggahBerkasInduksi(aktor: AktorMcu): Promise<void> {
    if (!(await this.bolehUnggahBerkasInduksi(aktor))) {
      throw new ForbiddenException('Unggah lampiran induksi hanya untuk Admin OPD Produksi atau Admin Plant');
    }
  }

  /** Admin OPD/Plant yang kebetulan ber-role Admin Dept tetap hanya petugas berkas. */
  async bolehJadwalkanInduksi(aktor: AktorMcu): Promise<boolean> {
    if (this.punyaPeran(aktor, UserRole.HC)) return true;
    if (!this.punyaPeran(aktor, UserRole.ADMIN_DEPT)) return false;
    return !(await this.bolehUnggahBerkasInduksi(aktor));
  }

  async wajibJadwalkanInduksi(aktor: AktorMcu): Promise<void> {
    if (!(await this.bolehJadwalkanInduksi(aktor))) {
      throw new ForbiddenException('Akun ini belum diberi hak untuk menjadwalkan induksi ulang');
    }
  }

  /** SHE, Admin HC, dan Admin Dept/PIC yang ditugaskan ke departemen SHE
   * dapat memutus jadwal serta bukti induksi ulang.
   */
  async bolehMemutusInduksi(aktor: AktorMcu): Promise<boolean> {
    if (this.punyaPeran(aktor, UserRole.HC, UserRole.SHE)) return true;
    if (!this.punyaPeran(aktor, UserRole.ADMIN_DEPT)) return false;

    const departemen = await this.departemenDariAkun(aktor);
    return departemen.some((item) => {
      const nama = item.namaDepartemen
        .trim()
        .toLocaleUpperCase('id-ID')
        .replace(/[^A-Z0-9]+/g, '');
      return nama === 'SHE' || nama === 'SHEK3';
    });
  }

  async wajibBolehMemutusInduksi(aktor: AktorMcu): Promise<void> {
    if (!(await this.bolehMemutusInduksi(aktor))) {
      throw new ForbiddenException(
        'Persetujuan induksi ulang hanya untuk SHE, Admin Dept SHE, PIC MCU SHE, atau Admin HC',
      );
    }
  }

  async wajibUnggahBuktiInduksi(aktor: AktorMcu): Promise<void> {
    await this.wajibJadwalkanInduksi(aktor);
  }

  /** Lempar 403 bila role akun bukan salah satu role yang diminta. */
  wajibPeran(aktor: AktorMcu, ...peran: UserRole[]): void {
    if (this.punyaPeran(aktor, ...peran)) {
      return;
    }

    const label = peran.map((item) => LABEL_PERAN[item] ?? item).join(' / ');

    throw new ForbiddenException(
      `Aksi ini hanya dapat dilakukan oleh akun ${label}`,
    );
  }

  /**
   * True bila akun ini hanya boleh melihat data MCU miliknya sendiri pada
   * daftar jadwal / follow up: Karyawan, dan juga petugas yang juga
   * karyawan (mis. SHE) — role kerjanya tidak memberi akses lintas karyawan.
   */
  hanyaMilikSendiri(aktor: AktorMcu): boolean {
    return !this.punyaPeran(
      aktor,
      UserRole.HC,
      UserRole.ADMIN_DEPT,
      UserRole.DOKTER,
      UserRole.KLINIK,
    );
  }

  /**
   * Tolak petugas (SHE/Dokter/Admin Dept) memproses data MCU dirinya sendiri
   * - konflik kepentingan. Admin HC/portal tetap boleh sebagai cadangan.
   */
  async wajibBukanMilikSendiri(aktor: AktorMcu, karyawanId: number, petugasLain: string) {
    if (this.superAdmin(aktor)) {
      return;
    }
    const karyawan = await this.karyawanDariAkun(aktor);
    if (karyawan && karyawan.id === karyawanId) {
      throw new ForbiddenException(
        `Data MCU ini milik Anda sendiri sehingga tidak dapat Anda proses. Minta ${petugasLain} atau Admin HC untuk memprosesnya.`,
      );
    }
  }

  /** Profil karyawan yang tertaut ke akun (untuk role Karyawan). */
  async karyawanDariAkun(aktor: AktorMcu) {
    return this.prisma.karyawan.findUnique({
      where: { akunId: aktor.id },
      include: { departemen: true },
    });
  }

  /** Klinik yang tertaut ke akun (untuk role Klinik terkoneksi). */
  async klinikDariAkun(aktor: AktorMcu) {
    return this.prisma.klinik.findFirst({
      where: { akunId: aktor.id, statusAktif: true },
    });
  }

  /**
   * Lingkup data akun Klinik: id klinik miliknya (-1 bila akun belum
   * tertaut ke klinik aktif, sehingga tidak melihat data apa pun).
   * Akun selain Klinik -> null (tidak dibatasi per klinik).
   */
  async klinikLingkup(aktor: AktorMcu): Promise<number | null> {
    if (aktor.role !== UserRole.KLINIK) {
      return null;
    }

    return (await this.klinikDariAkun(aktor))?.id ?? -1;
  }

  /**
   * Departemen yang di-handle akun Admin Dept: diambil dari kolom
   * Departemen pada akun (Manajemen Akun), dicocokkan ke master Departemen.
   */
  async departemenDariAkun(aktor: AktorMcu) {
    const deptPic = aktor.mcuPicDepartemenIds?.length ? await this.prisma.departemen.findMany({
        where: { id: { in: aktor.mcuPicDepartemenIds }, aktif: true },
        select: { id: true, namaDepartemen: true },
      }) : [];
    if (aktor.mcuPicOnly) return deptPic;

    const akun = await this.prisma.user.findUnique({
      where: { id: aktor.id },
      select: { departemen: true },
    });
    const profil = await this.karyawanDariAkun(aktor);
    const namaAsli = akun?.departemen?.trim() || profil?.departemen?.namaDepartemen;
    const kodeDept = namaAsli?.trim().toLocaleUpperCase('id-ID');
    const nama = NAMA_DEPT_PRODUKSI.includes(kodeDept ?? '') ? 'PRODUKSI'
      : NAMA_DEPT_PLANT.includes(kodeDept ?? '') ? 'PLANT' : namaAsli?.trim();

    if (!nama) return deptPic;
    const deptAkun = await this.prisma.departemen.findMany({
      where: { namaDepartemen: { equals: nama, mode: 'insensitive' }, aktif: true },
      select: { id: true, namaDepartemen: true },
    });
    return [...new Map([...deptAkun, ...deptPic].map((item) => [item.id, item])).values()];
  }

  /**
   * Lingkup departemen untuk DAFTAR/DETAIL data MCU. Akun Admin Dept hanya
   * melihat departemen pada akunnya (Manajemen Akun); bila kolom itu kosong
   * hasilnya [-1] sehingga tidak melihat data siapa pun. HC, Dokter, SHE,
   * Klinik, dan admin portal -> null (tidak dibatasi departemen; Klinik dan
   * Karyawan sudah dibatasi aturan lain).
   */
  async departemenLingkup(aktor: AktorMcu): Promise<number[] | null> {
    if (
      !this.punyaPeran(aktor, UserRole.ADMIN_DEPT) ||
      this.punyaPeran(aktor, UserRole.HC, UserRole.DOKTER, UserRole.SHE, UserRole.KLINIK)
    ) {
      return null;
    }

    const id = (await this.departemenDariAkun(aktor)).map((item) => item.id);
    return id.length ? id : [-1];
  }

  /**
   * Filter Prisma untuk kolom departemenId: gabungan lingkup akun dan
   * departemen yang dipilih di filter halaman. undefined = tanpa filter.
   */
  saringDepartemen(
    lingkup: number[] | null,
    dipilih?: number,
  ): number | { in: number[] } | undefined {
    if (!lingkup) {
      return dipilih || undefined;
    }

    return { in: dipilih ? lingkup.filter((id) => id === dipilih) : lingkup };
  }

  /** True bila departemen ini berada di luar lingkup akun (untuk detail -> 404). */
  diLuarLingkup(lingkup: number[] | null, departemenId: number): boolean {
    return lingkup !== null && !lingkup.includes(departemenId);
  }

  /**
   * Admin Dept hanya boleh menyentuh data departemennya sendiri.
   * HC dan admin portal bebas lintas departemen.
   */
  async wajibDepartemenSendiri(
    aktor: AktorMcu,
    departemenId: number,
  ): Promise<void> {
    if (this.punyaPeran(aktor, UserRole.HC)) {
      return;
    }

    const departemen = await this.departemenDariAkun(aktor);

    if (!departemen.some((item) => item.id === departemenId)) {
      throw new ForbiddenException(
        'Akun Admin Dept hanya dapat mengelola departemennya sendiri',
      );
    }
  }

  /** Menentukan label pengunggah file berdasarkan role aktor. */
  tipePengunggah(aktor: AktorMcu): TipePengunggah {
    const peran = this.peranAktor(aktor);

    if (peran.includes(UserRole.HC)) {
      return TipePengunggah.HC;
    }

    if (peran.includes(UserRole.KLINIK)) {
      return TipePengunggah.KLINIK_TERKONEKSI;
    }

    if (peran.includes(UserRole.ADMIN_DEPT)) {
      return TipePengunggah.ADMIN_DEPT;
    }

    return TipePengunggah.KARYAWAN;
  }

  /**
   * File hasil MCU/FU mentah hanya boleh dibuka HC dan Dokter (Bagian 6).
   */
  wajibBolehLihatFileMedis(aktor: AktorMcu): void {
    this.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER);
  }
}
