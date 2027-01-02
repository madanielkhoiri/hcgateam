// ==================================================
// FILE: backend/src/aktivitas/aktivitas.service.ts
// FUNGSI: Rekap aktivitas terbaru lintas modul untuk panel beranda.
// Khusus Admin/Admin HC/Admin Comben/Section Head.
// ==================================================

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type JenisAktivitas =
  | 'POSTINGAN_POSTER'
  | 'POSTINGAN_VIDEO'
  | 'DOKUMEN_IR'
  | 'IR_COURSE'
  | 'AUDIT';

@Injectable()
export class AktivitasService {
  constructor(private readonly prisma: PrismaService) {}

  async terbaru(limit = 8) {
    const pilihUploader = {
      select: { id: true, name: true, nrp: true },
    } as const;

    const auditModel = this.prisma.auditLog as PrismaService['auditLog'] | undefined;
    const [postingan, dokumen, video, audit] = await Promise.all([
      this.prisma.postingan.findMany({
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { uploadedBy: pilihUploader },
      }),
      this.prisma.dokumenIr.findMany({
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { uploadedBy: pilihUploader },
      }),
      this.prisma.irCourseVideo.findMany({
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { uploadedBy: pilihUploader },
      }),
      auditModel?.findMany
        ? auditModel.findMany({
            take: limit,
            where: {
              entitas: { notIn: ['auth', 'Auth', 'AUTH', 'postingan', 'ir/dokumen', 'ir/course'] },
              NOT: [
                { aksi: { contains: '_GAGAL' } },
                { aksi: { startsWith: 'LOGIN' } },
              ],
            },
            orderBy: { createdAt: 'desc' },
            select: {
              actorId: true,
              actorName: true,
              actorUsername: true,
              actorNrp: true,
              aksi: true,
              entitas: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const gabungan = [
      ...postingan.map((item) => ({
        judul: item.judul,
        jenis: (item.tipe === 'VIDEO'
          ? 'POSTINGAN_VIDEO'
          : 'POSTINGAN_POSTER') as JenisAktivitas,
        uploadedBy: item.uploadedBy,
        createdAt: item.createdAt,
      })),
      ...dokumen.map((item) => ({
        judul: item.judul,
        jenis: 'DOKUMEN_IR' as JenisAktivitas,
        uploadedBy: item.uploadedBy,
        createdAt: item.createdAt,
      })),
      ...video.map((item) => ({
        judul: item.judul,
        jenis: 'IR_COURSE' as JenisAktivitas,
        uploadedBy: item.uploadedBy,
        createdAt: item.createdAt,
      })),
      ...audit.map((item) => ({
        judul: '',
        jenis: 'AUDIT' as JenisAktivitas,
        uploadedBy: {
          id: item.actorId ?? 0,
          name: item.actorName || item.actorUsername || 'Sistem',
          nrp: item.actorNrp,
        },
        aksi: item.aksi,
        entitas: item.entitas,
        createdAt: item.createdAt,
      })),
    ];

    return gabungan
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }
}
