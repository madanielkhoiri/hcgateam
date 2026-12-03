// ==================================================
// FILE: backend/src/mcu/common/tolak-akun-klinik.guard.ts
// FUNGSI: Menolak akun Klinik pada endpoint MCU yang berisi data karyawan
//         lintas klinik (akun Klinik hanya boleh melihat karyawan yang
//         dijadwalkan di kliniknya lewat menu Hasil MCU & Follow Up).
// ==================================================

import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';

@Injectable()
export class TolakAkunKlinikGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<{ user?: { role?: UserRole } }>();

    if (request.user?.role === UserRole.KLINIK) {
      throw new ForbiddenException(
        'Akun Klinik hanya dapat melihat karyawan yang dijadwalkan di kliniknya',
      );
    }

    return true;
  }
}
