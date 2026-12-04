// ==================================================
// FILE: backend/src/eprom/kontrak/kontrak-periode.ts
// FUNGSI: Tanggal selesai EFEKTIF kontrak = tanggal perpanjangan terakhir
// (bila ada) atau tanggal selesai kontrak. Dipakai semua fitur yang
// bergantung pada periode project: batas Week laporan mingguan (Kurva-S),
// periode Performance Vendor, dan tampilan periode project.
// ==================================================

/** Potongan include/select Prisma untuk perpanjangan terakhir saja. */
export const PERPANJANGAN_TERAKHIR = {
  orderBy: { urutan: 'desc' as const },
  take: 1,
  select: { tanggalSelesaiBaru: true },
};

export function tanggalSelesaiEfektif(kontrak: {
  tanggalSelesai: Date;
  perpanjangan?: { tanggalSelesaiBaru: Date }[] | null;
}): Date {
  const terakhir = kontrak.perpanjangan
    ?.map((p) => p.tanggalSelesaiBaru)
    .sort((a, b) => a.getTime() - b.getTime())
    .at(-1);
  return terakhir && terakhir > kontrak.tanggalSelesai ? terakhir : kontrak.tanggalSelesai;
}

/**
 * Data kontrak untuk respons API: `tanggalSelesai` sudah tanggal efektif,
 * tanggal asli tetap tersedia di `tanggalSelesaiAwal`.
 */
export function denganTanggalEfektif<
  T extends { tanggalSelesai: Date; perpanjangan?: { tanggalSelesaiBaru: Date }[] | null },
>(kontrak: T) {
  const { perpanjangan, ...sisa } = kontrak;
  return {
    ...sisa,
    tanggalSelesai: tanggalSelesaiEfektif(kontrak),
    tanggalSelesaiAwal: kontrak.tanggalSelesai,
    diperpanjang: (perpanjangan?.length ?? 0) > 0,
  };
}
