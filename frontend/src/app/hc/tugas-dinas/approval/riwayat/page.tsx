'use client';

// ==================================================
// FILE: frontend/src/app/hc/tugas-dinas/approval/riwayat/page.tsx
// FUNGSI: Menu Approval "Riwayat Approval" (surat yang pernah disetujui/ditolak).
// ==================================================

import { StdApproval } from '@/components/tugas-dinas/std-approval';

export default function RiwayatApprovalStdPage() {
  return <StdApproval mode="riwayat" />;
}
