import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PengaduanLayananAksesService } from './pengaduan-layanan-akses.service';

describe('PengaduanLayananAksesService', () => {
  const akses = new PengaduanLayananAksesService();

  it.each([
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.SECTION_HEAD,
  ])('mengizinkan role %s melihat rekap performa', (role) => {
    expect(() => akses.wajibBolehLihatRekap(role)).not.toThrow();
  });

  it.each([UserRole.KARYAWAN, UserRole.VENDOR, UserRole.GRUP_LEADER, UserRole.FA])(
    'menolak role %s dengan ForbiddenException',
    (role) => {
      expect(() => akses.wajibBolehLihatRekap(role)).toThrow(ForbiddenException);
    },
  );

  it.each([
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.SECTION_HEAD,
  ])('mengizinkan role %s kelola status (approve/hold/reject)', (role) => {
    expect(() => akses.wajibBolehKelolaStatus(role)).not.toThrow();
  });

  it.each([UserRole.KARYAWAN, UserRole.VENDOR])(
    'menolak role %s kelola status dengan ForbiddenException',
    (role) => {
      expect(() => akses.wajibBolehKelolaStatus(role)).toThrow(ForbiddenException);
    },
  );

  it.each([
    UserRole.GRUP_LEADER_IR,
    UserRole.GRUP_LEADER_COMBEN,
    UserRole.GRUP_LEADER_GA,
    UserRole.GRUP_LEADER_RND,
  ])('Group Leader %s tidak dapat melihat rekap atau mengubah status', (role) => {
    expect(() => akses.wajibBolehLihatRekap(role)).toThrow(ForbiddenException);
    expect(() => akses.wajibBolehKelolaStatus(role)).toThrow(ForbiddenException);
  });
});

describe('PengaduanLayananAksesService - akun klinik tidak mengisi aduan layanan', () => {
  const akses = new PengaduanLayananAksesService();

  it('menolak role KLINIK', () => {
    expect(akses.bolehMengadu(UserRole.KLINIK)).toBe(false);
    expect(() => akses.wajibBolehMengadu(UserRole.KLINIK)).toThrow(ForbiddenException);
  });

  it('karyawan & peran lain tetap boleh', () => {
    for (const role of [UserRole.KARYAWAN, UserRole.ADMIN, UserRole.SHE, UserRole.DOKTER, UserRole.KORLAP]) {
      expect(() => akses.wajibBolehMengadu(role)).not.toThrow();
    }
  });
});
