"use client";

// ==================================================
// Menu Database Settlement sudah dihapus dari Panel Admin Deklarasi Dinas.
// Alamat lama (bookmark) diarahkan ke halaman Laporan.
// ==================================================

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function DatabaseSettlementDialihkan() {
 const router = useRouter();

 useEffect(() => {
  router.replace("/hc/admin/laporan");
 }, [router]);

 return null;
}
