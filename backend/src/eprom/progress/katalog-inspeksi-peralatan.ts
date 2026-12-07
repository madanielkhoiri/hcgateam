// ==================================================
// Katalog checklist Inspeksi Peralatan Konstruksi (Functionality & Safety).
// Sumber: EProM_Inspeksi_V3.html. Salinan yang sama ada di frontend
// (components/eprom/equipment-inspection-catalog.ts) - ubah keduanya bersamaan.
// Awalan "F:" = pemeriksaan Fungsi, "S:" = pemeriksaan Safety.
// Alat bernilai null = checklist khusus belum tersedia (tidak dapat disubmit).
// Saat ini semua alat di katalog sudah memiliki checklist khusus.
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
  Palu: ['S:Kepala palu terpasang kuat, tidak goyang atau retak', 'S:Gagang tidak retak, pecah, atau terbelah', 'S:Permukaan pukul tidak mekar (mushroom) atau gompal', 'F:Palu dapat dipakai memukul dengan stabil'],
  Obeng: ['S:Gagang utuh dan berisolasi (untuk pekerjaan listrik)', 'S:Ujung mata obeng tidak aus, bengkok, atau gompal', 'F:Mata obeng pas dengan kepala sekrup'],
  Tang: ['S:Gagang berisolasi utuh (untuk pekerjaan listrik)', 'S:Rahang dan mata potong tidak aus atau retak', 'F:Engsel bergerak lancar dan rahang menutup rapat'],
  'Kunci Pas': ['S:Badan kunci tidak retak atau bengkok', 'S:Mulut kunci tidak aus atau melebar', 'F:Ukuran kunci pas dengan baut/mur yang dikerjakan'],
  Linggis: ['S:Batang tidak retak atau bengkok berlebihan', 'S:Ujung pengungkit tidak gompal atau tumpul berbahaya', 'F:Linggis dapat dipakai mengungkit dengan stabil'],
  Sekop: ['S:Gagang tidak retak atau patah', 'S:Daun sekop terpasang kuat ke gagang', 'F:Daun sekop tidak berlubang atau sobek'],
  'Bor Cordless': ['S:Baterai tidak menggembung, bocor, atau retak', 'S:Charger dan kabel charger dalam kondisi baik', 'S:Chuck dan mata bor terkunci kuat', 'F:Saklar, pengatur arah putar dan kecepatan normal', 'F:Kopling/torsi berfungsi'],
  'Hammer Drill': ['S:Kabel, steker dan isolasi aman', 'S:Handle samping terpasang kuat', 'S:Mata bor terkunci pada chuck/SDS', 'F:Saklar dan mode bor/hammer berfungsi', 'F:Tidak ada getaran atau suara abnormal'],
  'Demolition Hammer': ['S:Kabel, steker dan isolasi aman', 'S:Pahat (chisel) tidak retak dan terkunci kuat', 'S:Handle dan peredam getaran dalam kondisi baik', 'F:Saklar dan pukulan normal'],
  Jigsaw: ['S:Kabel, steker dan isolasi aman', 'S:Mata gergaji tajam, lurus dan terkunci', 'S:Base plate (sepatu) terpasang kuat', 'F:Saklar dan gerakan mata gergaji normal'],
  'Mesin Amplas': ['S:Kabel, steker dan isolasi aman', 'S:Kertas/pad amplas terpasang kuat', 'S:Kantong atau saluran debu terpasang', 'F:Saklar dan gerakan amplas normal'],
  'Bar Cutter': ['S:Pelindung (guard) bagian bergerak terpasang', 'S:Kabel, grounding dan isolasi aman', 'S:Pisau potong tidak retak atau gompal', 'F:Tombol emergency stop berfungsi', 'F:Pemotongan besi sesuai kapasitas diameter'],
  'Bar Bender': ['S:Pelindung (guard) bagian bergerak terpasang', 'S:Kabel, grounding dan isolasi aman', 'S:Pin dan roller penekuk tidak aus atau retak', 'F:Tombol emergency stop berfungsi', 'F:Pengatur sudut tekuk berfungsi'],
  'Concrete Pump': ['S:Pipa, clamp dan sambungan terkunci serta tidak aus tipis', 'S:Outrigger terpasang penuh di tanah yang stabil', 'S:Tidak ada kebocoran hidrolik berbahaya', 'F:Tombol emergency stop dan remote berfungsi', 'F:Boom dan pompa beroperasi normal'],
  'Power Trowel': ['S:Pelindung cincin (guard ring) terpasang', 'S:Bilah (blade) tidak retak dan terpasang kuat', 'S:Tidak ada kebocoran bahan bakar', 'F:Kill switch / tombol mati otomatis berfungsi', 'F:Kontrol putaran dan kemiringan bilah normal'],
  'Truck Mixer': ['S:Rem, klakson dan alarm mundur berfungsi', 'S:Lampu dan sein berfungsi', 'S:Ban tidak gundul atau sobek', 'S:Tidak ada kebocoran oli atau hidrolik berbahaya', 'F:Putaran drum dan chute berfungsi normal'],
  'Plasma Cutter': ['S:Kabel, ground clamp dan isolasi aman', 'S:Selang udara dan sambungan tidak bocor', 'S:Torch dan consumable (nozzle, elektroda) layak', 'F:Pengatur arus dan tekanan udara berfungsi'],
  'Tabung Oksigen': ['S:Tabung berdiri tegak dan diikat/dirantai', 'S:Regulator dan pressure gauge layak', 'S:Selang dan sambungan tidak bocor (uji air sabun)', 'S:Flashback arrestor terpasang', 'S:Bebas oli dan gemuk pada katup', 'F:Katup tabung dapat dibuka-tutup dengan lancar'],
  'Tabung Asetilena': ['S:Tabung berdiri tegak dan diikat/dirantai', 'S:Regulator dan pressure gauge layak', 'S:Selang dan sambungan tidak bocor (uji air sabun)', 'S:Flashback arrestor terpasang', 'S:Jauh dari sumber panas dan api', 'F:Katup tabung dapat dibuka-tutup dengan lancar'],
  Bulldozer: ['S:Seat belt, ROPS/FOPS, alarm mundur dan klakson berfungsi', 'S:Rem dan rem parkir berfungsi', 'S:Tidak ada kebocoran oli atau hidrolik berbahaya', 'S:Track/rantai roda dan sproket tidak aus berlebihan', 'F:Kontrol blade dan ripper normal'],
  'Motor Grader': ['S:Seat belt, ROPS, alarm mundur dan klakson berfungsi', 'S:Rem dan kemudi berfungsi', 'S:Tidak ada kebocoran oli atau hidrolik berbahaya', 'S:Ban tidak gundul atau sobek', 'F:Kontrol blade (moldboard) normal'],
  'Backhoe Loader': ['S:Seat belt, ROPS, alarm mundur dan klakson berfungsi', 'S:Rem, rem parkir dan stabilizer berfungsi', 'S:Tidak ada kebocoran hidrolik berbahaya', 'S:Pin dan bushing bucket tidak aus berlebihan', 'F:Kontrol loader dan backhoe normal'],
  'Vibro Roller': ['S:Seat belt, ROPS, alarm mundur dan klakson berfungsi', 'S:Rem dan rem parkir berfungsi', 'S:Tidak ada kebocoran oli atau hidrolik berbahaya', 'F:Sistem getar (vibrasi) berfungsi', 'F:Kemudi dan travel normal'],
  Stamper: ['S:Tidak ada kebocoran bahan bakar atau oli', 'S:Handle dan peredam getaran terpasang kuat', 'S:Baut-baut kaki stamper kencang', 'F:Mesin dan hentakan normal', 'F:Tombol stop mesin berfungsi'],
  'Plate Compactor': ['S:Pelindung V-belt terpasang', 'S:Tidak ada kebocoran bahan bakar atau oli', 'S:Handle dan peredam getaran terpasang kuat', 'F:Mesin dan getaran plat normal', 'F:Tombol stop mesin berfungsi'],
  'Dump Truck': ['S:Rem, klakson dan alarm mundur berfungsi', 'S:Lampu dan sein berfungsi', 'S:Ban tidak gundul atau sobek', 'S:Penyangga bak (body prop) tersedia dan berfungsi', 'F:Hidrolik bak (hoist) naik-turun normal'],
  Forklift: ['S:Seat belt, klakson, alarm mundur dan lampu rotary berfungsi', 'S:Rem dan rem parkir berfungsi', 'S:Garpu (fork) tidak retak/bengkok dan pengunci terpasang', 'S:Rantai mast tidak aus atau kendor', 'S:Label kapasitas (load chart) terbaca', 'F:Mast lift, tilt dan kemudi normal'],
  'Mobile Crane': ['S:SILA/SIO dan load chart tersedia', 'S:Outrigger dan pad terpasang di tanah stabil', 'S:Wire rope tidak putus kawat, kink, atau korosi', 'S:Hook dan safety latch layak', 'S:Overload limiter dan anti two-block berfungsi', 'F:Kontrol hoist, boom dan swing normal'],
  'Tower Crane': ['S:SILA/SIO dan load chart tersedia', 'S:Pondasi, mast dan baut sambungan aman', 'S:Wire rope tidak putus kawat, kink, atau korosi', 'S:Hook dan safety latch layak', 'S:Limit switch dan overload limiter berfungsi', 'S:Anemometer berfungsi', 'F:Kontrol hoist, trolley dan slewing normal'],
  'Webbing Sling': ['S:Label kapasitas (SWL/WLL) terbaca', 'S:Tidak sobek, terpotong, atau benang jahitan lepas', 'S:Tidak ada bekas terbakar, panas, atau bahan kimia', 'F:Mata sling (eye) utuh dan tidak aus'],
  Shackle: ['S:Kapasitas (WLL) tercetak dan terbaca', 'S:Badan shackle tidak retak, bengkok, atau aus', 'S:Pin sesuai pasangan, lurus dan ulir baik', 'F:Pin dapat dikunci penuh'],
  'Wire Rope Sling': ['S:Label kapasitas (SWL/WLL) terbaca', 'S:Tidak ada kawat putus berlebihan, kink, atau birdcage', 'S:Tidak ada korosi berat', 'S:Ferrule/sambungan mata sling utuh', 'F:Thimble dan mata sling tidak berubah bentuk'],
  'Tangga Lipat': ['S:Anak tangga tidak retak, bengkok, atau longgar', 'S:Kaki tangga memiliki karet anti selip', 'S:Pengunci/penyangga lipatan berfungsi', 'F:Tangga berdiri stabil saat dibuka penuh'],
  Manlift: ['S:SILA/SIO dan label kapasitas tersedia', 'S:Guardrail platform dan anchor point harness lengkap', 'S:Tidak ada kebocoran hidrolik berbahaya', 'S:Tombol emergency stop dan emergency lowering berfungsi', 'S:Alarm kemiringan (tilt alarm) berfungsi', 'F:Kontrol naik-turun dan travel normal'],
  'Scissor Lift': ['S:SILA/SIO dan label kapasitas tersedia', 'S:Guardrail platform lengkap dan pintu terkunci', 'S:Tidak ada kebocoran hidrolik berbahaya', 'S:Tombol emergency stop dan emergency lowering berfungsi', 'S:Pothole protection dan tilt alarm berfungsi', 'F:Kontrol naik-turun dan travel normal'],
  'Full Body Harness': ['S:Webbing tidak sobek, terpotong, atau terbakar', 'S:Jahitan utuh, tidak lepas', 'S:D-ring dan buckle tidak retak atau berkarat', 'S:Indikator jatuh (fall indicator) belum aktif', 'F:Buckle dapat dikunci dan disetel dengan baik'],
  Lifeline: ['S:Tali/kabel tidak sobek, putus kawat, atau aus', 'S:Anchor dan titik tambat kuat', 'S:Konektor dan karabiner dapat terkunci', 'F:Shock absorber / retractable berfungsi'],
  'Panel Listrik': ['S:Grounding terpasang dan terhubung', 'S:ELCB/RCD berfungsi (uji tombol test)', 'S:Pintu panel dapat ditutup dan dikunci', 'S:Label bahaya listrik terpasang', 'S:Tidak ada kabel terkelupas atau sambungan terbuka', 'F:MCB dan saklar berfungsi'],
  'Kabel Extension': ['S:Isolasi kabel tidak terkelupas atau sobek', 'S:Steker dan stop kontak tidak retak atau gosong', 'S:Memiliki grounding', 'F:Kapasitas kabel sesuai beban'],
  'Tower Lamp': ['S:Kabel, grounding dan isolasi aman', 'S:Outrigger/penyangga stabil', 'S:Tidak ada kebocoran bahan bakar', 'F:Tiang naik-turun dan pengunci berfungsi', 'F:Seluruh lampu menyala'],
  'Pompa Air': ['S:Pelindung bagian bergerak terpasang', 'S:Tidak ada kebocoran bahan bakar (mesin) / kabel aman (listrik)', 'S:Selang dan sambungan kuat', 'F:Hisapan dan dorongan air normal'],
  'Pompa Submersible': ['S:Kabel dan isolasi aman', 'S:Grounding dan ELCB terpasang', 'S:Tali pengangkat pompa kuat (bukan kabel listrik)', 'F:Pompa menyedot air normal'],
  'Total Station': ['S:Tripod kokoh dan kaki terkunci', 'F:Baterai terisi dan alat menyala normal', 'F:Kalibrasi masih berlaku', 'F:Lensa bersih dan tidak tergores'],
  Theodolite: ['S:Tripod kokoh dan kaki terkunci', 'F:Nivo (bubble level) berfungsi', 'F:Kalibrasi masih berlaku', 'F:Lensa bersih dan tidak tergores'],
  'Laser Level': ['S:Peringatan bahaya sinar laser terpasang', 'S:Tripod kokoh dan kaki terkunci', 'F:Baterai terisi dan sinar laser terlihat', 'F:Self-leveling / kalibrasi berfungsi'],
  'Paint Sprayer': ['S:Selang dan sambungan tidak bocor', 'S:Kabel dan isolasi aman (jika listrik)', 'S:Pengaman pelatuk (trigger lock) berfungsi', 'F:Nozzle tidak tersumbat dan semprotan merata'],
  'Mesin Sondir': ['S:Angker/penahan terpasang kuat', 'S:Tidak ada kebocoran hidrolik berbahaya', 'S:Pelindung bagian bergerak terpasang', 'F:Manometer/pressure gauge terbaca dan terkalibrasi', 'F:Mesin penekan beroperasi normal'],
  Multimeter: ['S:Kabel probe tidak terkelupas', 'S:Kategori pengukuran (CAT) sesuai pekerjaan', 'F:Baterai terisi dan layar terbaca', 'F:Hasil uji pada sumber diketahui akurat'],
  'Vacuum Pump': ['S:Kabel, grounding dan isolasi aman', 'S:Selang dan sambungan tidak bocor', 'F:Oli pompa cukup dan bersih', 'F:Tekanan vakum tercapai sesuai pengukur'],
  'Hand Pallet': ['S:Garpu tidak retak atau bengkok', 'S:Roda tidak rusak dan berputar lancar', 'S:Label kapasitas terbaca', 'F:Hidrolik naik-turun normal'],
  APAR: ['S:Pin pengaman dan segel terpasang', 'S:Selang/nozzle tidak retak atau tersumbat', 'S:Tabung tidak penyok atau berkarat', 'S:Tanggal pengisian ulang masih berlaku', 'F:Jarum pressure gauge di area hijau'],
  'Gas Detector': ['S:Bump test sebelum digunakan berhasil', 'S:Kalibrasi masih berlaku', 'F:Baterai terisi dan layar terbaca', 'F:Alarm suara, lampu dan getar berfungsi'],
  Chainsaw: ['S:Rem rantai (chain brake) berfungsi', 'S:Penangkap rantai (chain catcher) terpasang', 'S:Rantai tajam dan ketegangan sesuai', 'S:Tidak ada kebocoran bahan bakar', 'F:Mesin dan tombol stop berfungsi'],
  'Mesin Potong Keramik': ['S:Kabel, grounding dan isolasi aman', 'S:Pelindung mata potong terpasang', 'S:Mata potong tidak retak atau gompal', 'F:Saklar dan putaran normal', 'F:Aliran air pendingin berfungsi (jika ada)'],
};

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
