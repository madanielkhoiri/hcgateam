'use client';

// ==================================================
// FILE: frontend/src/app/hc/tugas-dinas/buat/page.tsx
// FUNGSI: Menu "STD" - daftar STD biasa (tanpa akomodasi).
// ==================================================

import { StdDaftar } from '@/components/tugas-dinas/std-daftar';

export default function DaftarStdPage() {
  return <StdDaftar akomodasi={false} />;
}
