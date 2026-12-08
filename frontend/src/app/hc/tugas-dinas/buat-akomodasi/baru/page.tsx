'use client';

// ==================================================
// FILE: frontend/src/app/hc/tugas-dinas/buat-akomodasi/baru/page.tsx
// FUNGSI: Halaman penuh Buat / Edit STD Akomodasi (?asal=<id> / ?edit=<id>).
// ==================================================

import { Suspense } from 'react';
import { StdFormAkomodasi } from '@/components/tugas-dinas/std-form-akomodasi';

export default function BuatStdAkomodasiPage() {
  return (
    <Suspense fallback={null}>
      <StdFormAkomodasi />
    </Suspense>
  );
}
