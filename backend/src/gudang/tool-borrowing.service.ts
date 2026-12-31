import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ToolAssetStatus,
  ToolOwner,
  ToolReturnCondition,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { GudangAksesService } from './gudang-akses.service';
import {
  TOOL_INSPECTION_TEMPLATES,
  resolveInspectionKey,
  templateByKey,
} from './tool-inspection-templates';

type Actor = { id: number; role: UserRole; nama?: string; nrp?: string | null; username?: string | null };

/** Akses dasar akun Helper GA (cermin aksesOtomatisRole). */
const AKSES_HELPER_GA = ['GA_AKTIVITAS_HARIAN'];

type EmployeeQr = {
  type: 'HCGA_TOOL_EMPLOYEE';
  nrp: string;
  name: string;
};

/** Identitas peminjam/pengembali: scan QR atau isi NRP manual. */
type IdentityInput = { qrData?: string; nrp?: string };

type InspectionInput = {
  location?: string;
  items?: Array<{ condition?: string; hazardCode?: string; note?: string }>;
  notes?: string;
};

const KODE_BAHAYA = ['H', 'S', 'M'] as const;

@Injectable()
export class ToolBorrowingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: GudangAksesService,
  ) {}

  private isHelper(actor: Actor) {
    return actor.role === UserRole.HELPER_GA;
  }

  /** Petugas (Gudang/Elektrik/GL GA/SH/Admin) atau Helper GA untuk dirinya sendiri. */
  private authorize(actor: Actor) {
    if (this.isHelper(actor)) return;
    this.access.wajibGudang(actor.role);
  }

  /** Helper GA selalu meminjam/mengembalikan atas nama dirinya: NRP dari akun login. */
  private async helperEmployee(actor: Actor) {
    const nrp = String(actor.nrp || actor.username || '').trim();
    const employee = nrp ? await this.prisma.toolBorrowEmployee.findUnique({ where: { nrp } }) : null;
    if (!employee || !employee.isActive) {
      throw new BadRequestException(
        `NRP akun Anda (${nrp || '-'}) belum terdaftar aktif di Database Karyawan & QR Peminjaman Alat. Hubungi Admin.`,
      );
    }
    return employee;
  }

  /** Buat akun login Helper GA (username & password awal = NRP) bila NRP belum punya akun. */
  private async buatAkunHelper(nrp: string, name: string) {
    const ada = await this.prisma.user.findFirst({
      where: { OR: [{ nrp }, { username: nrp }] },
      select: { id: true, role: true },
    });
    if (ada) return { status: 'SUDAH_ADA' as const, role: ada.role };
    await this.prisma.user.create({
      data: {
        name,
        username: nrp,
        nrp,
        passwordHash: await bcrypt.hash(nrp, 12),
        role: UserRole.HELPER_GA,
        accessKeys: AKSES_HELPER_GA,
        isActive: true,
      },
    });
    return { status: 'DIBUAT' as const, role: UserRole.HELPER_GA };
  }

  /** Database Karyawan & QR, Master Alat, dan Riwayat/hasil inspeksi hanya untuk Admin. */
  private authorizeManager(actor: Actor) {
    this.authorize(actor);
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Menu ini hanya dapat dikelola Admin');
    }
  }

  private owner(value: string): ToolOwner {
    const normalized = String(value || '').trim().toUpperCase();
    if (normalized !== ToolOwner.GA && normalized !== ToolOwner.ELECTRIC) {
      throw new BadRequestException('Pemilik alat harus GA atau ELECTRIC');
    }
    return normalized as ToolOwner;
  }

  private inspectionType(value?: string | null): string | null {
    const key = String(value || '').trim().toUpperCase();
    if (!key) return null;
    if (!templateByKey(key)) throw new BadRequestException('Jenis inspeksi alat tidak dikenal');
    return key;
  }

  private qrPayload(nrp: string, name: string): string {
    return JSON.stringify({ type: 'HCGA_TOOL_EMPLOYEE', nrp, name });
  }

  private parseQr(raw: string): EmployeeQr {
    try {
      const parsed = JSON.parse(raw) as Partial<EmployeeQr>;
      if (
        parsed.type !== 'HCGA_TOOL_EMPLOYEE' ||
        !String(parsed.nrp || '').trim() ||
        !String(parsed.name || '').trim()
      ) {
        throw new Error('invalid');
      }
      return {
        type: 'HCGA_TOOL_EMPLOYEE',
        nrp: String(parsed.nrp).trim(),
        name: String(parsed.name).trim().toUpperCase(),
      };
    } catch {
      throw new BadRequestException('QR bukan QR karyawan Peminjaman Alat yang valid');
    }
  }

  private async employeeFromQr(raw: string) {
    const qr = this.parseQr(raw);
    const employee = await this.prisma.toolBorrowEmployee.findUnique({
      where: { nrp: qr.nrp },
    });
    if (!employee || !employee.isActive) {
      throw new BadRequestException('Karyawan pada QR tidak terdaftar atau sudah tidak aktif');
    }
    if (employee.name.trim().toUpperCase() !== qr.name) {
      throw new BadRequestException('Nama dan NRP pada QR tidak cocok dengan database');
    }
    return employee;
  }

  private async employeeFromNrp(raw: string) {
    const nrp = String(raw || '').trim();
    if (!nrp) throw new BadRequestException('NRP wajib diisi');
    const employee = await this.prisma.toolBorrowEmployee.findUnique({ where: { nrp } });
    if (!employee || !employee.isActive) {
      throw new BadRequestException(`NRP ${nrp} tidak terdaftar di Database Karyawan & QR atau sudah tidak aktif`);
    }
    return employee;
  }

  /** Scan QR diutamakan; bila tidak ada QR dipakai NRP manual. */
  private async identity(input: IdentityInput) {
    if (String(input.qrData || '').trim()) {
      return { employee: await this.employeeFromQr(String(input.qrData)), method: 'SCAN' as const };
    }
    if (String(input.nrp || '').trim()) {
      return { employee: await this.employeeFromNrp(String(input.nrp)), method: 'MANUAL' as const };
    }
    throw new BadRequestException('Scan QR atau isi NRP terlebih dahulu');
  }

  async listEmployees(actor: Actor) {
    this.authorizeManager(actor);
    const rows = await this.prisma.toolBorrowEmployee.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    const nrps = rows.map((row) => row.nrp);
    const akun = nrps.length
      ? await this.prisma.user.findMany({
          where: { OR: [{ nrp: { in: nrps } }, { username: { in: nrps } }] },
          select: { nrp: true, username: true, role: true, isActive: true },
        })
      : [];
    const akunDari = (nrp: string) => akun.find((item) => item.nrp === nrp) ?? akun.find((item) => item.username === nrp);
    return rows.map((row) => {
      const a = akunDari(row.nrp);
      return {
        ...row,
        qrPayload: this.qrPayload(row.nrp, row.name),
        account: a ? { role: a.role, isActive: a.isActive } : null,
      };
    });
  }

  /** Cari nama dari NRP (untuk input manual). Boleh dipakai petugas Gudang. */
  async lookupEmployee(actor: Actor, nrp: string) {
    this.authorize(actor);
    const employee = await this.employeeFromNrp(nrp);
    return { nrp: employee.nrp, name: employee.name };
  }

  async createEmployee(actor: Actor, body: { nrp?: string; name?: string }) {
    this.authorizeManager(actor);
    const nrp = String(body.nrp || '').trim();
    const name = String(body.name || '').trim().toUpperCase();
    if (!nrp || !name) throw new BadRequestException('NRP dan nama wajib diisi');
    const exists = await this.prisma.toolBorrowEmployee.findUnique({ where: { nrp } });
    if (exists) throw new ConflictException('NRP sudah terdaftar');
    const row = await this.prisma.toolBorrowEmployee.create({ data: { nrp, name } });
    const akun = await this.buatAkunHelper(nrp, name);
    return { ...row, qrPayload: this.qrPayload(row.nrp, row.name), accountStatus: akun.status, accountRole: akun.role };
  }

  /**
   * Edit karyawan (Admin): nama dan status aktif. NRP tidak bisa diubah karena
   * menjadi username akun login; NRP salah ketik -> hapus lalu daftarkan ulang.
   * Nama berubah = isi QR berubah, jadi QR lama harus dicetak ulang.
   */
  async updateEmployee(actor: Actor, id: number, body: { name?: string; isActive?: boolean }) {
    this.authorizeManager(actor);
    const employee = await this.prisma.toolBorrowEmployee.findUnique({ where: { id } });
    if (!employee) throw new NotFoundException('Karyawan tidak ditemukan');
    const data: Prisma.ToolBorrowEmployeeUpdateInput = {};
    if (body.name !== undefined) {
      const name = String(body.name || '').trim().toUpperCase();
      if (!name) throw new BadRequestException('Nama wajib diisi');
      data.name = name;
    }
    if (body.isActive !== undefined) {
      if (body.isActive === false) {
        const aktif = await this.prisma.toolLoan.count({ where: { borrowerId: id, returnedAt: null } });
        if (aktif > 0) {
          throw new BadRequestException(`Karyawan masih meminjam ${aktif} alat. Kembalikan dulu sebelum dinonaktifkan.`);
        }
      }
      data.isActive = Boolean(body.isActive);
    }
    const row = await this.prisma.toolBorrowEmployee.update({ where: { id }, data });
    return {
      ...row,
      qrPayload: this.qrPayload(row.nrp, row.name),
      qrBerubah: row.name !== employee.name,
    };
  }

  /**
   * Hapus karyawan (Admin). Karyawan yang punya riwayat pinjam tidak bisa
   * dihapus (riwayat harus tetap utuh) - nonaktifkan saja. Akun login tidak ikut dihapus.
   */
  async deleteEmployee(actor: Actor, id: number) {
    this.authorizeManager(actor);
    const employee = await this.prisma.toolBorrowEmployee.findUnique({
      where: { id },
      include: { _count: { select: { borrowings: true, returns: true } } },
    });
    if (!employee) throw new NotFoundException('Karyawan tidak ditemukan');
    if (employee._count.borrowings + employee._count.returns > 0) {
      throw new BadRequestException(
        'Karyawan ini punya riwayat peminjaman sehingga tidak bisa dihapus. Gunakan Nonaktifkan agar tidak bisa meminjam lagi.',
      );
    }
    await this.prisma.toolBorrowEmployee.delete({ where: { id } });
    return {
      message: `${employee.nrp} - ${employee.name} dihapus. Akun loginnya (bila ada) tetap ada dan bisa dinonaktifkan di Manajemen Akun.`,
    };
  }

  /** Buat akun Helper GA untuk karyawan yang terdaftar sebelum fitur akun ada. */
  async createEmployeeAccount(actor: Actor, id: number) {
    this.authorizeManager(actor);
    const employee = await this.prisma.toolBorrowEmployee.findUnique({ where: { id } });
    if (!employee) throw new NotFoundException('Karyawan tidak ditemukan');
    const akun = await this.buatAkunHelper(employee.nrp, employee.name);
    if (akun.status === 'SUDAH_ADA') {
      throw new ConflictException(`NRP ${employee.nrp} sudah punya akun login (role ${akun.role}). Ubah role-nya di Manajemen Akun bila perlu.`);
    }
    return { accountStatus: akun.status, accountRole: akun.role };
  }

  /** Alat yang sedang dipinjam Helper GA yang login (menu Pengembalian). */
  async myLoans(actor: Actor) {
    this.authorize(actor);
    const nrp = String(actor.nrp || actor.username || '').trim();
    const employee = nrp ? await this.prisma.toolBorrowEmployee.findUnique({ where: { nrp } }) : null;
    if (!employee) return [];
    return this.prisma.toolLoan.findMany({
      where: { borrowerId: employee.id, returnedAt: null },
      include: { tool: true, borrower: true },
      orderBy: { borrowedAt: 'asc' },
    });
  }

  async employeeQrSvg(actor: Actor, id: number) {
    this.authorizeManager(actor);
    const employee = await this.prisma.toolBorrowEmployee.findUnique({ where: { id } });
    if (!employee) throw new NotFoundException('Karyawan tidak ditemukan');
    return QRCode.toString(this.qrPayload(employee.nrp, employee.name), {
      type: 'svg',
      margin: 1,
      width: 480,
      errorCorrectionLevel: 'M',
    });
  }

  inspectionTemplates(actor: Actor) {
    this.authorize(actor);
    return TOOL_INSPECTION_TEMPLATES;
  }

  async listTools(actor: Actor, owner?: string) {
    this.authorize(actor);
    const rows = await this.prisma.toolAsset.findMany({
      where: owner ? { owner: this.owner(owner), isActive: true } : { isActive: true },
      include: {
        loans: {
          where: { returnedAt: null },
          take: 1,
          orderBy: { borrowedAt: 'desc' },
          include: { borrower: true },
        },
      },
      orderBy: [{ owner: 'asc' }, { code: 'asc' }],
    });
    return rows.map((row) => ({
      ...row,
      inspectionKey: resolveInspectionKey(row.inspectionType, row.name),
    }));
  }

  async createTool(
    actor: Actor,
    body: { owner?: string; code?: string; name?: string; inspectionType?: string },
  ) {
    this.authorizeManager(actor);
    const owner = this.owner(body.owner || '');
    const code = String(body.code || '').trim().toUpperCase();
    const name = String(body.name || '').trim().toUpperCase();
    if (!code || !name) throw new BadRequestException('Kode dan nama alat wajib diisi');
    const exists = await this.prisma.toolAsset.findUnique({
      where: { owner_code: { owner, code } },
    });
    if (exists?.isActive) throw new ConflictException('Kode alat sudah terdaftar pada tim tersebut');
    if (exists) {
      // Kode milik alat yang pernah dihapus (punya riwayat): diaktifkan kembali.
      return this.prisma.toolAsset.update({
        where: { id: exists.id },
        data: { name, inspectionType: this.inspectionType(body.inspectionType), isActive: true, status: ToolAssetStatus.AVAILABLE },
      });
    }
    return this.prisma.toolAsset.create({
      data: { owner, code, name, inspectionType: this.inspectionType(body.inspectionType) },
    });
  }

  /**
   * Edit alat (Admin). Hanya field yang dikirim yang diubah. Status hanya boleh
   * diatur ke Tersedia/Rusak/Hilang (mis. alat selesai diperbaiki); status
   * Dipinjam diatur otomatis oleh peminjaman & pengembalian.
   */
  async updateTool(
    actor: Actor,
    id: number,
    body: { owner?: string; code?: string; name?: string; inspectionType?: string | null; status?: string },
  ) {
    this.authorizeManager(actor);
    const tool = await this.prisma.toolAsset.findUnique({ where: { id } });
    if (!tool || !tool.isActive) throw new NotFoundException('Alat tidak ditemukan');
    const data: Prisma.ToolAssetUpdateInput = {};

    const owner = body.owner !== undefined ? this.owner(body.owner) : tool.owner;
    const code = body.code !== undefined ? String(body.code || '').trim().toUpperCase() : tool.code;
    if (!code) throw new BadRequestException('Kode alat wajib diisi');
    if (owner !== tool.owner || code !== tool.code) {
      const bentrok = await this.prisma.toolAsset.findUnique({ where: { owner_code: { owner, code } } });
      if (bentrok && bentrok.id !== id) {
        throw new ConflictException(
          bentrok.isActive
            ? 'Kode alat sudah terdaftar pada tim tersebut'
            : 'Kode alat ini pernah dipakai alat yang sudah dihapus (riwayatnya masih tersimpan). Gunakan kode lain.',
        );
      }
      data.owner = owner;
      data.code = code;
    }
    if (body.name !== undefined) {
      const name = String(body.name || '').trim().toUpperCase();
      if (!name) throw new BadRequestException('Nama alat wajib diisi');
      data.name = name;
    }
    if (body.inspectionType !== undefined) {
      data.inspectionType = this.inspectionType(body.inspectionType);
    }
    if (body.status !== undefined && body.status !== tool.status) {
      const status = String(body.status || '').trim().toUpperCase() as ToolAssetStatus;
      if (tool.status === ToolAssetStatus.BORROWED) {
        throw new BadRequestException('Alat sedang dipinjam. Status berubah otomatis saat alat dikembalikan.');
      }
      if (![ToolAssetStatus.AVAILABLE, ToolAssetStatus.DAMAGED, ToolAssetStatus.LOST].includes(status as never)) {
        throw new BadRequestException('Status alat harus Tersedia, Rusak, atau Hilang');
      }
      data.status = status;
    }

    const row = await this.prisma.toolAsset.update({ where: { id }, data });
    return { ...row, inspectionKey: resolveInspectionKey(row.inspectionType, row.name) };
  }

  /**
   * Hapus alat (Admin). Ditolak bila sedang dipinjam. Alat yang punya riwayat
   * peminjaman hanya dinonaktifkan agar Riwayat tetap utuh; tanpa riwayat dihapus permanen.
   */
  async deleteTool(actor: Actor, id: number) {
    this.authorizeManager(actor);
    const tool = await this.prisma.toolAsset.findUnique({
      where: { id },
      include: { _count: { select: { loans: true } } },
    });
    if (!tool || !tool.isActive) throw new NotFoundException('Alat tidak ditemukan');
    if (tool.status === ToolAssetStatus.BORROWED) {
      throw new BadRequestException('Alat sedang dipinjam. Kembalikan dulu sebelum dihapus.');
    }
    if (tool._count.loans > 0) {
      await this.prisma.toolAsset.update({ where: { id }, data: { isActive: false } });
      return {
        permanen: false,
        message: `Alat ${tool.code} - ${tool.name} dihapus dari Master Alat. Riwayat peminjamannya tetap tersimpan.`,
      };
    }
    await this.prisma.toolAsset.delete({ where: { id } });
    return { permanen: true, message: `Alat ${tool.code} - ${tool.name} dihapus.` };
  }

  /**
   * Hasil inspeksi disusun dari checklist resmi di server, jadi butir dan
   * standar tidak bisa diubah dari browser. Butir "Tidak Baik" wajib diberi
   * kode bahaya; kode H (Stop & Perbaiki Segera) membuat alat tidak boleh dipinjam.
   */
  private buildInspection(
    tool: { name: string; inspectionType: string | null },
    input: InspectionInput | undefined,
    employee: { nrp: string; name: string },
    actor: Actor,
  ) {
    const key = resolveInspectionKey(tool.inspectionType, tool.name);
    const template = templateByKey(key)!;
    const answers = Array.isArray(input?.items) ? input!.items : [];
    if (answers.length !== template.items.length) {
      throw new BadRequestException('Inspeksi alat wajib diisi lengkap sebelum meminjam');
    }

    const items = template.items.map((row, index) => {
      const answer = answers[index] || {};
      const condition = String(answer.condition || '').toUpperCase();
      if (condition !== 'BAIK' && condition !== 'TIDAK_BAIK') {
        throw new BadRequestException(`Butir ${index + 1} (${row.item}) belum dipilih Baik / Tidak Baik`);
      }
      const hazardCode = condition === 'TIDAK_BAIK' ? String(answer.hazardCode || '').toUpperCase() : null;
      if (condition === 'TIDAK_BAIK' && !KODE_BAHAYA.includes(hazardCode as (typeof KODE_BAHAYA)[number])) {
        throw new BadRequestException(`Butir ${index + 1} (${row.item}) Tidak Baik: pilih kode bahaya H, S, atau M`);
      }
      return {
        no: index + 1,
        item: row.item,
        standard: row.standard,
        condition,
        hazardCode,
        note: String(answer.note || '').trim() || null,
      };
    });

    const kritis = items.filter((item) => item.hazardCode === 'H');
    if (kritis.length) {
      throw new BadRequestException(
        `Alat tidak boleh dipinjam: ${kritis.map((item) => item.item).join(', ')} berkode bahaya H (Stop & Perbaiki Segera)`,
      );
    }

    return {
      form: 'PPA-ADRO-F-HCGA-94',
      templateKey: template.key,
      title: template.title,
      items,
      notes: String(input?.notes || '').trim() || null,
      location: template.withLocation ? String(input?.location || '').trim() || null : null,
      inspectedBy: { nrp: employee.nrp, name: employee.name },
      checkedBy: { userId: actor.id, name: actor.nama ?? null },
      inspectedAt: new Date().toISOString(),
    };
  }

  async borrow(
    actor: Actor,
    toolId: number,
    body: IdentityInput & { inspection?: InspectionInput },
  ) {
    this.authorize(actor);
    const { employee, method } = this.isHelper(actor)
      ? { employee: await this.helperEmployee(actor), method: 'AKUN' as const }
      : await this.identity(body);
    const tool = await this.prisma.toolAsset.findUnique({ where: { id: toolId } });
    if (!tool || !tool.isActive) throw new NotFoundException('Alat tidak ditemukan');
    const inspection = this.buildInspection(tool, body.inspection, employee, actor);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.toolAsset.updateMany({
        where: { id: toolId, isActive: true, status: ToolAssetStatus.AVAILABLE },
        data: { status: ToolAssetStatus.BORROWED },
      });
      if (locked.count !== 1) {
        throw new ConflictException('Alat tidak tersedia atau masih dipinjam');
      }
      const loan = await tx.toolLoan.create({
        data: {
          toolId,
          borrowerId: employee.id,
          borrowedByUserId: actor.id,
          borrowMethod: method,
          borrowInspection: inspection as Prisma.InputJsonValue,
        },
        include: { tool: true, borrower: true },
      });
      return loan;
    });
  }

  async returnTool(
    actor: Actor,
    toolId: number,
    body: IdentityInput & { condition?: string; note?: string },
  ) {
    this.authorize(actor);
    const { employee, method } = this.isHelper(actor)
      ? { employee: await this.helperEmployee(actor), method: 'AKUN' as const }
      : await this.identity(body);
    const condition = String(body.condition || '').toUpperCase();
    if (!Object.values(ToolReturnCondition).includes(condition as ToolReturnCondition)) {
      throw new BadRequestException('Kondisi harus GOOD, DAMAGED, atau LOST');
    }

    return this.prisma.$transaction(async (tx) => {
      const loan = await tx.toolLoan.findFirst({
        where: { toolId, returnedAt: null },
        include: { borrower: true, tool: true },
        orderBy: { borrowedAt: 'desc' },
      });
      if (!loan) throw new BadRequestException('Alat tidak memiliki peminjaman aktif');
      if (loan.borrowerId !== employee.id) {
        throw new BadRequestException(
          `Identitas tidak sesuai. Alat tercatat dipinjam oleh ${loan.borrower.nrp} - ${loan.borrower.name}`,
        );
      }

      const nextStatus =
        condition === ToolReturnCondition.GOOD
          ? ToolAssetStatus.AVAILABLE
          : condition === ToolReturnCondition.DAMAGED
            ? ToolAssetStatus.DAMAGED
            : ToolAssetStatus.LOST;

      await tx.toolAsset.update({ where: { id: toolId }, data: { status: nextStatus } });
      return tx.toolLoan.update({
        where: { id: loan.id },
        data: {
          returnedAt: new Date(),
          returnerId: employee.id,
          returnCondition: condition as ToolReturnCondition,
          returnNote: String(body.note || '').trim() || null,
          returnedByUserId: actor.id,
          returnMethod: method,
        },
        include: { tool: true, borrower: true, returner: true },
      });
    });
  }

  async history(actor: Actor) {
    this.authorizeManager(actor);
    return this.prisma.toolLoan.findMany({
      include: { tool: true, borrower: true, returner: true },
      orderBy: { borrowedAt: 'desc' },
      take: 500,
    });
  }

  private async refreshToolStatus(tx: Prisma.TransactionClient, toolId: number) {
    const activeLoan = await tx.toolLoan.findFirst({
      where: { toolId, returnedAt: null },
      select: { id: true },
    });
    const latest = await tx.toolLoan.findFirst({
      where: { toolId },
      orderBy: [{ borrowedAt: 'desc' }, { id: 'desc' }],
      select: { returnedAt: true, returnCondition: true },
    });
    const status = activeLoan
      ? ToolAssetStatus.BORROWED
      : !latest || latest.returnedAt
      ? latest?.returnCondition === ToolReturnCondition.DAMAGED
        ? ToolAssetStatus.DAMAGED
        : latest?.returnCondition === ToolReturnCondition.LOST
          ? ToolAssetStatus.LOST
          : ToolAssetStatus.AVAILABLE
      : ToolAssetStatus.BORROWED;
    await tx.toolAsset.update({ where: { id: toolId }, data: { status } });
  }

  async updateHistory(
    actor: Actor,
    id: number,
    body: { borrowedAt?: string; returnedAt?: string | null; returnCondition?: string | null; returnNote?: string | null },
  ) {
    this.authorizeManager(actor);
    const loan = await this.prisma.toolLoan.findUnique({ where: { id } });
    if (!loan) throw new NotFoundException('Riwayat peminjaman tidak ditemukan');

    const borrowedAt = body.borrowedAt === undefined ? loan.borrowedAt : new Date(body.borrowedAt);
    const returnedAt = body.returnedAt === undefined
      ? loan.returnedAt
      : body.returnedAt === null || body.returnedAt === ''
        ? null
        : new Date(body.returnedAt);
    if (Number.isNaN(borrowedAt.getTime()) || (returnedAt && Number.isNaN(returnedAt.getTime()))) {
      throw new BadRequestException('Tanggal peminjaman atau pengembalian tidak valid');
    }
    if (returnedAt && returnedAt <= borrowedAt) {
      throw new BadRequestException('Waktu kembali harus setelah waktu pinjam');
    }

    const conditionValue = body.returnCondition === undefined ? loan.returnCondition : body.returnCondition;
    if (conditionValue !== null && conditionValue !== undefined && !Object.values(ToolReturnCondition).includes(conditionValue as ToolReturnCondition)) {
      throw new BadRequestException('Kondisi pengembalian tidak valid');
    }
    const returnCondition = returnedAt ? conditionValue as ToolReturnCondition | null : null;
    if (returnedAt && !returnCondition) {
      throw new BadRequestException('Pilih kondisi alat saat dikembalikan');
    }

    return this.prisma.$transaction(async (tx) => {
      if (!returnedAt) {
        const loanAktifLain = await tx.toolLoan.findFirst({
          where: { toolId: loan.toolId, id: { not: id }, returnedAt: null },
          select: { id: true },
        });
        if (loanAktifLain) {
          throw new ConflictException('Alat sudah memiliki peminjaman aktif lain');
        }
      }
      const updated = await tx.toolLoan.update({
        where: { id },
        data: {
          borrowedAt,
          returnedAt,
          returnCondition,
          returnNote: returnedAt ? (body.returnNote === undefined ? loan.returnNote : String(body.returnNote || '').trim() || null) : null,
          ...(returnedAt ? {} : { returnerId: null, returnedByUserId: null, returnMethod: null }),
        },
        include: { tool: true, borrower: true, returner: true },
      });
      await this.refreshToolStatus(tx, loan.toolId);
      return updated;
    });
  }

  async deleteHistory(actor: Actor, id: number) {
    this.authorizeManager(actor);
    const loan = await this.prisma.toolLoan.findUnique({ where: { id }, select: { id: true, toolId: true } });
    if (!loan) throw new NotFoundException('Riwayat peminjaman tidak ditemukan');
    await this.prisma.$transaction(async (tx) => {
      await tx.toolLoan.delete({ where: { id } });
      await this.refreshToolStatus(tx, loan.toolId);
    });
    return { message: 'Riwayat peminjaman berhasil dihapus' };
  }
}
