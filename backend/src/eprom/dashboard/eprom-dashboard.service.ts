// ==================================================
// FILE: backend/src/eprom/dashboard/eprom-dashboard.service.ts
// FUNGSI: Ringkasan angka + aktivitas terbaru untuk dashboard e-ProM
// ==================================================

import { Injectable } from '@nestjs/common';
import { StatusApprovalEprom, StatusTender, StatusLegalitasVendor } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EpromProgressService } from '../progress/eprom-progress.service';

const PENDING = StatusApprovalEprom.PENDING;
const APPROVED = StatusApprovalEprom.APPROVED;

export type JenisAktivitas = 'TENDER' | 'KONTRAK' | 'PERPANJANGAN' | 'DIAJUKAN' | 'DISETUJUI' | 'DITOLAK';

type AktivitasTerbaru = {
  pesan: string;
  waktu: Date;
  jenis: JenisAktivitas;
  href?: string;
};

/**
 * Dokumen project yang melalui approval. Setiap perubahan status
 * (diajukan/disetujui/ditolak) tampil di Notifikasi Terbaru dashboard.
 */
const SUMBER_APPROVAL = [
  { model: 'shopDrawing', label: 'Shop Drawing', judul: 'namaPekerjaan', area: 'engineer' },
  { model: 'materialApproval', label: 'Material Approval', judul: 'namaMaterial', area: 'engineer' },
  { model: 'metodePekerjaan', label: 'Metode Pekerjaan', judul: 'namaMetode', area: 'engineer' },
  { model: 'sertifikasiPekerjaan', label: 'Sertifikasi Pekerjaan', judul: null, area: 'engineer' },
  { model: 'peralatanList', label: 'List Peralatan', judul: null, area: 'engineer' },
  { model: 'checklistKonstruksi', label: 'Checklist Konstruksi', judul: 'namaTahap', area: 'konstruksi' },
  { model: 'iBPR', label: 'IBPR', judul: null, area: 'konstruksi' },
  { model: 'jSA', label: 'JSA', judul: 'namaPekerjaan', area: 'konstruksi' },
  { model: 'opnamePekerjaan', label: 'Opname Pekerjaan', judul: null, area: 'financial' },
  { model: 'asBuildDrawing', label: 'As Build Drawing', judul: null, area: 'closing' },
  { model: 'komisioning', label: 'Komisioning', judul: null, area: 'closing' },
  { model: 'serahTerima', label: 'Serah Terima', judul: null, area: 'closing' },
  { model: 'masaPemeliharaanChecklist', label: 'Masa Pemeliharaan', judul: null, area: 'closing' },
  { model: 'bASerahTerima', label: 'BA Serah Terima', judul: null, area: 'closing' },
] as const;

const JUMLAH_NOTIFIKASI = 12;
const AMBIL_PER_SUMBER = 6;

