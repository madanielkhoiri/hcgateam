import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SimpanMonitoringProjectDto, TAHAPAN_PROJECT_TAMBANG, TahapanProjectTambang, UbahTahapanProjectDto } from './dto/civil-monitoring-project.dto';
import { CivilMonitoringProjectFileService } from './civil-monitoring-project-file.service';

export type AktorMonitoringProject = { id: number; nama?: string; username?: string };

@Injectable()
export class CivilMonitoringProjectService {
  constructor(private readonly prisma: PrismaService, private readonly file: CivilMonitoringProjectFileService) {}

  daftar() {
    return this.prisma.monitoringProjectTambang.findMany({
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
  }

  async detail(id: number) {
    const project = await this.prisma.monitoringProjectTambang.findUnique({ where: { id } });
    if (!project) throw new NotFoundException('Pekerjaan tidak ditemukan');
    return project;
  }

  riwayat(id: number) {
    return this.prisma.monitoringProjectTambangRiwayat.findMany({
      where: { projectId: id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async buat(aktor: AktorMonitoringProject, dto: SimpanMonitoringProjectDto) {
    const nama = dto.namaPekerjaan.trim();
    if (!nama) throw new BadRequestException('Nama pekerjaan wajib diisi');
    const actorName = this.namaAktor(aktor);
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.monitoringProjectTambang.create({
        data: {
          namaPekerjaan: nama,
          createdById: aktor.id,
          createdByName: actorName,
          updatedById: aktor.id,
          updatedByName: actorName,
        },
      });
      await tx.monitoringProjectTambangRiwayat.create({
        data: { projectId: project.id, field: 'namaPekerjaan', nilaiSebelum: null, nilaiSesudah: nama, actorId: aktor.id, actorName },
      });
      return project;
    });
  }

  async ubahNama(id: number, aktor: AktorMonitoringProject, dto: SimpanMonitoringProjectDto) {
    const lama = await this.detail(id);
    const nama = dto.namaPekerjaan.trim();
    if (!nama) throw new BadRequestException('Nama pekerjaan wajib diisi');
    if (nama === lama.namaPekerjaan) return lama;
    const actorName = this.namaAktor(aktor);
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.monitoringProjectTambang.update({
        where: { id },
        data: { namaPekerjaan: nama, updatedById: aktor.id, updatedByName: actorName },
      });
      await tx.monitoringProjectTambangRiwayat.create({
        data: { projectId: id, field: 'namaPekerjaan', nilaiSebelum: lama.namaPekerjaan, nilaiSesudah: nama, actorId: aktor.id, actorName },
      });
      return project;
    });
  }

  async ubahTahapan(id: number, aktor: AktorMonitoringProject, dto: UbahTahapanProjectDto) {
    const lama = await this.detail(id);
    const nilaiLama = Boolean(lama[dto.field as TahapanProjectTambang]);
    if (nilaiLama === dto.value) return lama;
    const actorName = this.namaAktor(aktor);
    const pasangan = dto.field === 'dokumenProject' ? 'dokumenProjectTidakBerlaku'
      : dto.field === 'dokumenProjectTidakBerlaku' ? 'dokumenProject' : null;
    const data: Record<string, boolean | number | string> = {
      [dto.field]: dto.value, updatedById: aktor.id, updatedByName: actorName,
    };
    if (pasangan && dto.value) data[pasangan] = false;
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.monitoringProjectTambang.update({
        where: { id },
        data,
      });
      await tx.monitoringProjectTambangRiwayat.create({
        data: { projectId: id, field: dto.field, nilaiSebelum: String(nilaiLama), nilaiSesudah: String(dto.value), actorId: aktor.id, actorName },
      });
      if (pasangan && dto.value && Boolean(lama[pasangan])) {
        await tx.monitoringProjectTambangRiwayat.create({
          data: { projectId: id, field: pasangan, nilaiSebelum: 'true', nilaiSesudah: 'false', actorId: aktor.id, actorName },
        });
      }
      return project;
    });
  }

  async unggahFotoTahapan(id: number, field: string, aktor: AktorMonitoringProject, foto?: Express.Multer.File) {
    if (!TAHAPAN_PROJECT_TAMBANG.includes(field as TahapanProjectTambang) || field === 'dokumenProjectTidakBerlaku') {
      throw new BadRequestException('Tahapan foto tidak valid');
    }
    const project = await this.detail(id);
    const fileUrl = this.file.simpan(foto);
    const fotoSebelumnya = (project.fotoTahapan as Record<string, Prisma.InputJsonValue> | null) ?? {};
    const daftarFoto = this.daftarFoto(fotoSebelumnya[field]);
    try {
      const updated = await this.prisma.monitoringProjectTambang.update({
        where: { id },
        data: {
          fotoTahapan: { ...fotoSebelumnya, [field]: [...daftarFoto, fileUrl] },
          updatedById: aktor.id,
          updatedByName: this.namaAktor(aktor),
        },
      });
      return updated;
    } catch (error) {
      this.file.hapus(fileUrl);
      throw error;
    }
  }

  async hapusFotoTahapan(id: number, field: string, foto: string, aktor: AktorMonitoringProject) {
    if (!TAHAPAN_PROJECT_TAMBANG.includes(field as TahapanProjectTambang) || field === 'dokumenProjectTidakBerlaku') {
      throw new BadRequestException('Tahapan foto tidak valid');
    }
    const project = await this.detail(id);
    const fotoSebelumnya = (project.fotoTahapan as Record<string, Prisma.InputJsonValue> | null) ?? {};
    const daftarFoto = this.daftarFoto(fotoSebelumnya[field]);
    if (!foto || !daftarFoto.includes(foto)) throw new NotFoundException('Foto tahapan tidak ditemukan');
    const fotoBaru = daftarFoto.filter((path) => path !== foto);
    const updated = await this.prisma.monitoringProjectTambang.update({
      where: { id },
      data: {
        fotoTahapan: { ...fotoSebelumnya, [field]: fotoBaru },
        updatedById: aktor.id,
        updatedByName: this.namaAktor(aktor),
      },
    });
    this.file.hapus(foto);
    return updated;
  }

  private daftarFoto(value: unknown): string[] {
    if (typeof value === 'string' && value) return [value];
    if (!Array.isArray(value)) return [];
    return value.filter((path): path is string => typeof path === 'string' && Boolean(path));
  }

  async hapus(id: number) {
    await this.detail(id);
    await this.prisma.monitoringProjectTambang.delete({ where: { id } });
    return { message: 'Pekerjaan berhasil dihapus' };
  }

  private namaAktor(aktor: AktorMonitoringProject) {
    return aktor.nama?.trim() || aktor.username?.trim() || `User #${aktor.id}`;
  }
}
