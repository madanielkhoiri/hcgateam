import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  StatusApprovalWorkOrder,
  UserRole,
  WorkOrderPic,
  WorkOrderPriority,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { hasilHalaman, paramHalaman } from '../common/pagination.util';
import { CreateWorkOrderDto } from './dto/create-work-order.dto';
import { UpdateWorkOrderDto } from './dto/update-work-order.dto';
import { TolakWorkOrderDto } from './dto/tolak-work-order.dto';
import { DocumentNumberService } from './document-number.service';
import { WebPushService } from '../web-push/web-push.service';

type AktorWorkOrder = {
  id: number;
  role: UserRole;
};

const PENYETUJU_INCLUDE = {
  creator: {
    select: {
      id: true,
      name: true,
      username: true,
    },
  },
  handover: true,
  disetujuiGlOleh: { select: { id: true, name: true } },
  disetujuiShOleh: { select: { id: true, name: true } },
  disetujuiPjoOleh: { select: { id: true, name: true } },
} satisfies Prisma.WorkOrderInclude;

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documentNumber: DocumentNumberService,
    @Optional() private readonly webPush?: WebPushService,
  ) {}

  private isAdmin(aktor: AktorWorkOrder): boolean {
    return aktor.role === UserRole.ADMIN || aktor.role === UserRole.SUPER_ADMIN;
  }

  /** Approval Work Order berakhir di Section Head; PJO tidak menjadi tahap approval. */
  private bolehSetujuiTahap(
    aktor: AktorWorkOrder,
    statusApproval: StatusApprovalWorkOrder,
  ): boolean {
    if (this.isAdmin(aktor)) {
      return true;
    }

    if (statusApproval === StatusApprovalWorkOrder.MENUNGGU_GL) {
      return aktor.role === UserRole.GRUP_LEADER || aktor.role === UserRole.GRUP_LEADER_GA;
    }

    if (statusApproval === StatusApprovalWorkOrder.MENUNGGU_SH) {
      return aktor.role === UserRole.SECTION_HEAD;
    }

    return false;
  }

  private wajibBolehSetujuiTahap(
    aktor: AktorWorkOrder,
    statusApproval: StatusApprovalWorkOrder,
  ): void {
    if (!this.bolehSetujuiTahap(aktor, statusApproval)) {
      const tahap =
        statusApproval === StatusApprovalWorkOrder.MENUNGGU_GL
          ? 'GL'
          : statusApproval === StatusApprovalWorkOrder.MENUNGGU_SH
            ? 'Section Head (SH)'
            : 'PJO';

      throw new ForbiddenException(
        `Hanya ${tahap} yang dapat memproses Work Order pada tahap ini`,
      );
    }
  }

  /** ON_PROGRESS/CLOSE hanya boleh setelah lolos approval GL -> SH. OPEN selalu bebas. */
  private wajibStatusApprovalUntukStatus(
    status: WorkOrderStatus,
    statusApproval: StatusApprovalWorkOrder,
  ): void {
    if (
      (status === WorkOrderStatus.ON_PROGRESS ||
        status === WorkOrderStatus.CLOSE) &&
      statusApproval !== StatusApprovalWorkOrder.DISETUJUI
    ) {
      throw new BadRequestException(
        'Work Order belum disetujui GL/SH, tidak bisa diubah ke status ini',
      );
    }
  }

  /** Admin dapat menetapkan status langsung; approval GL dan SH dicatat atas nama Admin. */
  private dataApprovalAdmin(
    adminId: number,
    statusApproval: StatusApprovalWorkOrder = StatusApprovalWorkOrder.DISETUJUI,
    current?: {
      disetujuiGlOlehId?: number | null;
      disetujuiShOlehId?: number | null;
    },
  ) {
    const now = new Date();
    if (statusApproval === StatusApprovalWorkOrder.MENUNGGU_GL) {
      return {
        statusApproval,
        alasanTolakApproval: null,
        disetujuiGlOlehId: null,
        disetujuiGlPada: null,
        disetujuiShOlehId: null,
        disetujuiShPada: null,
      };
    }
    if (statusApproval === StatusApprovalWorkOrder.MENUNGGU_SH) {
      return {
        statusApproval,
        alasanTolakApproval: null,
        disetujuiGlOlehId: current?.disetujuiGlOlehId ?? adminId,
        disetujuiGlPada: current?.disetujuiGlOlehId ? undefined : now,
        disetujuiShOlehId: null,
        disetujuiShPada: null,
      };
    }
    return {
      statusApproval: StatusApprovalWorkOrder.DISETUJUI,
      alasanTolakApproval: null,
      ...(current?.disetujuiGlOlehId ? {} : { disetujuiGlOlehId: adminId, disetujuiGlPada: now }),
      ...(current?.disetujuiShOlehId ? {} : { disetujuiShOlehId: adminId, disetujuiShPada: now }),
    };
  }

  private validasiTahapApprovalAdmin(status?: StatusApprovalWorkOrder): void {
    if (
      status !== undefined &&
      status !== StatusApprovalWorkOrder.MENUNGGU_GL &&
      status !== StatusApprovalWorkOrder.MENUNGGU_SH &&
      status !== StatusApprovalWorkOrder.DISETUJUI
    ) {
      throw new BadRequestException('Admin hanya dapat memilih Waiting Approval GL, Waiting Approval SH, atau Disetujui');
    }
  }

  private parseDate(value: string): Date {
    return new Date(`${value}T00:00:00.000Z`);
  }

  private calculateDuration(requestedAt: Date, closedAt: Date): number {
    const start = new Date(requestedAt);
    const end = new Date(closedAt);

    start.setUTCHours(0, 0, 0, 0);
    end.setUTCHours(0, 0, 0, 0);

    const difference = end.getTime() - start.getTime();

    // Durasi WO dihitung inklusif: tanggal dibuat dan tanggal ditutup sama
    // tetap tercatat sebagai 1 hari, bukan 0.
    return Math.max(1, Math.floor(difference / (1000 * 60 * 60 * 24)) + 1);
  }

  private async createAutomaticHandover(
    tx: Prisma.TransactionClient,
    workOrderId: number,
    createdBy: number,
  ) {
    const existing = await tx.handover.findUnique({
      where: {
        workOrderId,
      },
    });

    if (existing) {
      return existing;
    }

    const workOrder = await tx.workOrder.findUnique({
      where: {
        id: workOrderId,
      },
    });

    if (!workOrder) {
      throw new NotFoundException('Work Order tidak ditemukan');
    }

    const handoverDate = workOrder.closedAt ?? new Date();

    const nextNumber = await this.documentNumber.nextHandoverNumber(
      tx,
      handoverDate,
    );

    return tx.handover.create({
      data: {
        stpNumber: nextNumber.documentNumber,
        sequenceNumber: nextNumber.sequenceNumber,
        workOrderId: workOrder.id,
        handoverDate,
        receiverName: workOrder.userDepartmentName,
        receiverPosition: workOrder.position ?? null,
        receiverDepartment: workOrder.department,
        location: workOrder.location ?? workOrder.department,
        handoverNote: 'Serah terima otomatis dari Work Order status CLOSE.',
        documentationPaths: [],
        autoCreated: true,
        createdBy,
      },
      include: {
        workOrder: true,
        creator: {
          select: {
            id: true,
            name: true,
            username: true,
          },
        },
      },
    });
  }

  async getDashboard(monthValue: number | null, year: number) {
    if (!Number.isInteger(year) || year < 2000 || year > 2200) {
      throw new BadRequestException('Tahun dashboard tidak valid');
    }

    if (
      monthValue !== null &&
      (!Number.isInteger(monthValue) || monthValue < 1 || monthValue > 12)
    ) {
      throw new BadRequestException('Bulan dashboard tidak valid');
    }

    const periodStart =
      monthValue === null
        ? new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0))
        : new Date(Date.UTC(year, monthValue - 1, 1, 0, 0, 0, 0));

    const periodEnd =
      monthValue === null
        ? new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0, 0))
        : new Date(Date.UTC(year, monthValue, 1, 0, 0, 0, 0));

    const workOrders = await this.prisma.workOrder.findMany({
      where: {
        requestedAt: {
          gte: periodStart,
          lt: periodEnd,
        },
      },
      select: {
        id: true,
        requestedAt: true,
        status: true,
      },
      orderBy: {
        requestedAt: 'asc',
      },
    });

    const summary = {
      total: workOrders.length,
      open: 0,
      onProgress: 0,
      close: 0,
      closingRate: 0,
    };

    type DashboardPoint = {
      key: string;
      label: string;
      total: number;
      open: number;
      onProgress: number;
      close: number;
      closingRate: number;
    };

    const chartMap = new Map<string, DashboardPoint>();

    if (monthValue === null) {
      const monthNames = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'Mei',
        'Jun',
        'Jul',
        'Agu',
        'Sep',
        'Okt',
        'Nov',
        'Des',
      ];

      for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
        const key = String(monthIndex + 1).padStart(2, '0');

        chartMap.set(key, {
          key,
          label: monthNames[monthIndex],
          total: 0,
          open: 0,
          onProgress: 0,
          close: 0,
          closingRate: 0,
        });
      }
    }

    for (const workOrder of workOrders) {
      const requestedAt = workOrder.requestedAt;

      const key =
        monthValue === null
          ? String(requestedAt.getUTCMonth() + 1).padStart(2, '0')
          : requestedAt.toISOString().slice(0, 10);

      const label =
        monthValue === null
          ? key
          : requestedAt.toLocaleDateString('id-ID', {
              day: '2-digit',
              month: '2-digit',
              timeZone: 'UTC',
            });

      const current = chartMap.get(key) ?? {
        key,
        label,
        total: 0,
        open: 0,
        onProgress: 0,
        close: 0,
        closingRate: 0,
      };

      current.total += 1;

      if (workOrder.status === WorkOrderStatus.OPEN) {
        current.open += 1;
        summary.open += 1;
      }

      if (workOrder.status === WorkOrderStatus.ON_PROGRESS) {
        current.onProgress += 1;
        summary.onProgress += 1;
      }

      if (workOrder.status === WorkOrderStatus.CLOSE) {
        current.close += 1;
        summary.close += 1;
      }

      current.closingRate =
        current.total > 0
          ? Number(((current.close / current.total) * 100).toFixed(1))
          : 0;

      chartMap.set(key, current);
    }

    summary.closingRate =
      summary.total > 0
        ? Number(((summary.close / summary.total) * 100).toFixed(1))
        : 0;

    const chart = Array.from(chartMap.values())
      .sort((first, second) => first.key.localeCompare(second.key))
      .map((point) => ({
        label:
          monthValue === null
            ? [
                'Jan',
                'Feb',
                'Mar',
                'Apr',
                'Mei',
                'Jun',
                'Jul',
                'Agu',
                'Sep',
                'Okt',
                'Nov',
                'Des',
              ][Number(point.key) - 1]
            : point.label,
        total: point.total,
        open: point.open,
        onProgress: point.onProgress,
        close: point.close,
        closingRate: point.closingRate,
      }));

    return {
      filter: {
        month: monthValue,
        year,
        mode: monthValue === null ? 'ALL_MONTHS' : 'MONTH',
      },
      summary,
      chart,
    };
  }
  async findAll(filter: {
    createdBy?: number;
    /** Admin Dept: WO milik departemennya ATAU yang ia buat sendiri. */
    lingkupDepartemen?: { departemen: string; userId: number };
    cari?: string;
    status?: WorkOrderStatus;
    priority?: WorkOrderPriority;
    /** GA_INFRAS / GA_ELECTRIC; nilai lain diabaikan. */
    pic?: string;
    bulan?: number;
    tahun?: number;
    halaman?: string;
    ukuranHalaman?: string;
  } = {}) {
    // Pencarian & filter bulan/tahun dipindah ke sini (dulu di frontend,
    // cuma memfilter baris yang sudah termuat) supaya tetap benar walau
    // daftarnya dipaginate.
    const tahunEfektif = filter.tahun ?? (filter.bulan ? new Date().getUTCFullYear() : undefined);
    const rentangTanggal = tahunEfektif
      ? {
          gte: new Date(Date.UTC(tahunEfektif, filter.bulan ? filter.bulan - 1 : 0, 1)),
          lt: filter.bulan
            ? new Date(Date.UTC(tahunEfektif, filter.bulan, 1))
            : new Date(Date.UTC(tahunEfektif + 1, 0, 1)),
        }
      : undefined;

    const kata = filter.cari?.trim();
    // Hanya kolom teks yang dicari dengan "contains". PIC bertipe enum
    // (GA_INFRAS / GA_ELECTRIC) — mencarinya dengan contains membuat query
    // ditolak database (Internal server error), jadi dicocokkan terpisah.
    const kolomCari = [
      'workOrderNumber',
      'workOrderName',
      'department',
      'description',
      'userDepartmentName',
    ] as const;
    const kataKecil = kata?.toLowerCase() ?? '';
    const picCocok = kata
      ? (Object.values(WorkOrderPic) as WorkOrderPic[]).filter((pic) => {
          const label = pic.toLowerCase().replace(/_/g, ' ');
          return label.includes(kataKecil) || pic.toLowerCase().includes(kataKecil);
        })
      : [];

    const where = {
      ...(filter.createdBy ? { createdBy: filter.createdBy } : {}),
      ...(filter.lingkupDepartemen
        ? {
            AND: [
              {
                OR: [
                  { department: { equals: filter.lingkupDepartemen.departemen, mode: 'insensitive' as const } },
                  { createdBy: filter.lingkupDepartemen.userId },
                ],
              },
            ],
          }
        : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.priority ? { priority: filter.priority } : {}),
      ...(filter.pic && (Object.values(WorkOrderPic) as string[]).includes(filter.pic)
        ? { pic: filter.pic as WorkOrderPic }
        : {}),
      ...(rentangTanggal ? { requestedAt: rentangTanggal } : {}),
      ...(kata
        ? {
            OR: [
              ...kolomCari.map((kolom) => ({
                [kolom]: { contains: kata, mode: 'insensitive' as const },
              })),
              ...(picCocok.length ? [{ pic: { in: picCocok } }] : []),
            ],
          }
        : {}),
    };
    const param = paramHalaman(filter.halaman, filter.ukuranHalaman);

    // Urutan: WO urgent (P1 yang BELUM Close) selalu di atas; sisanya (P2 atau yang
    // sudah Close) menyusul berdasarkan tanggal terbaru. Dipaginate lintas dua kelompok.
    const urutan = [{ requestedAt: 'desc' as const }, { id: 'desc' as const }];
    const whereUrgent = {
      AND: [
        where,
        {
          priority: WorkOrderPriority.P1,
          status: { not: WorkOrderStatus.CLOSE },
        },
      ],
    };
    const whereLain = {
      AND: [
        where,
        {
          OR: [
            { priority: WorkOrderPriority.P2 },
            { status: WorkOrderStatus.CLOSE },
          ],
        },
      ],
    };

    const [totalUrgent, totalLain] = await Promise.all([
      this.prisma.workOrder.count({ where: whereUrgent }),
      this.prisma.workOrder.count({ where: whereLain }),
    ]);

    const ambilUrgent = Math.max(0, Math.min(param.take, totalUrgent - param.skip));
    const dataUrgent =
      ambilUrgent > 0
        ? await this.prisma.workOrder.findMany({
            where: whereUrgent,
            include: PENYETUJU_INCLUDE,
            orderBy: urutan,
            skip: param.skip,
            take: ambilUrgent,
          })
        : [];

    const sisaSlot = param.take - dataUrgent.length;
    const dataLain =
      sisaSlot > 0
        ? await this.prisma.workOrder.findMany({
            where: whereLain,
            include: PENYETUJU_INCLUDE,
            orderBy: urutan,
            skip: Math.max(0, param.skip - totalUrgent),
            take: sisaSlot,
          })
        : [];

    return hasilHalaman(
      [...dataUrgent, ...dataLain],
      totalUrgent + totalLain,
      param,
    );
  }

  async findAvailableForHandover() {
    return this.prisma.workOrder.findMany({
      where: {
        status: {
          in: [WorkOrderStatus.OPEN, WorkOrderStatus.ON_PROGRESS],
        },
        handover: null,
      },
      orderBy: [
        {
          requestedAt: 'desc',
        },
        {
          id: 'desc',
        },
      ],
    });
  }

  /** Departemen akun Admin Dept (null bila bukan Admin Dept / belum diisi). */
  async departemenAdminDept(user: { id: number; role: UserRole }): Promise<string | null> {
    if (user.role !== UserRole.ADMIN_DEPT) return null;
    const akun = await this.prisma.user.findUnique({ where: { id: user.id }, select: { departemen: true } });
    return akun?.departemen?.trim() || null;
  }

  /** Admin Dept hanya boleh membuka/mengubah WO departemennya sendiri atau yang ia buat. */
  async pastikanAksesDepartemen(id: number, user: { id: number; role: UserRole }) {
    if (user.role !== UserRole.ADMIN_DEPT) return;
    const wo = await this.prisma.workOrder.findUnique({ where: { id }, select: { department: true, createdBy: true } });
    if (!wo) throw new NotFoundException('Work Order tidak ditemukan');
    if (wo.createdBy === user.id) return;
    const departemen = await this.departemenAdminDept(user);
    if (departemen && wo.department.trim().toLowerCase() === departemen.toLowerCase()) return;
    throw new ForbiddenException('Work Order ini bukan milik departemen Anda');
  }

  async findOne(id: number) {
    const workOrder = await this.prisma.workOrder.findUnique({
      where: {
        id,
      },
      include: PENYETUJU_INCLUDE,
    });

    if (!workOrder) {
      throw new NotFoundException('Work Order tidak ditemukan');
    }

    return workOrder;
  }

  async create(dto: CreateWorkOrderDto, createdBy: number, role?: UserRole) {
    const olehAdmin = role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;
    this.validasiTahapApprovalAdmin(dto.statusApproval);
    if (dto.statusApproval !== undefined && !olehAdmin) {
      throw new ForbiddenException('Hanya Admin yang dapat memilih tahap approval Work Order');
    }
    const tahapApproval = olehAdmin
      ? dto.statusApproval ?? StatusApprovalWorkOrder.DISETUJUI
      : StatusApprovalWorkOrder.MENUNGGU_GL;
    this.wajibStatusApprovalUntukStatus(
      dto.status,
      tahapApproval,
    );

    const requestedAt = this.parseDate(dto.requestedAt);

    const hasil = await this.prisma.$transaction(async (tx) => {
      const nextNumber = await this.documentNumber.nextWorkOrderNumber(
        tx,
        requestedAt,
      );

      const isClosed = dto.status === WorkOrderStatus.CLOSE;

      const closedAt = isClosed ? new Date() : null;

      const workOrder = await tx.workOrder.create({
        data: {
          workOrderNumber: nextNumber.documentNumber,
          sequenceNumber: nextNumber.sequenceNumber,
          workOrderName: dto.workOrderName.trim(),
          department: dto.department.trim(),
          position: dto.position?.trim() || null,
          pic: dto.pic,
          jobType: dto.jobType.trim(),
          userDepartmentName: dto.userDepartmentName.trim(),
          description: dto.description.trim(),
          location: dto.location?.trim() || null,
          requestedAt,
          status: dto.status,
          priority: dto.priority ?? 'P2',
          closedAt,
          closedDurationDays:
            closedAt !== null
              ? this.calculateDuration(requestedAt, closedAt)
              : null,
          imagePaths: dto.imagePaths ?? [],
          workDurationDays: dto.workDurationDays ?? null,
          createdBy,
          ...(olehAdmin ? this.dataApprovalAdmin(createdBy, tahapApproval) : {}),
        },
        include: PENYETUJU_INCLUDE,
      });

      if (isClosed) {
        await this.createAutomaticHandover(tx, workOrder.id, createdBy);
      }

      return tx.workOrder.findUnique({
        where: {
          id: workOrder.id,
        },
        include: PENYETUJU_INCLUDE,
      });
    });
    return hasil;
  }

  async update(id: number, dto: UpdateWorkOrderDto, updatedBy: number, role?: UserRole) {
    const existing = await this.findOne(id);

    const nextStatus = dto.status ?? existing.status;

    const olehAdmin = role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;
    this.validasiTahapApprovalAdmin(dto.statusApproval);
    if (dto.statusApproval !== undefined && !olehAdmin) {
      throw new ForbiddenException('Hanya Admin yang dapat memilih tahap approval Work Order');
    }
    const tahapApprovalBerikutnya = olehAdmin
      ? dto.statusApproval ?? (dto.status !== undefined ? StatusApprovalWorkOrder.DISETUJUI : existing.statusApproval)
      : existing.statusApproval;
    this.wajibStatusApprovalUntukStatus(nextStatus, tahapApprovalBerikutnya);

    const hasilUpdate = await this.prisma.$transaction(async (tx) => {
      const becomesClosed =
        existing.status !== WorkOrderStatus.CLOSE &&
        nextStatus === WorkOrderStatus.CLOSE;

      const closedAt = becomesClosed ? new Date() : existing.closedAt;

      const requestedAt = dto.requestedAt
        ? this.parseDate(dto.requestedAt)
        : existing.requestedAt;

      await tx.workOrder.update({
        where: {
          id,
        },
        data: {
          ...(dto.workOrderName !== undefined
            ? {
                workOrderName: dto.workOrderName.trim(),
              }
            : {}),
          ...(dto.department !== undefined
            ? {
                department: dto.department.trim(),
              }
            : {}),
          ...(dto.position !== undefined
            ? {
                position: dto.position.trim() || null,
              }
            : {}),
          ...(dto.pic !== undefined
            ? {
                pic: dto.pic,
              }
            : {}),
          ...(dto.jobType !== undefined
            ? {
                jobType: dto.jobType.trim(),
              }
            : {}),
          ...(dto.userDepartmentName !== undefined
            ? {
                userDepartmentName: dto.userDepartmentName.trim(),
              }
            : {}),
          ...(dto.description !== undefined
            ? {
                description: dto.description.trim(),
              }
            : {}),
          ...(dto.location !== undefined
            ? {
                location: dto.location.trim() || null,
              }
            : {}),
          ...(dto.requestedAt !== undefined
            ? {
                requestedAt,
              }
            : {}),
          ...(dto.status !== undefined
            ? {
                status: dto.status,
              }
            : {}),
          ...(dto.priority !== undefined
            ? {
                priority: dto.priority,
              }
            : {}),
          ...(dto.imagePaths !== undefined
            ? {
                imagePaths: dto.imagePaths,
              }
            : {}),
          ...(dto.workDurationDays !== undefined
            ? {
                workDurationDays: dto.workDurationDays,
              }
            : {}),
          ...(olehAdmin && dto.statusApproval !== undefined
            ? this.dataApprovalAdmin(updatedBy, dto.statusApproval, existing)
            : olehAdmin && dto.status !== undefined
              ? this.dataApprovalAdmin(updatedBy, StatusApprovalWorkOrder.DISETUJUI, existing)
              : {}),
          ...(becomesClosed
            ? {
                closedAt,
                closedDurationDays: this.calculateDuration(
                  requestedAt,
                  closedAt!,
                ),
              }
            : {}),
          // Tanggal WO diubah pada WO yang sudah Close: durasi dihitung ulang dari tanggal Close yang tersimpan (tetap beku, tidak ikut hari ini).
          ...(!becomesClosed && existing.status === WorkOrderStatus.CLOSE && nextStatus === WorkOrderStatus.CLOSE && dto.requestedAt && existing.closedAt
            ? { closedDurationDays: this.calculateDuration(requestedAt, existing.closedAt) }
            : {}),
        },
      });

      if (nextStatus === WorkOrderStatus.CLOSE) {
        await this.createAutomaticHandover(tx, id, updatedBy);
      } else {
        await tx.handover.deleteMany({
          where: {
            workOrderId: id,
          },
        });
      }

      return tx.workOrder.findUnique({
        where: {
          id,
        },
        include: PENYETUJU_INCLUDE,
      });
    });
    await this.webPush?.sendToUser(existing.createdBy, { title: 'Work Order diperbarui', body: `Status WO ${existing.workOrderNumber} sekarang ${nextStatus}.`, url: '/ga/work-orders' });
    return hasilUpdate;
  }

  /**
   * Hapus Work Order - hanya Admin / Admin HC (Super Admin). Admin boleh menghapus WO
   * apa pun, termasuk yang sudah disetujui atau sudah punya Serah Terima (Serah Terima
   * otomatis ikut terhapus). Penghapusan dicatat di log server.
   */
  async remove(id: number, actor: { id: number; role: UserRole }) {
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Hanya Admin yang dapat menghapus Work Order');
    }

    const workOrder = await this.findOne(id);

    await this.prisma.workOrder.delete({
      where: {
        id,
      },
    });

    new Logger(WorkOrdersService.name).warn(
      `Work Order ${workOrder.workOrderNumber} (id ${id}) dihapus oleh user ${actor.id} (${actor.role}); status approval: ${workOrder.statusApproval}; serah terima: ${workOrder.handover ? 'ada' : 'tidak ada'}`,
    );

    return {
      message: 'Work Order berhasil dihapus',
    };
  }

  async addImages(id: number, filenames: string[]) {
    const existing = await this.findOne(id);

    const imagePaths = Array.from(
      new Set([...(existing.imagePaths ?? []), ...filenames]),
    );

    return this.prisma.workOrder.update({
      where: {
        id,
      },
      data: {
        imagePaths,
      },
      include: PENYETUJU_INCLUDE,
    });
  }

  async removeImage(id: number, filename: string) {
    const existing = await this.findOne(id);

    const imagePaths = existing.imagePaths.filter(
      (image) => image !== filename,
    );

    return this.prisma.workOrder.update({
      where: {
        id,
      },
      data: {
        imagePaths,
      },
      include: PENYETUJU_INCLUDE,
    });
  }

  async setujui(id: number, aktor: AktorWorkOrder) {
    const workOrder = await this.findOne(id);
    this.wajibBolehSetujuiTahap(aktor, workOrder.statusApproval);

    if (workOrder.statusApproval === StatusApprovalWorkOrder.MENUNGGU_GL) {
      return this.prisma.workOrder.update({
        where: { id },
        data: {
          statusApproval: StatusApprovalWorkOrder.MENUNGGU_SH,
          disetujuiGlOlehId: aktor.id,
          disetujuiGlPada: new Date(),
        },
        include: PENYETUJU_INCLUDE,
      });
    }

    if (workOrder.statusApproval === StatusApprovalWorkOrder.MENUNGGU_SH) {
      return this.prisma.workOrder.update({
        where: { id },
        data: {
          statusApproval: StatusApprovalWorkOrder.DISETUJUI,
          disetujuiShOlehId: aktor.id,
          disetujuiShPada: new Date(),
        },
        include: PENYETUJU_INCLUDE,
      });
    }

    throw new BadRequestException('Work Order sudah diproses sebelumnya');
  }

  async tolak(id: number, dto: TolakWorkOrderDto, aktor: AktorWorkOrder) {
    const workOrder = await this.findOne(id);
    this.wajibBolehSetujuiTahap(aktor, workOrder.statusApproval);

    if (
      workOrder.statusApproval !== StatusApprovalWorkOrder.MENUNGGU_GL &&
      workOrder.statusApproval !== StatusApprovalWorkOrder.MENUNGGU_SH
    ) {
      throw new BadRequestException('Work Order sudah diproses sebelumnya');
    }

    return this.prisma.workOrder.update({
      where: { id },
      data: {
        statusApproval: StatusApprovalWorkOrder.DITOLAK,
        alasanTolakApproval: dto.alasan.trim(),
      },
      include: PENYETUJU_INCLUDE,
    });
  }
}
