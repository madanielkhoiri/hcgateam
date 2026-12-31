// ==================================================
// FILE: backend/src/mcu/karyawan/mcu-karyawan.service.ts
// FUNGSI: Master karyawan/departemen + reminder H-3 bulan
// Referensi: Bagian 4.1 & 4.11 alur-workflow-mcu-periodik-v3.md
// ==================================================

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GenderKaryawan,
  Prisma,
  StatusKerja,
  StatusKesehatanDirumahkan,
  TipeNotifikasiMcu,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as XLSX from 'xlsx';
import { PrismaService } from '../../prisma/prisma.service';
import { WhatsappService } from '../../whatsapp/whatsapp.service';
import { hasilHalaman, paramHalaman } from '../../common/pagination.util';
import { sanitizeAccessKeys } from '../../access/access.constants';
import {
  BULAN_MASA_BERLAKU_MCU,
  BULAN_REMINDER_KEDUA_SEBELUM_EXPIRED,
  BULAN_REMINDER_SEBELUM_EXPIRED,
} from '../mcu.constants';
import {
  formatTanggalIndonesia,
  hariIni,
  kurangBulan,
  selisihHari,
  tambahBulan,
  tanggalSaja,
} from '../mcu-date.util';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import {
  BuatDepartemenDto,
  BuatKaryawanDto,
  UbahDepartemenDto,
  UbahKaryawanDto,
  UbahStatusKerjaDto,
} from './dto/mcu-karyawan.dto';

const KARYAWAN_INCLUDE = {
  departemen: {
    select: {
      id: true,
      namaDepartemen: true,
      adminAkunId: true,
      adminAkun: { select: { id: true, name: true, email: true } },
    },
  },
  akun: { select: { id: true, name: true, username: true, email: true } },
} satisfies Prisma.KaryawanInclude;

const MCU_PIC_KEY = (departemenId: number) => `MCU_PIC_DEPT:${departemenId}`;
const ROLE_PIC_MCU = [
  UserRole.KARYAWAN,
  UserRole.GRUP_LEADER,
  UserRole.GRUP_LEADER_IR,
  UserRole.GRUP_LEADER_COMBEN,
  UserRole.GRUP_LEADER_GA,
  UserRole.GRUP_LEADER_RND,
  UserRole.ELEKTRIK,
];

function kunciDepartemenMcu(nilai: string | null | undefined): string {
  const dasar = (nilai ?? '').trim().toLocaleUpperCase('id-ID').replace(/[^A-Z0-9]+/g, '');
  const alias: Record<string, string> = {
    ENG: 'ENGINEERING', ENGINEER: 'ENGINEERING',
    PRO: 'PRODUKSI', OPD: 'PRODUKSI',
    PLT: 'PLANT', HCG: 'HCGA',
    COE: 'ICTMD', MD: 'ICTMD',
    FLO: 'SCMFAW', FAW: 'SCMFAW',
  };
  return alias[dasar] ?? dasar;
}

/** Rentang tanggal expired tiap tingkat warna masa berlaku MCU (eksklusif). */
const RENTANG_TINGKAT = {
  merah: (acuan: Date) => ({ tanggalMcuExpired: { gte: acuan, lte: tambahBulan(acuan, 1) } }),
  kuning: (acuan: Date) => ({ tanggalMcuExpired: { gt: tambahBulan(acuan, 1), lte: tambahBulan(acuan, 2) } }),
  biru: (acuan: Date) => ({ tanggalMcuExpired: { gt: tambahBulan(acuan, 2), lte: tambahBulan(acuan, 3) } }),
  aman: (acuan: Date) => ({ tanggalMcuExpired: { gt: tambahBulan(acuan, 3) } }),
  kosong: () => ({ tanggalMcuExpired: null }),
} as const;

