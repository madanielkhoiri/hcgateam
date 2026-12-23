// ==================================================
// FILE: backend/src/mcu/common/mcu-aktor.ts
// FUNGSI: Tipe & decorator aktor yang sedang login pada modul MCU
// ==================================================

import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserRole } from '@prisma/client';

export type AktorMcu = {
  id: number;
  username: string | null;
  role: UserRole;
  accessKeys?: string[];
  mcuPicDepartemenIds?: number[];
  mcuPicOnly?: boolean;
};

export const Aktor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AktorMcu => {
    const request = context.switchToHttp().getRequest<{ user: AktorMcu }>();

    const user = request.user;
    const picDepartemen = (user.accessKeys ?? [])
      .map((key) => /^MCU_PIC_DEPT:(\d+)$/.exec(key))
      .filter((hasil): hasil is RegExpExecArray => Boolean(hasil))
      .map((hasil) => Number(hasil[1]));
    // Penugasan PIC hanya mengubah hak efektif di modul MCU; role global akun
    // dan akses ke modul lain tetap seperti semula.
    const roleAdminPortal = user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN || user.role === UserRole.SECTION_HEAD;
    const rolePicLayak = [
      UserRole.KARYAWAN,
      UserRole.ADMIN_DEPT,
      UserRole.GRUP_LEADER,
      UserRole.GRUP_LEADER_IR,
      UserRole.GRUP_LEADER_COMBEN,
      UserRole.GRUP_LEADER_GA,
      UserRole.GRUP_LEADER_RND,
      UserRole.ELEKTRIK,
    ].some((role) => role === user.role);
    if (picDepartemen.length && rolePicLayak && !roleAdminPortal) {
      return { ...user, role: UserRole.ADMIN_DEPT, mcuPicDepartemenIds: picDepartemen, mcuPicOnly: user.role !== UserRole.ADMIN_DEPT };
    }
    // Di modul MCU, Section Head dan Group Leader mengikuti alur mandiri
    // yang sama seperti Karyawan (bukan peran administratif MCU).
    if (
      user.role === UserRole.SECTION_HEAD ||
      user.role === UserRole.GRUP_LEADER ||
      user.role === UserRole.GRUP_LEADER_IR ||
      user.role === UserRole.GRUP_LEADER_GA ||
      user.role === UserRole.GRUP_LEADER_RND
    ) {
      return { ...user, role: UserRole.KARYAWAN };
    }
    if (user.role === UserRole.GRUP_LEADER_COMBEN) {
      return { ...user, role: UserRole.HC };
    }
    // Elektrik juga karyawan: memakai alur MCU karyawan.
    if (user.role === UserRole.ELEKTRIK) {
      return { ...user, role: UserRole.KARYAWAN };
    }
    return user;
  },
);
