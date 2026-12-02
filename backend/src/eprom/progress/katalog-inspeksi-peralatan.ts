// ==================================================
// Katalog checklist Inspeksi Peralatan Konstruksi (Functionality & Safety).
// Sumber: EProM_Inspeksi_V3.html. Salinan yang sama ada di frontend
// (components/eprom/equipment-inspection-catalog.ts) - ubah keduanya bersamaan.
// Awalan "F:" = pemeriksaan Fungsi, "S:" = pemeriksaan Safety.
// Alat bernilai null = checklist khusus belum tersedia (tidak dapat disubmit).
// ==================================================

export const KATALOG_INSPEKSI_PERALATAN: Record<string, string[] | null> = {
  'Gerinda Tangan': ['F:Tidak ada getaran atau suara abnormal saat uji aman', 'F:Tidak ada indikasi panas berlebih', 'S:Jenis mata gerinda sesuai pekerjaan', 'S:Grounding atau isolasi ganda sesuai desain', 'S:Safety guard terpasang kuat', 'S:Mata gerinda utuh dan rating RPM sesuai', 'S:Handle tambahan dan flange aman', 'S:Kabel, steker dan isolasi aman', 'F:Saklar dan putaran normal'],
  'Bor Listrik': ['S:Chuck dan mata bor terkunci', 'S:Kabel dan isolasi utuh', 'F:Saklar dan putaran normal'],
  'Mesin Las': ['S:Kabel las dan holder terisolasi', 'S:Ground clamp dan proteksi listrik sesuai', 'F:Kontrol arus berfungsi'],
  Excavator: ['S:Seat belt, alarm mundur dan klakson berfungsi', 'S:Tidak ada kebocoran hidrolik berbahaya', 'S:Rem dan perangkat pengaman berfungsi', 'F:Kontrol boom dan travel normal'],
  Scaffolding: ['F:Platform dan akses dapat digunakan sesuai konfigurasi desain', 'S:Base plate dan sole board sesuai', 'S:Bracing, pengikatan dan stabilitas aman', 'S:Guardrail, toe board dan platform lengkap', 'S:Akses aman'],
  Genset: ['S:Grounding dan proteksi listrik sesuai', 'S:Pelindung bagian bergerak terpasang', 'S:Tidak ada kebocoran bahan bakar', 'F:Output dan kontrol normal'],
  'Concrete Mixer': ['S:Pelindung transmisi terpasang', 'S:Dudukan stabil', 'F:Drum dan kontrol berfungsi'],
  'Chain Block': ['S:Kapasitas dan identitas terbaca', 'S:Rantai, hook dan latch layak', 'F:Rem dan mekanisme angkat berfungsi'],
  'Circular Saw': ['S:Guard dan mata pisau layak', 'S:Kabel dan isolasi aman', 'F:Saklar dan putaran normal'],
  'Air Compressor': ['S:Safety valve dan pressure gauge layak', 'S:Selang dan sambungan aman', 'F:Kontrol tekanan berfungsi'],
  'Concrete Vibrator': ['S:Kabel dan isolasi aman', 'S:Selang dan sambungan utuh', 'F:Getaran normal'],
  'Wheel Loader': ['S:Rem, seat belt dan alarm berfungsi', 'S:Tidak ada kebocoran berbahaya', 'F:Kontrol bucket dan travel normal'],
};

for (const nama of 'Palu,Obeng,Tang,Kunci Pas,Linggis,Sekop,Bor Cordless,Hammer Drill,Demolition Hammer,Jigsaw,Mesin Amplas,Bar Cutter,Bar Bender,Concrete Pump,Power Trowel,Truck Mixer,Plasma Cutter,Tabung Oksigen,Tabung Asetilena,Bulldozer,Motor Grader,Backhoe Loader,Vibro Roller,Stamper,Plate Compactor,Dump Truck,Forklift,Mobile Crane,Tower Crane,Webbing Sling,Shackle,Wire Rope Sling,Tangga Lipat,Manlift,Scissor Lift,Full Body Harness,Lifeline,Panel Listrik,Kabel Extension,Tower Lamp,Pompa Air,Pompa Submersible,Total Station,Theodolite,Laser Level,Paint Sprayer,Mesin Sondir,Multimeter,Vacuum Pump,Hand Pallet,APAR,Gas Detector,Chainsaw,Mesin Potong Keramik'.split(',')) {
  KATALOG_INSPEKSI_PERALATAN[nama] = null;
}

export type ItemChecklistPeralatan = { item: string; aspek: 'Fungsi' | 'Safety' };

/**
 * Daftar item checklist lengkap satu alat, urut: Fungsi dulu, lalu Safety.
 * Dua item umum selalu ikut: kondisi fisik (awal) dan dokumen/label (akhir).
 * null = alat belum punya template.
 */
export function checklistPeralatan(nama: string): ItemChecklistPeralatan[] | null {
  const daftar = KATALOG_INSPEKSI_PERALATAN[nama];
  if (!daftar) return null;
  const semua = ['S:Kondisi fisik dan kelengkapan aman', ...daftar, 'S:Dokumen dan label inspeksi sesuai jika diwajibkan'];
  return (['F', 'S'] as const).flatMap((aspek) =>
    semua
      .filter((x) => x.startsWith(`${aspek}:`))
      .map((x) => ({ item: x.slice(2), aspek: aspek === 'F' ? ('Fungsi' as const) : ('Safety' as const) })),
  );
}
