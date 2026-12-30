// ==================================================
// FILE: backend/src/users/users.service.ts
// FUNGSI: Pengelolaan data pengguna
// ==================================================

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  ACCESS_CATALOG,
  ALL_ACCESS_KEYS,
  GA_MEP_ACCESS_KEYS,
  DEFAULT_GUEST_ACCESS_KEYS,
  sanitizeAccessKeys,
} from '../access/access.constants';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserAccessDto } from './dto/update-user-access.dto';
import { UpdateUserDto } from './dto/update-user.dto';

type AdminActor = {
  id: number;
  role: UserRole;
  username?: string;
  nama?: string;
  nrp?: string;
};

const publicUserSelect = {
  id: true,
  name: true,
  username: true,
  nrp: true,
  email: true,
  phoneNumber: true,
  departemen: true,
  jabatan: true,
  role: true,
  isActive: true,
  accessKeys: true,
  vendorId: true,
  driverId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

/** Dipakai khusus JwtStrategy — sama seperti publicUserSelect + tokenValidAfter (metadata internal, tidak perlu bocor ke response API biasa). */
const authUserSelect = {
  ...publicUserSelect,
  tokenValidAfter: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  // ==================================================
  // CARI USER BERDASARKAN USERNAME / NRP / EMAIL
  // ==================================================

  async findByIdentifier(identifier: string) {
    return this.prisma.user.findFirst({
      where: {
        OR: [
          { username: identifier },
          { nrp: identifier },
          { email: identifier },
        ],
      },
    });
  }

  private assertAdmin(actor: AdminActor): void {
    const bolehKelola =
      actor.role === UserRole.ADMIN ||
      actor.role === UserRole.SUPER_ADMIN ||
      actor.role === UserRole.SECTION_HEAD;

    if (!bolehKelola) {
      throw new ForbiddenException(
        'Manajemen akun hanya dapat diakses Admin/Admin HC/Section Head',
      );
    }
  }

  /**
   * Hanya Admin, Admin HC (Super Admin), dan Section Head yang default-nya
   * akses penuh. Role lain default-nya KOSONG — HC/Section Head wajib
   * menentukan sendiri akses tiap akun lewat panel "Atur akses", supaya
   * tidak ada akun yang ke-grant akses penuh tanpa sengaja.
   */
  private defaultAccessKeys(role: UserRole): string[] {
    if (
      role === UserRole.ADMIN ||
      role === UserRole.SUPER_ADMIN ||
      role === UserRole.SECTION_HEAD ||
      role === UserRole.PJO
    ) {
      return [...ALL_ACCESS_KEYS];
    }

    if (role === UserRole.TAMU) {
      return [...DEFAULT_GUEST_ACCESS_KEYS];
    }

    const aksesKaryawan = ['HC_MCU', 'HC_DEKLARASI', 'HC_IR'];
    if (role === UserRole.GRUP_LEADER_IR) return [...aksesKaryawan];
    if (role === UserRole.GRUP_LEADER_COMBEN) {
      return [...aksesKaryawan, 'HC_COMBEN'];
    }
    if (role === UserRole.GRUP_LEADER_RND) {
      return [
        ...aksesKaryawan,
        'HC_RND',
        'HC_TUGAS_DINAS',
        'HC_ANAK_MAGANG',
        'HC_SURAT_BALASAN_MAGANG',
        'HC_SURAT_PENOLAKAN_MAGANG',
      ];
    }
    if (role === UserRole.GRUP_LEADER_GA) {
      return ALL_ACCESS_KEYS.filter(
        (key) => key === 'GA' || key.startsWith('GA_') || key === 'CIVIL' || key.startsWith('CIVIL_'),
      ).concat(aksesKaryawan);
    }

    if (role === UserRole.HELPER_GA) return ['GA_AKTIVITAS_HARIAN'];

    // Elektrik: seluruh menu GA MEP + MCU & Deklarasi Dinas sebagai karyawan.
    if (role === UserRole.ELEKTRIK) return [...GA_MEP_ACCESS_KEYS, 'HC_MCU', 'HC_DEKLARASI'];

    return [];
  }

  /**
   * Role HC tidak dipakai lagi - fungsinya sudah dipegang Admin HC
   * (SUPER_ADMIN), yang otomatis memegang seluruh peran HC di modul.
   * Akun lama yang masih HC tetap berjalan, tapi tidak bisa dibuat baru.
   */
  private tolakRoleHc(role: UserRole | undefined) {
    if (role === UserRole.HC) {
      throw new BadRequestException('Role HC sudah tidak dipakai. Gunakan role Admin HC.');
    }
  }

  private handlePrismaError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const sumber = JSON.stringify(error.meta ?? {}).toLowerCase();

      if (sumber.includes('email')) {
        throw new BadRequestException('Email sudah digunakan');
      }
      if (sumber.includes('phone_number') || sumber.includes('phonenumber')) {
        throw new BadRequestException('Nomor telepon sudah digunakan');
      }
      if (sumber.includes('nrp')) {
        throw new BadRequestException('NRP sudah digunakan');
      }
      if (sumber.includes('username')) {
        throw new BadRequestException('Username sudah digunakan');
      }

      throw new BadRequestException(
        'Data akun yang harus unik sudah digunakan oleh akun lain',
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    throw error;
  }

  async findByUsername(username: string) {
    return this.prisma.user.findUnique({ where: { username } });
  }

  async findById(id: number) {
    return this.prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }

  /** Khusus JwtStrategy — ikut ambil tokenValidAfter untuk cek validitas sesi. */
  async findByIdForAuth(id: number) {
    return this.prisma.user.findUnique({
      where: { id },
      select: authUserSelect,
    });
  }

  async findByIdWithPassword(id: number) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async findAll(actor: AdminActor, search?: string) {
    this.assertAdmin(actor);
    const keyword = search?.trim();

    return this.prisma.user.findMany({
      where: keyword
        ? {
            OR: [
              { name: { contains: keyword, mode: 'insensitive' } },
              { username: { contains: keyword, mode: 'insensitive' } },
            ],
          }
        : undefined,
      select: publicUserSelect,
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
  }

  getAccessCatalog(actor: AdminActor) {
    this.assertAdmin(actor);
    return ACCESS_CATALOG;
  }

  async findOneForAdmin(id: number, actor: AdminActor) {
    this.assertAdmin(actor);
    const user = await this.findById(id);

    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    return user;
  }

  async create(dto: CreateUserDto, actor: AdminActor) {
    this.assertAdmin(actor);
    this.tolakRoleHc(dto.role);
    await this.pastikanIdentitasUnik(dto);
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const accessKeys = sanitizeAccessKeys(
      dto.accessKeys ?? this.defaultAccessKeys(dto.role),
    );

    try {
      const user = await this.prisma.user.create({
        data: {
          name: dto.name.trim(),
          username: dto.username.trim(),
          passwordHash,
          role: dto.role,
          isActive: dto.isActive ?? true,
          accessKeys,
          nrp: dto.nrp?.trim() || null,
          email: dto.email?.trim() || null,
          phoneNumber: dto.phoneNumber?.trim() || null,
          departemen: dto.departemen?.trim() || null,
          jabatan: dto.jabatan?.trim() || null,
        },
        select: publicUserSelect,
      });

      await this.auditLog.catat({
        actorId: actor.id,
        actorUsername: actor.username,
        actorName: actor.nama,
        actorNrp: actor.nrp,
        aksi: 'USER_DIBUAT',
        entitas: 'User',
        entitasId: user.id,
        detail: { name: user.name, username: user.username, role: user.role },
      });

      return user;
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }

  async update(id: number, dto: UpdateUserDto, actor: AdminActor) {
    this.assertAdmin(actor);

    const current = await this.prisma.user.findUnique({ where: { id } });
    if (!current) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    if (id === actor.id && dto.isActive === false) {
      throw new BadRequestException(
        'Admin tidak dapat menonaktifkan akun sendiri',
      );
    }

    if (id === actor.id && dto.role && dto.role !== current.role) {
      throw new BadRequestException(
        'Admin tidak dapat mengganti role akun sendiri',
      );
    }

    if (dto.role && dto.role !== current.role) {
      this.tolakRoleHc(dto.role);
    }

    await this.pastikanIdentitasUnik(dto, id);

    const nextRole = dto.role ?? current.role;
    const passwordHash = dto.password
      ? await bcrypt.hash(dto.password, 12)
      : undefined;

    const picMcuKeys = (current.accessKeys ?? []).filter((key) => /^MCU_PIC_DEPT:[1-9]\d*$/.test(key));
    const accessKeys = dto.accessKeys
      ? sanitizeAccessKeys(dto.accessKeys)
      : dto.role && dto.role !== current.role
        ? this.defaultAccessKeys(nextRole)
        : undefined;
    if (accessKeys && picMcuKeys.length) accessKeys.push(...picMcuKeys.filter((key) => !accessKeys.includes(key)));

    // Password diganti admin atau akun dinonaktifkan -> cabut semua sesi yang
    // sedang aktif (token lama langsung ditolak di request berikutnya, tidak
    // perlu nunggu expired 8 jam sendiri).
    const perluCabutSesi =
      Boolean(passwordHash) ||
      (dto.isActive === false && current.isActive !== false);

    try {
      const user = await this.prisma.user.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.username !== undefined
            ? { username: dto.username.trim() }
            : {}),
          ...(passwordHash ? { passwordHash } : {}),
          ...(dto.role !== undefined ? { role: dto.role } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(accessKeys ? { accessKeys } : {}),
          ...(perluCabutSesi ? { tokenValidAfter: new Date() } : {}),
          ...(dto.nrp !== undefined ? { nrp: dto.nrp?.trim() || null } : {}),
          ...(dto.email !== undefined
            ? { email: dto.email?.trim() || null }
            : {}),
          ...(dto.phoneNumber !== undefined
            ? { phoneNumber: dto.phoneNumber?.trim() || null }
            : {}),
          ...(dto.departemen !== undefined
            ? { departemen: dto.departemen?.trim() || null }
            : {}),
          ...(dto.jabatan !== undefined
            ? { jabatan: dto.jabatan?.trim() || null }
            : {}),
        },
        select: publicUserSelect,
      });

      // Tidak pernah catat password (hashed sekalipun) ke audit log.
      const { password: _abaikan, ...dtoTanpaPassword } = dto;

      await this.auditLog.catat({
        actorId: actor.id,
        actorUsername: actor.username,
        actorName: actor.nama,
        actorNrp: actor.nrp,
        aksi: 'USER_DIUBAH',
        entitas: 'User',
        entitasId: id,
        detail: {
          perubahan: dtoTanpaPassword,
          passwordDiubah: Boolean(passwordHash),
          sesiIkutDicabut: perluCabutSesi,
        },
      });

      return user;
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }

  private async pastikanIdentitasUnik(
    data: {
      username?: string;
      email?: string;
      nrp?: string;
      phoneNumber?: string;
    },
    kecualiId?: number,
  ): Promise<void> {
    const username = data.username?.trim();
    const email = data.email?.trim();
    const nrp = data.nrp?.trim();
    const phoneNumber = data.phoneNumber?.trim();
    const kondisi: Prisma.UserWhereInput[] = [];

    if (username) {
      kondisi.push({ username: { equals: username, mode: 'insensitive' } });
    }
    if (email) {
      kondisi.push({ email: { equals: email, mode: 'insensitive' } });
    }
    if (nrp) kondisi.push({ nrp });
    if (phoneNumber) kondisi.push({ phoneNumber });
    if (kondisi.length === 0) return;

    const akunSama = await this.prisma.user.findFirst({
      where: {
        ...(kecualiId ? { id: { not: kecualiId } } : {}),
        OR: kondisi,
      },
      select: {
        username: true,
        email: true,
        nrp: true,
        phoneNumber: true,
      },
    });
    if (!akunSama) return;

    if (
      username &&
      akunSama.username?.toLocaleLowerCase() === username.toLocaleLowerCase()
    ) {
      throw new BadRequestException('Username sudah digunakan');
    }
    if (
      email &&
      akunSama.email?.toLocaleLowerCase() === email.toLocaleLowerCase()
    ) {
      throw new BadRequestException('Email sudah digunakan');
    }
    if (nrp && akunSama.nrp === nrp) {
      throw new BadRequestException('NRP sudah digunakan');
    }
    if (phoneNumber && akunSama.phoneNumber === phoneNumber) {
      throw new BadRequestException('Nomor telepon sudah digunakan');
    }

    throw new BadRequestException(
      'Data akun yang harus unik sudah digunakan oleh akun lain',
    );
  }

  /** Cabut paksa semua sesi (token) yang sedang aktif milik satu akun — tanpa mengubah password/status apa pun. */
  async cabutSesi(id: number, actor: AdminActor) {
    this.assertAdmin(actor);

    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    await this.prisma.user.update({
      where: { id },
      data: { tokenValidAfter: new Date() },
    });

    await this.auditLog.catat({
      actorId: actor.id,
      actorUsername: actor.username,
      actorName: actor.nama,
      actorNrp: actor.nrp,
      aksi: 'USER_SESI_DICABUT',
      entitas: 'User',
      entitasId: id,
      detail: { name: target.name, username: target.username },
    });

    return {
      message:
        'Semua sesi akun ini berhasil dicabut. Perangkat yang masih login akan otomatis diminta login ulang.',
    };
  }

  async updateAccess(id: number, dto: UpdateUserAccessDto, actor: AdminActor) {
    this.assertAdmin(actor);

    try {
      const current = await this.prisma.user.findUnique({ where: { id }, select: { accessKeys: true } });
      if (!current) throw new NotFoundException('Pengguna tidak ditemukan');
      const accessKeys = sanitizeAccessKeys(dto.accessKeys);
      accessKeys.push(...(current.accessKeys ?? []).filter((key) => /^MCU_PIC_DEPT:[1-9]\d*$/.test(key) && !accessKeys.includes(key)));
      const user = await this.prisma.user.update({
        where: { id },
        data: { accessKeys },
        select: publicUserSelect,
      });

      await this.auditLog.catat({
        actorId: actor.id,
        actorUsername: actor.username,
        actorName: actor.nama,
        actorNrp: actor.nrp,
        aksi: 'USER_AKSES_DIUBAH',
        entitas: 'User',
        entitasId: id,
        detail: { accessKeysBaru: accessKeys },
      });

      return user;
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }

  async remove(id: number, actor: AdminActor) {
    this.assertAdmin(actor);

    if (id === actor.id) {
      throw new BadRequestException('Admin tidak dapat menghapus akun sendiri');
    }

    try {
      const dihapus = await this.prisma.user.delete({ where: { id } });

      await this.auditLog.catat({
        actorId: actor.id,
        actorUsername: actor.username,
        actorName: actor.nama,
        actorNrp: actor.nrp,
        aksi: 'USER_DIHAPUS',
        entitas: 'User',
        entitasId: id,
        detail: {
          name: dihapus.name,
          username: dihapus.username,
          role: dihapus.role,
        },
      });

      return { message: 'Akun berhasil dihapus' };
    } catch (error: unknown) {
      if (this.isRelasiMenghalangiPenghapusan(error)) {
        throw new ConflictException(
          'Akun masih terhubung dengan riwayat atau data transaksi sehingga tidak dapat dihapus. Nonaktifkan akun sebagai gantinya.',
        );
      }

      this.handlePrismaError(error);
    }
  }

  private isRelasiMenghalangiPenghapusan(error: unknown): boolean {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === 'P2003' || error.code === 'P2014')
    ) {
      return true;
    }

    const pesan = error instanceof Error ? error.message : String(error ?? '');
    return /foreign key|referential integrity|violates.*constraint|required relation/i.test(pesan);
  }

  async updateProfile(
    id: number,
    data: {
      name: string;
      username: string;
      email?: string;
      phoneNumber?: string;
    },
  ) {
    const email = data.email === undefined ? undefined : data.email.trim() || null;
    const phoneNumber =
      data.phoneNumber === undefined
        ? undefined
        : data.phoneNumber.replace(/[\s-]/g, '') || null;

    await this.pastikanIdentitasUnik(
      {
        username: data.username,
        email: email ?? undefined,
        phoneNumber: phoneNumber ?? undefined,
      },
      id,
    );

    try {
      return await this.prisma.user.update({
        where: { id },
        data: {
          name: data.name.trim(),
          username: data.username.trim(),
          ...(email !== undefined ? { email } : {}),
          ...(phoneNumber !== undefined ? { phoneNumber } : {}),
        },
        select: publicUserSelect,
      });
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }

  async updatePassword(id: number, passwordHash: string) {
    try {
      await this.prisma.user.update({
        where: { id },
        data: { passwordHash },
      });

      return { message: 'Password berhasil diperbarui' };
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }
}