@Injectable()
export class McuKaryawanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifikasi: McuNotifikasiService,
    private readonly whatsapp: WhatsappService,
  ) {}

  async importMasterExcel(buffer: Buffer) {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
    const sheet = workbook.Sheets['PPA ADW'] ?? workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new BadRequestException('Sheet Excel tidak ditemukan');
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null });
    const normalisasiHeader = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '');
    const header = rows.findIndex((r) => r.some((v) => ['NRP', 'NIK'].includes(normalisasiHeader(v))) && r.some((v) => ['NAMA', 'NAMAKARYAWAN', 'FULLNAME'].includes(normalisasiHeader(v))));
    if (header < 0) throw new BadRequestException('Header NRP tidak ditemukan');
    const clean = (v: unknown) => String(v ?? '').trim();
    const headers = new Map(rows[header].map((v, i) => [normalisasiHeader(v), i]));
    const punyaKolomDepartemen = ['DEPT', 'DEPARTEMEN', 'DEPT.']
      .some((name) => headers.has(normalisasiHeader(name)));
    const punyaKolomExpiredPermit = [
      'EXPRD MINE PERMIT', 'EXPIED PERMIT', 'EXPIRED PERMIT',
      'TANGGAL MCU EXPIRED', 'EXPIRED MCU',
    ].some((name) => headers.has(normalisasiHeader(name)));
    if (!punyaKolomDepartemen && !punyaKolomExpiredPermit) {
      throw new BadRequestException('Format ringkas harus memiliki kolom NRP, NAMA, dan EXPIRED PERMIT');
    }
    const at = (r: unknown[], ...names: string[]) => {
      const index = names.map(normalisasiHeader).map((name) => headers.get(name)).find((value) => value !== undefined);
      return index === undefined ? undefined : r[index];
    };
    const norm = (v: unknown) => clean(v).toUpperCase().replace(/\s+/g, ' ');
    const dept = (v: unknown) => {
      const s = norm(v);
      if (s === 'FLO' || s.includes('SCM') || s.includes('FAW')) return 'SCM - FAW';
      if (s === 'MNG' || s.includes('MANAGEMENT')) return 'MANAGEMENT';
      if (s.includes('FLEET')) return 'FLEET OPERATIONS';
      if (s === 'ENG' || s === 'ENGINEER' || s === 'ENGINEERING') return 'ENGINEERING';
      if (s === 'PLT' || s === 'PLANT') return 'PLANT';
      if (s === 'PRO' || s.includes('PRODUKSI')) return 'PRODUKSI';
      if (s === 'HCG' || s === 'HCGA') return 'HCGA';
      if (s === 'COE' || s.includes('ICT') || s === 'MD') return 'ICT MD';
      if (s.includes('HCGA') || s === 'HC' || s === 'GA') return 'HCGA';
      if (s.includes('PRODUKSI')) return 'PRODUKSI';
      if (s.includes('SHE')) return 'SHE';
      if (s.includes('ENGINEER')) return 'ENGINEERING';
      if (s.includes('PLANT')) return 'PLANT';
      return null;
    };
    const tanggalExcel = (value: unknown): Date | null => {
      if (value === null || value === undefined || clean(value) === '' || norm(value) === 'NULL') return null;
      if (value instanceof Date && !Number.isNaN(value.getTime())) return tanggalSaja(value);
      if (typeof value === 'number' && Number.isFinite(value)) {
        const parts = XLSX.SSF.parse_date_code(value);
        if (parts) return tanggalSaja(`${parts.y}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`);
      }
      const text = clean(value);
      const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text);
      if (iso) {
        const year = Number(iso[1]);
        const month = Number(iso[2]);
        const day = Number(iso[3]);
        const parsed = new Date(Date.UTC(year, month - 1, day));
        if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
        return tanggalSaja(`${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`);
      }
      const parsed = new Date(text);
      return Number.isNaN(parsed.getTime()) ? null : tanggalSaja(parsed);
    };
    const status = (v: unknown): StatusKerja => {
      const s = norm(v);
      if (s.includes('RESIGN') || s.includes('OUT') || s.includes('MUTASI')) return StatusKerja.RESIGN;
      if (s.includes('DIRUMAH') || s.includes('NON AKTIF')) return StatusKerja.DIRUMAHKAN;
      return StatusKerja.AKTIF;
    };
    const gender = (v: unknown): GenderKaryawan | null => {
      const s = norm(v);
      return s === 'L' || s === 'MALE' || s.includes('LAKI') ? GenderKaryawan.LAKI_LAKI : s === 'P' || s === 'FEMALE' || s.includes('PEREMPUAN') ? GenderKaryawan.PEREMPUAN : null;
    };
    const data = rows.slice(header + 1).filter((r) => clean(at(r, 'NRP', 'NIK')) && clean(at(r, 'NAMA KARYAWAN', 'NAMA', 'FULL NAME')));
    if (!data.length) throw new BadRequestException('Sheet tidak memiliki baris karyawan dengan NRP dan nama');
    const unknown = punyaKolomDepartemen
      ? [...new Set(data.map((r) => clean(at(r, 'DEPT', 'DEPARTEMEN', 'DEPT.'))).filter((v) => v && !dept(v)))]
      : [];
    if (unknown.length) throw new BadRequestException(`Departemen belum dimapping: ${unknown.join(', ')}`);
    const result = await this.prisma.$transaction(async (tx) => {
      const names = ['ICT MD', 'HCGA', 'MANAGEMENT', 'PRODUKSI', 'SHE', 'ENGINEERING', 'PLANT', 'SCM - FAW', 'FLEET OPERATIONS'];
      const map = new Map<string, number>();
      if (punyaKolomDepartemen) {
        for (const name of names) {
          const row = await tx.departemen.upsert({ where: { namaDepartemen: name }, update: { aktif: true }, create: { namaDepartemen: name, aktif: true } });
          map.set(name, row.id);
        }
      }
      // NRP yang sudah ada tidak dibuat ulang (tidak double), tetapi datanya diperbarui
      // mengikuti Excel terbaru. Sel kosong di Excel tidak menghapus data lama.
      const terdaftar = new Map(
        (
          await tx.karyawan.findMany({
            select: { id: true, nik: true, nama: true, gender: true, departemenId: true, jabatan: true, email: true, noTelepon: true, statusKerja: true, akunId: true, tanggalMcuExpired: true, tanggalMcuBerikutnya: true },
          })
        ).map((item) => [item.nik.trim(), item]),
      );
      const nikDiproses = new Set<string>();
      let inserted = 0;
      let updated = 0;
      let unchanged = 0;
      let skipped = 0;
      let notFound = 0;
      let expiredUpdated = 0;
      for (const r of data) {
        const nik = clean(at(r, 'NRP', 'NIK'));
        if (nikDiproses.has(nik)) {
          // NRP yang sama muncul lagi di file yang sama: baris pertama yang dipakai.
          skipped++;
          continue;
        }
        nikDiproses.add(nik);
        const nama = clean(at(r, 'NAMA KARYAWAN', 'NAMA', 'FULL NAME'));
        const jabatan = clean(at(r, 'JABATAN', 'POSITION')) || null;
        const email = clean(at(r, 'EMAIL')) || null;
        const noTelepon = clean(at(r, 'NO HP', 'NO TELEPON', 'TELEPON')) || null;
        const statusKerja = status(at(r, 'STATUS'));
        const nilaiExpired = at(r, 'EXPRD MINE PERMIT', 'EXPIED PERMIT', 'EXPIRED PERMIT', 'TANGGAL MCU EXPIRED', 'EXPIRED MCU');
        const expired = tanggalExcel(nilaiExpired);
        if (clean(nilaiExpired) && norm(nilaiExpired) !== 'NULL' && !expired) {
          throw new BadRequestException(`Tanggal Exprd Mine Permit tidak valid untuk NRP ${nik}: ${clean(nilaiExpired)}`);
        }
        const lama = terdaftar.get(nik);
        if (lama) {
          const ubah: Prisma.KaryawanUncheckedUpdateInput = {};
          if (punyaKolomDepartemen && nama && nama !== lama.nama) ubah.nama = nama;
          if (jabatan && jabatan !== (lama.jabatan ?? '').trim()) ubah.jabatan = jabatan;
          if (email && email !== (lama.email ?? '').trim()) ubah.email = email;
          if (noTelepon && noTelepon !== (lama.noTelepon ?? '').trim()) {
            ubah.noTelepon = noTelepon;
            // Nomor berganti: status WhatsApp harus dicek ulang.
            ubah.waTerdaftar = null;
            ubah.waDicekPada = null;
          }
          const g = gender(at(r, 'GENDER'));
          if (g && g !== lama.gender) ubah.gender = g;
          const d = punyaKolomDepartemen ? dept(at(r, 'DEPT', 'DEPARTEMEN', 'DEPT.')) : null;
          const idDept = d ? map.get(d) : undefined;
          if (idDept && idDept !== lama.departemenId) ubah.departemenId = idDept;
          if (clean(at(r, 'STATUS')) && statusKerja !== lama.statusKerja) ubah.statusKerja = statusKerja;
          if (expired) {
            const berikutnya = kurangBulan(expired, BULAN_REMINDER_SEBELUM_EXPIRED);
            if (
              expired.toISOString().slice(0, 10) !== lama.tanggalMcuExpired?.toISOString().slice(0, 10) ||
              berikutnya.toISOString().slice(0, 10) !== lama.tanggalMcuBerikutnya?.toISOString().slice(0, 10)
            ) {
              ubah.tanggalMcuExpired = expired;
              ubah.tanggalMcuBerikutnya = berikutnya;
              expiredUpdated++;
            }
          }
          if (!Object.keys(ubah).length) {
            unchanged++;
            continue;
          }
          await tx.karyawan.update({ where: { id: lama.id }, data: ubah });
          if (lama.akunId) {
            // Akun login ikut diperbarui; nomor/email yang sudah dipakai akun lain tidak ditimpa.
            const akunUbah: Prisma.UserUpdateInput = {};
            if (ubah.nama) akunUbah.name = nama;
            if (ubah.jabatan) akunUbah.jabatan = jabatan;
            if (ubah.statusKerja) akunUbah.isActive = statusKerja !== StatusKerja.RESIGN;
            if (ubah.email && !(await tx.user.findFirst({ where: { email, NOT: { id: lama.akunId } }, select: { id: true } }))) akunUbah.email = email;
            if (ubah.noTelepon && !(await tx.user.findFirst({ where: { phoneNumber: noTelepon, NOT: { id: lama.akunId } }, select: { id: true } }))) akunUbah.phoneNumber = noTelepon;
            if (Object.keys(akunUbah).length) await tx.user.update({ where: { id: lama.akunId }, data: akunUbah });
          }
          updated++;
          continue;
        }
        if (!punyaKolomDepartemen) {
          notFound++;
          continue;
        }
        const aksesDasar = sanitizeAccessKeys(['HC_MCU', 'HC_DEKLARASI']);
        const akunLama = await tx.user.findFirst({ where: { OR: [{ nrp: nik }, { username: nik }] }, select: { id: true, accessKeys: true } });
        const nomorDipakai = noTelepon ? await tx.user.findFirst({ where: { phoneNumber: noTelepon, ...(akunLama ? { NOT: { id: akunLama.id } } : {}) }, select: { id: true } }) : null;
        const emailDipakai = email ? await tx.user.findFirst({ where: { email, ...(akunLama ? { NOT: { id: akunLama.id } } : {}) }, select: { id: true } }) : null;
        const akun = akunLama
          ? await tx.user.update({ where: { id: akunLama.id }, data: { name: nama, nrp: nik, email: emailDipakai ? null : email, phoneNumber: nomorDipakai ? null : noTelepon, jabatan, isActive: statusKerja !== StatusKerja.RESIGN, accessKeys: sanitizeAccessKeys([...akunLama.accessKeys, ...aksesDasar]) } })
          : await tx.user.create({ data: { name: nama, username: nik, nrp: nik, passwordHash: await bcrypt.hash(nik, 12), role: UserRole.KARYAWAN, accessKeys: aksesDasar, email: emailDipakai ? null : email, phoneNumber: nomorDipakai ? null : noTelepon, jabatan, isActive: statusKerja !== StatusKerja.RESIGN } });
        const deptName = dept(at(r, 'DEPT', 'DEPARTEMEN', 'DEPT.'))!;
        const payload = { nik, nama, gender: gender(at(r, 'GENDER')), departemenId: map.get(deptName)!, jabatan, email, noTelepon, statusKerja, akunId: akun.id, ...(expired ? { tanggalMcuExpired: expired, tanggalMcuBerikutnya: kurangBulan(expired, BULAN_REMINDER_SEBELUM_EXPIRED) } : {}) };
        if (expired) expiredUpdated++;
        await tx.karyawan.create({ data: payload });
        inserted++;
      }
      return { inserted, updated, unchanged, skipped, notFound, expiredUpdated, totalRows: data.length, departments: punyaKolomDepartemen ? names : [], mode: punyaKolomDepartemen ? 'MASTER' : 'EXPIRED_PERMIT_ONLY' };
    }, { maxWait: 30000, timeout: 600000 });
    return result;
  }

  // ==================================================
  // DEPARTEMEN
  // ==================================================

  /**
   * Master departemen + daftar akun Admin Dept-nya. Admin Dept ditentukan
   * dari kolom Departemen pada akun (Manajemen Akun), bukan dari master ini.
   */
  async daftarDepartemen() {
    const [daftar, adminDept, akunPic] = await Promise.all([
      this.prisma.departemen.findMany({
        include: { _count: { select: { karyawan: true } } },
        orderBy: { namaDepartemen: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { role: UserRole.ADMIN_DEPT, isActive: true, departemen: { not: null } },
        select: { id: true, name: true, email: true, departemen: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { isActive: true, accessKeys: { has: 'HC_MCU' } },
        select: { id: true, name: true, email: true, role: true, jabatan: true, accessKeys: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    return daftar.map((item) => ({
      ...item,
      adminDept: adminDept
        .filter((akun) => akun.departemen?.trim().toLowerCase() === item.namaDepartemen.trim().toLowerCase())
        .map(({ id, name, email }) => ({ id, name, email })),
      picMcu: akunPic
        .filter((akun) => akun.accessKeys.includes(MCU_PIC_KEY(item.id)))
        .map(({ id, name, email, role, jabatan }) => ({ id, name, email, role, jabatan })),
    }));
  }

  async daftarKandidatPicMcu() {
    const akun = await this.prisma.user.findMany({
      where: { isActive: true, role: { in: ROLE_PIC_MCU } },
      select: {
        id: true,
        name: true,
        nrp: true,
        departemen: true,
        jabatan: true,
        role: true,
        accessKeys: true,
        profilKaryawan: { select: { departemen: { select: { namaDepartemen: true } } } },
      },
      orderBy: [{ departemen: 'asc' }, { name: 'asc' }],
    });
    return akun.map(({ profilKaryawan, ...item }) => ({
      ...item,
      // Departemen profil karyawan lebih spesifik daripada label akun umum
      // (mis. akun tersimpan sebagai HCGA, tetapi profilnya Engineering).
      departemen: profilKaryawan?.departemen.namaDepartemen ?? item.departemen,
    }));
  }

  async ubahPicMcu(departemenId: number, akunIds: number[]) {
    const departemen = await this.cariDepartemen(departemenId);
    const ids = [...new Set(akunIds.map(Number))];
    const akunTerpilih = ids.length
      ? await this.prisma.user.findMany({
          where: { id: { in: ids }, isActive: true, role: { in: ROLE_PIC_MCU } },
          select: {
            id: true,
            accessKeys: true,
            departemen: true,
            profilKaryawan: { select: { departemen: { select: { namaDepartemen: true } } } },
          },
        })
      : [];
    if (akunTerpilih.length !== ids.length) {
      throw new BadRequestException('PIC harus akun aktif karyawan atau Group Leader yang tersedia');
    }
    const kunciDeptTujuan = kunciDepartemenMcu(departemen.namaDepartemen);
    if (akunTerpilih.some((akun) => kunciDepartemenMcu(akun.profilKaryawan?.departemen.namaDepartemen ?? akun.departemen) !== kunciDeptTujuan)) {
      throw new BadRequestException(`PIC yang dipilih harus berasal dari departemen ${departemen.namaDepartemen}`);
    }

    const kunci = MCU_PIC_KEY(departemen.id);
    const terpasang = await this.prisma.user.findMany({
      where: { accessKeys: { has: kunci } },
      select: { id: true, accessKeys: true },
    });
    const mapPilihan = new Map(akunTerpilih.map((akun) => [akun.id, akun]));
    await this.prisma.$transaction([
      ...terpasang
        .filter((akun) => !mapPilihan.has(akun.id))
        .map((akun) => this.prisma.user.update({
          where: { id: akun.id },
          data: { accessKeys: akun.accessKeys.filter((key) => key !== kunci) },
        })),
      ...akunTerpilih
        .filter((akun) => !akun.accessKeys.includes(kunci))
        .map((akun) => this.prisma.user.update({
          where: { id: akun.id },
          data: { accessKeys: [...new Set([...akun.accessKeys, 'HC_MCU', kunci])] },
        })),
    ]);
    return { departemenId: departemen.id, picMcu: await this.prisma.user.findMany({
      where: { isActive: true, accessKeys: { has: kunci } },
      select: { id: true, name: true, nrp: true, departemen: true, jabatan: true, role: true },
      orderBy: { name: 'asc' },
    }) };
  }

  async buatDepartemen(dto: BuatDepartemenDto) {
    const nama = dto.namaDepartemen.trim();

    const duplikat = await this.prisma.departemen.findUnique({
      where: { namaDepartemen: nama },
    });

    if (duplikat) {
      throw new BadRequestException('Nama departemen sudah terdaftar');
    }

    return this.prisma.departemen.create({
      data: {
        namaDepartemen: nama,
        adminAkunId: dto.adminAkunId ?? null,
        aktif: dto.aktif ?? true,
      },
    });
  }

  async ubahDepartemen(id: number, dto: UbahDepartemenDto) {
    const sebelumnya = await this.cariDepartemen(id);
    const namaBaru = dto.namaDepartemen?.trim();

    return this.prisma.$transaction(async (tx) => {
      const diperbarui = await tx.departemen.update({
        where: { id },
        data: {
          ...(namaBaru !== undefined ? { namaDepartemen: namaBaru } : {}),
          ...(dto.adminAkunId !== undefined
            ? { adminAkunId: dto.adminAkunId }
            : {}),
          ...(dto.aktif !== undefined ? { aktif: dto.aktif } : {}),
        },
      });

      if (namaBaru && namaBaru !== sebelumnya.namaDepartemen) {
        await tx.user.updateMany({
          where: { departemen: sebelumnya.namaDepartemen },
          data: { departemen: namaBaru },
        });
      }

      return diperbarui;
    });
  }

  async hapusDepartemen(id: number) {
    const departemen = await this.prisma.departemen.findUnique({
      where: { id },
      include: { _count: { select: { karyawan: true } } },
    });

    if (!departemen) {
      throw new NotFoundException('Departemen tidak ditemukan');
    }

    if (departemen._count.karyawan > 0) {
      throw new BadRequestException(
        'Departemen masih memiliki karyawan dan tidak dapat dihapus',
      );
    }

    await this.prisma.departemen.delete({ where: { id } });

    return { message: 'Departemen berhasil dihapus' };
  }

  private async cariDepartemen(id: number) {
    const departemen = await this.prisma.departemen.findUnique({
      where: { id },
    });

    if (!departemen) {
      throw new NotFoundException('Departemen tidak ditemukan');
    }

    return departemen;
  }

  // ==================================================
  // KARYAWAN
  // ==================================================

  /**
   * `halaman` opsional: kalau tidak dikirim, kembalikan array biasa (dipakai
   * halaman Data Karyawan & Reminder MCU yang butuh SELURUH baris untuk
   * menghitung jumlah jatuh tempo & filter di sisi client). Kalau `halaman`
   * dikirim, kembalikan bentuk { data, total, halaman, ukuranHalaman }
   * (dipakai halaman Database Karyawan yang murni menampilkan daftar).
   */
  async daftarKaryawan(filter: {
    departemenId?: number | { in: number[] };
    /** Dipaksa untuk akun yang hanya boleh melihat dirinya sendiri. */
    karyawanId?: number;
    statusKerja?: StatusKerja;
    cari?: string;
    halaman?: number;
    ukuranHalaman?: number;
    /** Urutkan dari MCU yang paling dekat/sudah lewat expired (yang kosong di akhir). */
    urutExpired?: boolean;
    /**
     * 'expired' = sudah lewat; '1' | '2' | '3' = expired dalam N bulan ke depan (kumulatif);
     * 'merah' | 'kuning' | 'biru' | 'aman' | 'kosong' = tingkat warna eksklusif
     * (sama dengan warna baris tabel & ringkasan per departemen).
     */
    masaMcu?: string;
  }) {
    const acuan = hariIni();
    const bulanMasa = Number(filter.masaMcu);
    const saringMasa =
      filter.masaMcu === 'expired'
        ? { tanggalMcuExpired: { lt: acuan } }
        : filter.masaMcu && filter.masaMcu in RENTANG_TINGKAT
          ? RENTANG_TINGKAT[filter.masaMcu as keyof typeof RENTANG_TINGKAT](acuan)
          : bulanMasa >= 1 && bulanMasa <= 12
            ? { tanggalMcuExpired: { gte: acuan, lte: tambahBulan(acuan, bulanMasa) } }
            : {};
    const where = {
      ...saringMasa,
      ...(filter.departemenId !== undefined ? { departemenId: filter.departemenId } : {}),
      ...(filter.karyawanId !== undefined ? { id: filter.karyawanId } : {}),
      ...(filter.statusKerja
        ? { statusKerja: filter.statusKerja }
        : { statusKerja: { not: StatusKerja.RESIGN } }),
      ...(filter.cari
        ? {
            OR: [
              { nama: { contains: filter.cari, mode: 'insensitive' as const } },
              { nik: { contains: filter.cari, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.KaryawanOrderByWithRelationInput[] = filter.urutExpired
      ? [{ tanggalMcuExpired: { sort: 'asc', nulls: 'last' } }, { nama: 'asc' }]
      : [{ departemenId: 'asc' }, { nama: 'asc' }];

    if (filter.halaman) {
      const param = paramHalaman(filter.halaman, filter.ukuranHalaman);
      const [daftar, total] = await Promise.all([
        this.prisma.karyawan.findMany({
          where,
          include: KARYAWAN_INCLUDE,
          orderBy,
          skip: param.skip,
          take: param.take,
        }),
        this.prisma.karyawan.count({ where }),
      ]);

      return hasilHalaman(
        daftar.map((karyawan) => this.lengkapiStatusMcu(karyawan)),
        total,
        param,
      );
    }

    const daftar = await this.prisma.karyawan.findMany({
      where,
      include: KARYAWAN_INCLUDE,
      orderBy,
    });

    return daftar.map((karyawan) => this.lengkapiStatusMcu(karyawan));
  }

  /**
   * Ringkasan masa berlaku MCU karyawan AKTIF per departemen: expired, merah
   * (<=1 bulan), kuning (<=2), biru (<=3), aman (>3 bulan), kosong (belum ada data).
   * `departemenId` berisi lingkup akun (Admin Dept hanya departemennya).
   */
  async ringkasanMasaMcu(departemenId?: { in: number[] }) {
    const acuan = hariIni();
    const batas1 = tambahBulan(acuan, 1);
    const batas2 = tambahBulan(acuan, 2);
    const batas3 = tambahBulan(acuan, 3);
    const [daftarDept, karyawan] = await Promise.all([
      this.prisma.departemen.findMany({
        where: departemenId ? { id: departemenId } : { aktif: true },
        select: { id: true, namaDepartemen: true },
        orderBy: { namaDepartemen: 'asc' },
      }),
      this.prisma.karyawan.findMany({
        where: { statusKerja: StatusKerja.AKTIF, ...(departemenId ? { departemenId } : {}) },
        select: { departemenId: true, tanggalMcuExpired: true },
      }),
    ]);

    const baris = new Map(
      daftarDept.map((item) => [
        item.id,
        {
          departemenId: item.id,
          namaDepartemen: item.namaDepartemen,
          total: 0,
          expired: 0,
          merah: 0,
          kuning: 0,
          biru: 0,
          aman: 0,
          kosong: 0,
        },
      ]),
    );

    for (const item of karyawan) {
      const r = baris.get(item.departemenId);
      if (!r) continue;
      r.total += 1;
      const exp = item.tanggalMcuExpired;
      if (!exp) r.kosong += 1;
      else if (exp < acuan) r.expired += 1;
      else if (exp <= batas1) r.merah += 1;
      else if (exp <= batas2) r.kuning += 1;
      else if (exp <= batas3) r.biru += 1;
      else r.aman += 1;
    }

    return [...baris.values()];
  }

  async detailKaryawan(id: number) {
    const karyawan = await this.prisma.karyawan.findUnique({
      where: { id },
      include: KARYAWAN_INCLUDE,
    });

    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    return this.lengkapiStatusMcu(karyawan);
  }

  /** Cek nomor telepon karyawan terdaftar WhatsApp atau tidak lewat Fonnte /validate. */
  async cekStatusWa(id: number) {
    const karyawan = await this.prisma.karyawan.findUnique({ where: { id } });

    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    if (!karyawan.noTelepon?.trim()) {
      throw new BadRequestException('Karyawan ini belum punya nomor telepon');
    }

    // Tidak bisa dipastikan (nomor salah format, device Fonnte bermasalah, dll)
    // dianggap tidak terdaftar — supaya hasilnya selalu tegas: ada WA atau tidak.
    const terdaftar = (await this.whatsapp.validasiTerdaftar(karyawan.noTelepon)) ?? false;

    return this.prisma.karyawan.update({
      where: { id },
      data: { waTerdaftar: terdaftar, waDicekPada: new Date() },
      select: { id: true, waTerdaftar: true, waDicekPada: true },
    });
  }

  async buatKaryawan(dto: BuatKaryawanDto) {
    await this.cariDepartemen(dto.departemenId);

    const nik = dto.nik.trim();

    const duplikat = await this.prisma.karyawan.findUnique({ where: { nik } });

    if (duplikat) {
      throw new BadRequestException(`NIK ${nik} sudah terdaftar`);
    }

    const tanggalMcuExpired = dto.tanggalMcuExpired
      ? tanggalSaja(dto.tanggalMcuExpired)
      : null;

    // Setiap karyawan baru langsung memiliki akun portal dengan akses dasar
    // MCU dan Deklarasi Dinas. NIK dipakai sebagai username sekaligus
    // password awal agar akun dapat langsung dipakai dan kemudian diganti.
    const aksesDasar = sanitizeAccessKeys(['HC_MCU', 'HC_DEKLARASI']);
    let akunId = dto.akunId ?? null;
    const userModel = (this.prisma as PrismaService & { user?: PrismaService['user'] }).user;
    if (!akunId && userModel) {
      const akunLama = await userModel.findFirst({
        where: { OR: [{ nrp: nik }, { username: nik }] },
        select: { id: true, accessKeys: true },
      });
      if (akunLama) {
        akunId = akunLama.id;
        await userModel.update({
          where: { id: akunLama.id },
          data: { accessKeys: sanitizeAccessKeys([...akunLama.accessKeys, ...aksesDasar]) },
        });
      } else {
        const passwordHash = await bcrypt.hash(nik, 12);
        const akunBaru = await userModel.create({
          data: {
            name: dto.nama.trim(),
            username: nik,
            nrp: nik,
            passwordHash,
            role: UserRole.KARYAWAN,
            accessKeys: aksesDasar,
            email: dto.email?.trim() || null,
            phoneNumber: dto.noTelepon?.trim() || null,
            jabatan: dto.jabatan?.trim() || null,
          },
          select: { id: true },
        });
        akunId = akunBaru.id;
      }
    }

    return this.prisma.karyawan.create({
      data: {
        nik,
        nama: dto.nama.trim(),
        gender: dto.gender ?? null,
        departemenId: dto.departemenId,
        jabatan: dto.jabatan?.trim() || null,
        email: dto.email?.trim() || null,
        noTelepon: dto.noTelepon?.trim() || null,
        tanggalLahir: dto.tanggalLahir ? tanggalSaja(dto.tanggalLahir) : null,
        tanggalMcuTerakhir: dto.tanggalMcuTerakhir
          ? tanggalSaja(dto.tanggalMcuTerakhir)
          : null,
        tanggalMcuExpired,
        tanggalMcuBerikutnya: tanggalMcuExpired
          ? kurangBulan(tanggalMcuExpired, BULAN_REMINDER_SEBELUM_EXPIRED)
          : null,
        statusKerja: dto.statusKerja ?? StatusKerja.AKTIF,
        statusKesehatanDirumahkan: dto.statusKesehatanDirumahkan ?? null,
        akunId,
      },
      include: KARYAWAN_INCLUDE,
    });
  }

  async ubahKaryawan(id: number, dto: UbahKaryawanDto) {
    const karyawan = await this.prisma.karyawan.findUnique({ where: { id } });

    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    if (dto.departemenId !== undefined) {
      await this.cariDepartemen(dto.departemenId);
    }

    if (dto.nik !== undefined && dto.nik.trim() !== karyawan.nik) {
      const duplikat = await this.prisma.karyawan.findUnique({
        where: { nik: dto.nik.trim() },
      });

      if (duplikat) {
        throw new BadRequestException(`NIK ${dto.nik} sudah terdaftar`);
      }
    }

    const tanggalMcuExpired =
      dto.tanggalMcuExpired !== undefined
        ? dto.tanggalMcuExpired
          ? tanggalSaja(dto.tanggalMcuExpired)
          : null
        : undefined;

    const hasil = await this.prisma.karyawan.update({
      where: { id },
      data: {
        ...(dto.nik !== undefined ? { nik: dto.nik.trim() } : {}),
        ...(dto.nama !== undefined ? { nama: dto.nama.trim() } : {}),
        ...(dto.gender !== undefined ? { gender: dto.gender } : {}),
        ...(dto.departemenId !== undefined
          ? { departemenId: dto.departemenId }
          : {}),
        ...(dto.jabatan !== undefined
          ? { jabatan: dto.jabatan?.trim() || null }
          : {}),
        ...(dto.email !== undefined
          ? { email: dto.email?.trim() || null }
          : {}),
        ...(dto.noTelepon !== undefined
          ? { noTelepon: dto.noTelepon?.trim() || null }
          : {}),
        ...(dto.tanggalLahir !== undefined
          ? {
              tanggalLahir: dto.tanggalLahir
                ? tanggalSaja(dto.tanggalLahir)
                : null,
            }
          : {}),
        ...(dto.tanggalMcuTerakhir !== undefined
          ? {
              tanggalMcuTerakhir: dto.tanggalMcuTerakhir
                ? tanggalSaja(dto.tanggalMcuTerakhir)
                : null,
            }
          : {}),
        ...(tanggalMcuExpired !== undefined
          ? {
              tanggalMcuExpired,
              tanggalMcuBerikutnya: tanggalMcuExpired
                ? kurangBulan(tanggalMcuExpired, BULAN_REMINDER_SEBELUM_EXPIRED)
                : null,
            }
          : {}),
        ...(dto.statusKerja !== undefined
          ? { statusKerja: dto.statusKerja }
          : {}),
        ...(dto.statusKesehatanDirumahkan !== undefined
          ? { statusKesehatanDirumahkan: dto.statusKesehatanDirumahkan }
          : {}),
        ...(dto.akunId !== undefined ? { akunId: dto.akunId } : {}),
      },
      include: KARYAWAN_INCLUDE,
    });

    if (dto.statusKerja !== undefined && karyawan.akunId) {
      await this.sinkronkanStatusAkun(karyawan.akunId, dto.statusKerja);
    }
    return hasil;
  }

  async ubahExpiredPermit(id: number, tanggalExpired: string) {
    const karyawan = await this.prisma.karyawan.findUnique({ where: { id } });
    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    const tanggalMcuExpired = tanggalSaja(tanggalExpired);
    return this.prisma.karyawan.update({
      where: { id },
      data: {
        tanggalMcuExpired,
        tanggalMcuBerikutnya: kurangBulan(
          tanggalMcuExpired,
          BULAN_REMINDER_SEBELUM_EXPIRED,
        ),
      },
      include: KARYAWAN_INCLUDE,
    });
  }

  async hapusKaryawan(id: number) {
    const karyawan = await this.prisma.karyawan.findUnique({
      where: { id },
    });

    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    if (karyawan.statusKerja !== StatusKerja.RESIGN) {
      await this.prisma.karyawan.update({
        where: { id },
        data: { statusKerja: StatusKerja.RESIGN, statusKesehatanDirumahkan: null },
      });
    }
    if (karyawan.akunId) {
      await this.sinkronkanStatusAkun(karyawan.akunId, StatusKerja.RESIGN);
    }

    return { message: 'Karyawan dihapus dari daftar aktif; riwayat MCU tetap tersimpan' };
  }

  /**
   * Alur karyawan dirumahkan (Bagian 4.11):
   * FIT dari sakit (tahap 1) -> MCU lengkap -> FIT MCU (tahap 2) -> aktif.
   */
  async ubahStatusKerja(id: number, dto: UbahStatusKerjaDto) {
    const karyawan = await this.prisma.karyawan.findUnique({ where: { id } });

    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    if (
      dto.statusKerja === StatusKerja.DIRUMAHKAN &&
      !dto.statusKesehatanDirumahkan
    ) {
      throw new BadRequestException(
        'Status kesehatan wajib diisi untuk karyawan dirumahkan',
      );
    }

    if (
      dto.statusKerja === StatusKerja.AKTIF &&
      karyawan.statusKerja === StatusKerja.DIRUMAHKAN &&
      karyawan.statusKesehatanDirumahkan !== StatusKesehatanDirumahkan.FIT_SAKIT
    ) {
      throw new BadRequestException(
        'Karyawan dirumahkan harus FIT dari sakit (tahap 1) sebelum diaktifkan kembali',
      );
    }

    const hasil = await this.prisma.karyawan.update({
      where: { id },
      data: {
        statusKerja: dto.statusKerja,
        statusKesehatanDirumahkan:
          dto.statusKerja === StatusKerja.DIRUMAHKAN
            ? (dto.statusKesehatanDirumahkan ?? null)
            : null,
      },
      include: KARYAWAN_INCLUDE,
    });
    if (karyawan.akunId) {
      await this.sinkronkanStatusAkun(karyawan.akunId, dto.statusKerja);
    }
    return hasil;
  }

  private async sinkronkanStatusAkun(akunId: number, statusKerja: StatusKerja) {
    await this.prisma.user.update({
      where: { id: akunId },
      data: { isActive: statusKerja !== StatusKerja.RESIGN },
    });
  }

  // ==================================================
  // REMINDER H-3 BULAN (Bagian 4.1)
  // ==================================================

  /**
   * Karyawan yang sudah menyentuh tanggal_mcu_berikutnya dan belum punya
   * jadwal MCU berjalan. Karyawan dirumahkan/resign dikecualikan.
   */
  async karyawanJatuhTempo(hariKeDepan = 0) {
    const batas = tambahBulan(hariIni(), 0);
    batas.setUTCDate(batas.getUTCDate() + hariKeDepan);

    const daftar = await this.prisma.karyawan.findMany({
      where: {
        statusKerja: StatusKerja.AKTIF,
        tanggalMcuBerikutnya: { not: null, lte: batas },
        jadwalMcu: {
          none: {
            statusPendaftaran: { in: ['DRAFT', 'TERKUNCI'] },
          },
        },
      },
      include: KARYAWAN_INCLUDE,
      orderBy: { tanggalMcuBerikutnya: 'asc' },
    });

    return daftar.map((karyawan) => this.lengkapiStatusMcu(karyawan));
  }

  /**
   * Kirim reminder ke Admin Dept masing-masing karyawan, tembusan HC.
   * Dijalankan manual dari halaman HC atau oleh penjadwal harian.
   */
  async jalankanReminderJatuhTempo() {
    const daftar = await this.karyawanJatuhTempo();

    if (!daftar.length) {
      return { dikirim: 0, karyawan: 0 };
    }

    let dikirim = 0;

    for (const karyawan of daftar) {
      const judul = `Reminder MCU periodik: ${karyawan.nama}`;
      const pesan =
        `MCU ${karyawan.nama} (NIK ${karyawan.nik}, ${karyawan.departemen.namaDepartemen}) ` +
        `akan expired pada ${formatTanggalIndonesia(karyawan.tanggalMcuExpired)}. ` +
        'Mohon Admin Dept menentukan tanggal pelaksanaan MCU dan klinik tujuan.';

      // Reminder WA cukup sekali per 7 hari per karyawan (hemat kuota Fonnte).
      const sudahDiingatkan = await this.prisma.logNotifikasiMcu.findFirst({
        where: {
          tipe: TipeNotifikasiMcu.REMINDER_H3_BULAN,
          refTabel: 'karyawan',
          refId: karyawan.id,
          createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        },
        select: { id: true },
      });

      if (sudahDiingatkan) {
        continue;
      }

      // In-app: karyawan bersangkutan dan Admin Dept/PIC departemennya.
      // WA hanya ke karyawan, bukan ke Admin Dept/PIC.
      const target = [
        ...(karyawan.akunId ? [{ penerimaId: karyawan.akunId, penerimaEmail: null }] : []),
        ...(await this.notifikasi.penerimaAdminDept(karyawan.departemen.namaDepartemen)),
      ].filter((item) => item.penerimaId);

      const payload = target.flatMap((item) =>
        this.notifikasi.duaKanal({
          tipe: TipeNotifikasiMcu.REMINDER_H3_BULAN,
          refTabel: 'karyawan',
          refId: karyawan.id,
          judul,
          pesan,
          penerimaId: item.penerimaId,
          penerimaEmail: item.penerimaEmail,
        }),
      );

      await this.notifikasi.kirimBanyak(payload);
      dikirim += payload.length;

    }

    return { dikirim, karyawan: daftar.length };
  }

  // ==================================================
  // REMINDER SUSULAN SISA 1 BULAN (lebih mendesak, WA ke karyawan)
  // ==================================================

  /**
   * Karyawan yang MCU-nya tinggal <= 1 bulan lagi expired dan masih
   * belum juga terjadwal (H-3 bulan sudah lewat tanpa tindak lanjut).
   */
  async karyawanSisaSatuBulan() {
    const batas = tambahBulan(hariIni(), BULAN_REMINDER_KEDUA_SEBELUM_EXPIRED);

    const daftar = await this.prisma.karyawan.findMany({
      where: {
        statusKerja: StatusKerja.AKTIF,
        tanggalMcuExpired: { not: null, lte: batas },
        jadwalMcu: {
          none: {
            statusPendaftaran: { in: ['DRAFT', 'TERKUNCI'] },
          },
        },
      },
      include: KARYAWAN_INCLUDE,
      orderBy: { tanggalMcuExpired: 'asc' },
    });

    return daftar.map((karyawan) => this.lengkapiStatusMcu(karyawan));
  }

  /**
   * Reminder WA susulan langsung ke karyawan (bukan Admin Dept) — nadanya
   * lebih mendesak karena H-3 bulan sudah lewat tapi belum ada jadwal.
   * Dijalankan oleh penjadwal harian.
   */
  async jalankanReminderSisaSatuBulan() {
    const daftar = await this.karyawanSisaSatuBulan();
    return { dikirim: 0, karyawan: daftar.length };
  }

  /**
   * Set masa berlaku MCU baru setelah karyawan dinyatakan FIT,
   * sekaligus menghitung ulang pemicu siklus berikutnya.
   */
  async perbaruiMasaBerlaku(
    karyawanId: number,
    tanggalMcu: Date,
    tx?: Prisma.TransactionClient,
  ) {
    const klien = tx ?? this.prisma;
    const expired = tambahBulan(tanggalMcu, BULAN_MASA_BERLAKU_MCU);

    return klien.karyawan.update({
      where: { id: karyawanId },
      data: {
        tanggalMcuTerakhir: tanggalSaja(tanggalMcu),
        tanggalMcuExpired: expired,
        tanggalMcuBerikutnya: kurangBulan(
          expired,
          BULAN_REMINDER_SEBELUM_EXPIRED,
        ),
      },
    });
  }

  /** Tambahkan penanda jatuh tempo agar tabel di web mudah dibaca. */
  private lengkapiStatusMcu<
    T extends {
      tanggalMcuExpired: Date | null;
      tanggalMcuBerikutnya: Date | null;
      statusKerja: StatusKerja;
    },
  >(karyawan: T) {
    const acuan = hariIni();

    const sisaHariExpired = karyawan.tanggalMcuExpired
      ? selisihHari(acuan, karyawan.tanggalMcuExpired)
      : null;

    const sisaHariReminder = karyawan.tanggalMcuBerikutnya
      ? selisihHari(acuan, karyawan.tanggalMcuBerikutnya)
      : null;

    return {
      ...karyawan,
      sisaHariExpired,
      sisaHariReminder,
      sudahJatuhTempo:
        karyawan.statusKerja === StatusKerja.AKTIF &&
        sisaHariReminder !== null &&
        sisaHariReminder <= 0,
      mcuKedaluwarsa: sisaHariExpired !== null && sisaHariExpired < 0,
    };
  }
}
