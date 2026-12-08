'use client';

// ==================================================
// FILE: frontend/src/app/hc/tugas-dinas/approval/page.tsx
// FUNGSI: Menu Approval "Perlu Persetujuan" (Section Head / PJO).
// ==================================================

import { StdApproval } from '@/components/tugas-dinas/std-approval';

export default function ApprovalStdPage() {
  return <StdApproval mode="menunggu" />;
}
