'use client';

// ==================================================
// FILE: frontend/src/app/hc/tugas-dinas/buat/baru/page.tsx
// FUNGSI: Halaman penuh Buat / Edit Surat Tugas Dinas (?edit=<id>).
// ==================================================

import { Suspense } from 'react';
import { StdForm } from '@/components/tugas-dinas/std-form';

export default function BuatStdPage() {
  return (
    <Suspense fallback={null}>
      <StdForm />
    </Suspense>
  );
}