@Injectable()
export class EpromDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progress: EpromProgressService,
  ) {}

  async ringkasan() {
    const [
      totalProject,
      tenderAktif,
      totalKontrak,
      legalitasBelumLengkap,
      undanganAktif,
      sphFinal,
      tenderTerbaru,
      kontrakTerbaru,
    ] = await Promise.all([
      this.prisma.project.count(),
      this.prisma.tenderProcess.count({
        where: { status: { not: StatusTender.SELESAI } },
      }),
      this.prisma.kontrak.count(),
      this.prisma.vendor.count({
        where: { legalitasStatus: StatusLegalitasVendor.BELUM_LENGKAP },
      }),
      this.prisma.tenderUndangan.findMany({
        where: { tender: { status: { not: StatusTender.SELESAI } } },
        select: { tenderId: true, vendorId: true },
      }),
      this.prisma.tenderSPH.findMany({
        where: { isFinal: true, hargaPenawaran: { not: null } },
        select: { tenderId: true, vendorId: true },
      }),
      this.prisma.tenderProcess.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { namaTender: true, createdAt: true },
      }),
      this.prisma.kontrak.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { nomorKontrak: true, createdAt: true },
      }),
    ]);

    const finalSet = new Set(sphFinal.map((s) => `${s.tenderId}-${s.vendorId}`));
    const sphMenungguFinal = undanganAktif.filter(
      (u) => !finalSet.has(`${u.tenderId}-${u.vendorId}`),
    ).length;

    const daftarProject = await this.prisma.project.findMany({
      select: { id: true, namaProject: true },
      orderBy: { createdAt: 'desc' },
    });

    const trendByProject = new Map<number, Awaited<ReturnType<EpromProgressService['trendMingguan']>>>();
    const progressPerProjectMentah = await Promise.all(
      daftarProject.map(async (p) => {
        const trend = await this.progress.trendMingguan(p.id);
        trendByProject.set(p.id, trend);
        const terakhir = trend.at(-1);
        const actual = await this.progress.progresFisikProject(p.id);
        return {
          id: p.id,
          namaProject: p.namaProject,
          progressPersen: actual,
          ...(terakhir ? { plannedPersen: terakhir.planned ?? actual, deviasiPersen: terakhir.deviasi ?? 0 } : {}),
        };
      }),
    );

    const progressPerProject = progressPerProjectMentah.filter(
      (p): p is { id: number; namaProject: string; progressPersen: number; plannedPersen?: number; deviasiPersen?: number } =>
        p.progressPersen !== null,
    );

    const progressFisikRataRata =
      progressPerProject.length === 0
        ? null
        : Math.round(
            (progressPerProject.reduce((a, p) => a + p.progressPersen, 0) /
              progressPerProject.length) *
              10,
          ) / 10;

    const progressTrendMentah = await Promise.all(
      daftarProject.map(async (p) => ({
        id: p.id,
        namaProject: p.namaProject,
        data: trendByProject.get(p.id) ?? [],
      })),
    );

    const progressTrend = progressTrendMentah.filter((p) => p.data.length > 0);

    const jumlahPending = await Promise.all([
      this.prisma.shopDrawing.count({ where: { status: PENDING } }),
      this.prisma.materialApproval.count({ where: { status: PENDING } }),
      this.prisma.metodePekerjaan.count({ where: { status: PENDING } }),
      this.prisma.sertifikasiPekerjaan.count({ where: { status: PENDING } }),
      this.prisma.peralatanList.count({ where: { status: PENDING } }),
      this.prisma.checklistKonstruksi.count({ where: { status: PENDING } }),
      this.prisma.iBPR.count({ where: { status: PENDING } }),
      this.prisma.jSA.count({ where: { status: PENDING } }),
      this.prisma.opnamePekerjaan.count({ where: { status: PENDING } }),
      this.prisma.asBuildDrawing.count({ where: { status: PENDING } }),
      this.prisma.komisioning.count({ where: { status: PENDING } }),
      this.prisma.serahTerima.count({ where: { status: PENDING } }),
      this.prisma.masaPemeliharaanChecklist.count({ where: { status: PENDING } }),
      this.prisma.bASerahTerima.count({ where: { status: PENDING } }),
    ]);

    const approvalPending = jumlahPending.reduce((a, b) => a + b, 0);

    const opnameTerakhirPerProject = await Promise.all(
      daftarProject.map((p) =>
        this.prisma.opnamePekerjaan.findFirst({
          where: { projectId: p.id, status: APPROVED },
          orderBy: { createdAt: 'desc' },
          select: { progressPersen: true },
        }),
      ),
    );

    const progressKeuanganList = opnameTerakhirPerProject
      .filter((o) => o !== null)
      .map((o) => Number(o.progressPersen));

    const progressKeuanganRataRata =
      progressKeuanganList.length === 0
        ? null
        : Math.round(
            (progressKeuanganList.reduce((a, b) => a + b, 0) / progressKeuanganList.length) * 10,
          ) / 10;

    const aktivitas: AktivitasTerbaru[] = [
      ...tenderTerbaru.map((t) => ({
        pesan: `Tender baru dibuat: ${t.namaTender}`,
        waktu: t.createdAt,
        jenis: 'TENDER' as const,
        href: '/civil/project/tender',
      })),
      ...kontrakTerbaru.map((k) => ({
        pesan: `Kontrak ${k.nomorKontrak} dibuat`,
        waktu: k.createdAt,
        jenis: 'KONTRAK' as const,
        href: '/civil/project/kontrak',
      })),
      ...(await this.aktivitasApproval()),
      ...(await this.aktivitasPerpanjangan()),
    ]
      .sort((a, b) => b.waktu.getTime() - a.waktu.getTime())
      .slice(0, JUMLAH_NOTIFIKASI);

    return {
      totalProject,
      tenderAktif,
      totalKontrak,
      sphMenungguFinal,
      legalitasBelumLengkap,
      approvalPending,
      progressFisikRataRata,
      progressKeuanganRataRata,
      progressPerProject,
      progressTrend,
      aktivitasTerbaru: aktivitas,
    };
  }

  /** Dokumen terbaru tiap jenis approval: diajukan / disetujui / ditolak. */
  private async aktivitasApproval(): Promise<AktivitasTerbaru[]> {
    const hasil = await Promise.all(
      SUMBER_APPROVAL.map(async (sumber) => {
        // Semua model approval berbagi kolom status/createdAt/updatedAt/project.
        const delegate = this.prisma[sumber.model] as unknown as {
          findMany: (args: unknown) => Promise<
            { id: number; status: StatusApprovalEprom; updatedAt: Date; projectId: number; project: { namaProject: string } | null; [kolom: string]: unknown }[]
          >;
        };
        const baris = await delegate.findMany({
          orderBy: { updatedAt: 'desc' },
          take: AMBIL_PER_SUMBER,
          select: {
            id: true,
            status: true,
            updatedAt: true,
            projectId: true,
            project: { select: { namaProject: true } },
            ...(sumber.judul ? { [sumber.judul]: true } : {}),
          },
        });
        return baris.map((item): AktivitasTerbaru => {
          const judul = sumber.judul ? String(item[sumber.judul] ?? '').trim() : '';
          const keterangan = [judul, item.project?.namaProject].filter(Boolean).join(' · ');
          const aksi =
            item.status === APPROVED
              ? { kata: 'disetujui', jenis: 'DISETUJUI' as const }
              : item.status === StatusApprovalEprom.REJECTED
                ? { kata: 'ditolak', jenis: 'DITOLAK' as const }
                : { kata: 'diajukan, menunggu approval', jenis: 'DIAJUKAN' as const };
          return {
            pesan: `${sumber.label} ${aksi.kata}${keterangan ? `: ${keterangan}` : ''}`,
            waktu: item.updatedAt,
            jenis: aksi.jenis,
            href: `/civil/project/${sumber.area}/${item.projectId}`,
          };
        });
      }),
    );
    return hasil.flat();
  }

  private async aktivitasPerpanjangan(): Promise<AktivitasTerbaru[]> {
    const daftar = await this.prisma.kontrakPerpanjangan.findMany({
      orderBy: { createdAt: 'desc' },
      take: AMBIL_PER_SUMBER,
      select: { urutan: true, tanggalSelesaiBaru: true, createdAt: true, kontrak: { select: { nomorKontrak: true } } },
    });
    const format = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
    return daftar.map((p) => ({
      pesan: `Kontrak ${p.kontrak.nomorKontrak} diperpanjang (ke-${p.urutan}) s/d ${format.format(p.tanggalSelesaiBaru)}`,
      waktu: p.createdAt,
      jenis: 'PERPANJANGAN' as const,
      href: '/civil/project/kontrak',
    }));
  }
}
