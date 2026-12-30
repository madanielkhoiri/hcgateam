import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';

type KirimReminderInput = { accountIds: number[]; contactIds: number[] };

@Injectable()
export class MonitoringRkbReminderService {
  constructor(private readonly prisma: PrismaService, private readonly whatsapp: WhatsappService) {}

  async daftarAkun() {
    const users = await this.prisma.user.findMany({
      where: { isActive: true, OR: [{ phoneNumber: { not: null } }, { profilKaryawan: { is: { noTelepon: { not: null } } } }] },
      select: { id: true, name: true, nrp: true, departemen: true, jabatan: true, phoneNumber: true, profilKaryawan: { select: { noTelepon: true, gender: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return users.map(({ profilKaryawan, ...user }) => ({ ...user, phoneNumber: user.phoneNumber || profilKaryawan?.noTelepon || null, gender: profilKaryawan?.gender ?? null }));
  }

  daftarFavorit(ownerId: number) {
    return this.prisma.monitoringRkbReminderContact.findMany({
      where: { ownerId },
      orderBy: [{ nama: 'asc' }, { id: 'asc' }],
    });
  }

  async favoritkanAkun(ownerId: number, accountId: number) {
    const akun = await this.prisma.user.findFirst({
      where: { id: accountId, isActive: true, OR: [{ phoneNumber: { not: null } }, { profilKaryawan: { is: { noTelepon: { not: null } } } }] },
      select: { id: true, name: true, phoneNumber: true, profilKaryawan: { select: { noTelepon: true, gender: true } } },
    });
    const nomorAkun = akun?.phoneNumber || akun?.profilKaryawan?.noTelepon;
    if (!akun || !nomorAkun) throw new NotFoundException('Akun aktif dengan nomor WhatsApp tidak ditemukan');
    const nomorWa = this.bersihkanNomor(nomorAkun);
    const gender = akun.profilKaryawan?.gender ?? null;
    const lama = await this.prisma.monitoringRkbReminderContact.findFirst({ where: { ownerId, accountId } });
    if (lama) return lama;
    const duplikat = await this.prisma.monitoringRkbReminderContact.findFirst({ where: { ownerId, nomorWa } });
    if (duplikat) {
      return this.prisma.monitoringRkbReminderContact.update({
        where: { id: duplikat.id }, data: { accountId, nama: akun.name, nomorWa, gender },
      });
    }
    return this.prisma.monitoringRkbReminderContact.create({
      data: { ownerId, accountId: akun.id, nama: akun.name, nomorWa, gender },
    });
  }

  async tambahKontakManual(ownerId: number, nama: string, nomor: string, gender: 'LAKI_LAKI' | 'PEREMPUAN') {
    const nomorWa = this.bersihkanNomor(nomor);
    const sudahAda = await this.prisma.monitoringRkbReminderContact.findFirst({ where: { ownerId, nomorWa } });
    if (sudahAda) {
      return this.prisma.monitoringRkbReminderContact.update({
        where: { id: sudahAda.id }, data: { nama: nama.trim(), gender, accountId: null },
      });
    }
    return this.prisma.monitoringRkbReminderContact.create({
      data: { ownerId, nama: nama.trim(), nomorWa, gender },
    });
  }

  async hapusFavorit(ownerId: number, contactId: number) {
    const hasil = await this.prisma.monitoringRkbReminderContact.deleteMany({ where: { id: contactId, ownerId } });
    if (!hasil.count) throw new NotFoundException('Kontak favorit tidak ditemukan');
    return { message: 'Kontak favorit dihapus' };
  }

  async kirim(rkbId: number, ownerId: number, input: KirimReminderInput) {
    const rkb = await this.prisma.monitoringRkb.findUnique({
      where: { id: rkbId },
      include: { project: true, barang: { where: { status: { not: 'CLOSE' } }, orderBy: { urutan: 'asc' } } },
    });
    if (!rkb) throw new NotFoundException('RKB tidak ditemukan');
    if (!rkb.barang.length) throw new BadRequestException('Semua barang sudah Close. Reminder tidak dikirim.');

    const accountIds = [...new Set(input.accountIds ?? [])];
    const contactIds = [...new Set(input.contactIds ?? [])];
    const [akun, kontak] = await Promise.all([
      accountIds.length
        ? this.prisma.user.findMany({ where: { id: { in: accountIds }, isActive: true, OR: [{ phoneNumber: { not: null } }, { profilKaryawan: { is: { noTelepon: { not: null } } } }] }, select: { id: true, name: true, phoneNumber: true, profilKaryawan: { select: { noTelepon: true, gender: true } } } })
        : Promise.resolve([]),
      contactIds.length
        ? this.prisma.monitoringRkbReminderContact.findMany({ where: { id: { in: contactIds }, ownerId } })
        : Promise.resolve([]),
    ]);
    if (akun.length !== accountIds.length) throw new BadRequestException('Ada akun penerima yang tidak aktif atau tidak punya nomor WhatsApp');
    if (kontak.length !== contactIds.length) throw new BadRequestException('Ada kontak manual yang tidak ditemukan');

    const penerima = new Map<string, { nama: string; gender: 'LAKI_LAKI' | 'PEREMPUAN' | null }>();
    for (const tujuan of akun) {
      const nomorWa = tujuan.phoneNumber || tujuan.profilKaryawan?.noTelepon;
      if (nomorWa) penerima.set(this.bersihkanNomor(nomorWa), { nama: tujuan.name, gender: tujuan.profilKaryawan?.gender ?? null });
    }
    for (const tujuan of kontak) penerima.set(this.bersihkanNomor(tujuan.nomorWa), { nama: tujuan.nama, gender: tujuan.gender ?? null });
    if (!penerima.size) throw new BadRequestException('Pilih minimal satu penerima');

    const daftarBarang = rkb.barang.map((item, index) =>
      `${index + 1}. ${item.namaBarang} — ${Number(item.qty).toLocaleString('id-ID')} ${item.satuan} (${item.status === 'WAITING_APPROVAL' ? 'Menunggu Approval' : 'Open'})`,
    ).join('\n');
    const baseUrl = (process.env.FRONTEND_PUBLIC_URL || 'http://103.88.152.126:3000').replace(/\/+$/, '');
    const link = `${baseUrl}/ga/monitoring-rkb/${rkb.projectId}/rkb/${rkb.id}`;
    const pesan = [
      `🔔 *Reminder Barang RKB Belum Datang*`,
      '',
      `Nomor RKB: *${rkb.nomorRkb}*`,
      `Project: ${rkb.project.namaProject}`,
      `Pemohon: ${rkb.requestBy || 'Tidak dicantumkan'}`,
      '',
      `Barang yang masih Open (${rkb.barang.length}):`,
      daftarBarang,
      '',
      `Mohon tindak lanjut kedatangan barang.`,
      `Detail RKB: ${link}`,
    ].join('\n');

    if (!this.whatsapp.aktif) throw new ServiceUnavailableException('Gateway WhatsApp belum aktif. Reminder belum dikirim.');
    const hasil = await Promise.all([...penerima.entries()].map(async ([nomor, tujuan]) => {
      const sapaan = tujuan.gender === 'LAKI_LAKI' ? 'Bapak' : tujuan.gender === 'PEREMPUAN' ? 'Ibu' : 'Bapak/Ibu';
      return {
        nama: tujuan.nama,
        terkirim: await this.whatsapp.kirim(nomor, `Yth. ${sapaan} ${tujuan.nama},\n\n${pesan}`),
      };
    }));
    return {
      total: hasil.length,
      terkirim: hasil.filter((item) => item.terkirim).length,
      gagal: hasil.filter((item) => !item.terkirim).map(({ nama }) => nama),
      barang: rkb.barang.length,
    };
  }

  private bersihkanNomor(nomor: string) {
    const hasil = nomor.trim().replace(/[\s().-]/g, '');
    if (!/^\+?\d{9,15}$/.test(hasil)) throw new BadRequestException('Nomor WhatsApp harus berisi 9–15 digit');
    return hasil;
  }
}
