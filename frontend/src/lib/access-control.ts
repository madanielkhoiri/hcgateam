export type PortalUser = {
  id: number;
  name: string;
  username: string;
  nrp?: string | null;
  role: string;
  jabatan?: string | null;
  accessKeys?: string[];
  isActive?: boolean;
  vendorId?: number | null;
};

export const ACCESS_KEYS = {
  // HC
  HC: 'HC',
  HC_IR: 'HC_IR',
  HC_RND: 'HC_RND',
  HC_DEKLARASI: 'HC_DEKLARASI',
  HC_TUGAS_DINAS: 'HC_TUGAS_DINAS',
  HC_ANAK_MAGANG: 'HC_ANAK_MAGANG',
  HC_SURAT_BALASAN_MAGANG: 'HC_SURAT_BALASAN_MAGANG',
  HC_SURAT_PENOLAKAN_MAGANG: 'HC_SURAT_PENOLAKAN_MAGANG',
  HC_COMBEN: 'HC_COMBEN',
  HC_MCU: 'HC_MCU',
  HC_HELPDESK: 'HC_HELPDESK',
  HC_KWITANSI_OBAT: 'HC_KWITANSI_OBAT',
  HC_KARYAWAN: 'HC_KARYAWAN',

  // GA
  GA: 'GA',
  GA_INVENTORY: 'GA_INVENTORY',
  GA_AKTIVITAS_HARIAN: 'GA_AKTIVITAS_HARIAN',
  GA_PROJECT: 'GA_PROJECT',
  GA_MONITORING_RKB: 'GA_MONITORING_RKB',
  GA_MESS: 'GA_MESS',
  GA_TRANSPORT_SECTION: 'GA_TRANSPORT_SECTION',
  GA_TRANSPORT: 'GA_TRANSPORT',
  GA_TRANSPORT_TIKET: 'GA_TRANSPORT_TIKET',
  GA_TRANSPORT_TRAVEL: 'GA_TRANSPORT_TRAVEL',
  GA_GENERAL_SERVICE: 'GA_GENERAL_SERVICE',
  GA_GS_HOUSEKEEPING: 'GA_GS_HOUSEKEEPING',
  GA_GS_HOUSEKEEPING_INDOOR: 'GA_GS_HOUSEKEEPING_INDOOR',
  GA_GS_HOUSEKEEPING_OUTDOOR: 'GA_GS_HOUSEKEEPING_OUTDOOR',
  GA_GS_PACKMEAL: 'GA_GS_PACKMEAL',
  GA_GS_PACKMEAL_CATERING: 'GA_GS_PACKMEAL_CATERING',
  GA_GS_PACKMEAL_AIR_MINUM: 'GA_GS_PACKMEAL_AIR_MINUM',
  GA_ORDER_PACK_MEAL: 'GA_ORDER_PACK_MEAL',

  // CIVIL (sebelumnya SIPIL)
  CIVIL: 'CIVIL',
  CIVIL_GA_MEP: 'CIVIL_GA_MEP',
  CIVIL_ELECTRIC: 'CIVIL_ELECTRIC',
  CIVIL_ELECTRIC_KIP: 'CIVIL_ELECTRIC_KIP',
  CIVIL_ELECTRIC_KWH: 'CIVIL_ELECTRIC_KWH',
  CIVIL_AIR: 'CIVIL_AIR',
  CIVIL_INVENTORY_ELECTRIC: 'CIVIL_INVENTORY_ELECTRIC',
  CIVIL_INFRAS: 'CIVIL_INFRAS',
  CIVIL_PROJECT: 'CIVIL_PROJECT',
  CIVIL_PROJECT_TENDER: 'CIVIL_PROJECT_TENDER',
  CIVIL_PROJECT_KONTRAK: 'CIVIL_PROJECT_KONTRAK',
  CIVIL_PROJECT_ENGINEER: 'CIVIL_PROJECT_ENGINEER',
  CIVIL_PROJECT_KONSTRUKSI: 'CIVIL_PROJECT_KONSTRUKSI',
  CIVIL_PROJECT_MEETING: 'CIVIL_PROJECT_MEETING',
  CIVIL_PROJECT_DOKUMEN: 'CIVIL_PROJECT_DOKUMEN',
  CIVIL_PROJECT_FINANCIAL: 'CIVIL_PROJECT_FINANCIAL',
  CIVIL_PROJECT_CLOSING: 'CIVIL_PROJECT_CLOSING',
  CIVIL_WO_INFRAS: 'CIVIL_WO_INFRAS',
  CIVIL_TPS3R: 'CIVIL_TPS3R',
  CIVIL_MONITORING_PROJECT_TAMBANG: 'CIVIL_MONITORING_PROJECT_TAMBANG',
  GA_PEKERJAAN: 'GA_PEKERJAAN',

  // ADMINISTRASI
  ADMINISTRASI: 'ADMINISTRASI',
  ADMINISTRASI_POSTINGAN: 'ADMINISTRASI_POSTINGAN',
  ADMINISTRASI_DOKUMENTASI: 'ADMINISTRASI_DOKUMENTASI',
  GA_SAFETY_MEETING: 'GA_SAFETY_MEETING',
  ADMINISTRASI_FORM: 'ADMINISTRASI_FORM',
  ADMINISTRASI_CSR: 'ADMINISTRASI_CSR',
} as const;

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  return (
    localStorage.getItem('hcga_access_token') ||
    sessionStorage.getItem('hcga_access_token')
  );
}

export function getStoredUser(): PortalUser | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const raw =
    localStorage.getItem('hcga_user') ||
    sessionStorage.getItem('hcga_user');

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as PortalUser;
  } catch {
    return null;
  }
}

export function saveStoredUser(user: PortalUser): void {
  if (typeof window === 'undefined') {
    return;
  }

  const storage = localStorage.getItem('hcga_access_token')
    ? localStorage
    : sessionStorage;

  storage.setItem('hcga_user', JSON.stringify(user));
}

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

/** Ambil ulang profil terbaru dari server (mis. setelah vendorId berubah) dan simpan ke storage. */
export async function refreshStoredUser(): Promise<PortalUser | null> {
  const token = getAccessToken();

  if (!token) {
    return null;
  }

  try {
    const response = await fetch(`${API_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });

    if (!response.ok) {
      return null;
    }

    const user = (await response.json()) as PortalUser;
    saveStoredUser(user);
    return user;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  if (typeof window === 'undefined') {
    return;
  }

  localStorage.removeItem('hcga_access_token');
  localStorage.removeItem('hcga_user');
  sessionStorage.removeItem('hcga_access_token');
  sessionStorage.removeItem('hcga_user');
}

const JABATAN_EVALUATOR_TENDER = new Set([
  'SECTION HEAD FAW-SCM',
  'GROUP LEADER FAW-SCM',
  'GROUP LEADER GA',
]);

export function normalizeJabatan(jabatan?: string | null): string {
  return (jabatan ?? '')
    .trim()
    .toUpperCase()
    .replace(/[–—]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ');
}

/**
 * SH/GL FAW-SCM yang diberi akses CIVIL_PROJECT di Manajemen Akun mendapat
 * akses PENUH e-ProM (setara Owner). Tanpa akses itu tetap hanya evaluator tender.
 * Cermin isAksesPenuhEprom di backend.
 */
const JABATAN_EPROM_PENUH = new Set(['SECTION HEAD FAW-SCM', 'GROUP LEADER FAW-SCM']);

export function isEpromAksesPenuh(user: PortalUser | null): boolean {
  if (!user) return false;
  return JABATAN_EPROM_PENUH.has(normalizeJabatan(user.jabatan)) && (user.accessKeys ?? []).includes('CIVIL_PROJECT');
}

export function isTenderEvaluator(user: PortalUser | null): boolean {
  if (!user) return false;
  if (['SECTION_HEAD', 'PJO', 'GRUP_LEADER_GA'].includes(user.role)) return true;
  return JABATAN_EVALUATOR_TENDER.has(normalizeJabatan(user.jabatan));
}

export function isHelperGa(user: Pick<PortalUser, 'role'> | null | undefined): boolean {
  return user?.role === 'HELPER_GA';
}

export function hasAccess(user: PortalUser | null, accessKey: string): boolean {
  if (!user) {
    return false;
  }

  if (user.role === 'HOUSE_MAN') {
    return accessKey === ACCESS_KEYS.GA || accessKey === ACCESS_KEYS.GA_MESS;
  }

  // Helper GA mendapat Daily Activity GA secara otomatis. Akses tambahan
  // dari Manajemen Akun tetap berlaku, termasuk P5M di Administrasi.
  if (user.role === 'HELPER_GA') {
    if (accessKey === ACCESS_KEYS.GA || accessKey === ACCESS_KEYS.GA_AKTIVITAS_HARIAN) {
      return true;
    }
    const grantedKeys = user.accessKeys ?? [];
    if (grantedKeys.includes(accessKey) || grantedKeys.includes('ALL')) {
      return true;
    }
    if (accessKey === ACCESS_KEYS.ADMINISTRASI && grantedKeys.includes(ACCESS_KEYS.GA_SAFETY_MEETING)) {
      return true;
    }
    if (['HC', 'GA', 'CIVIL', 'ADMINISTRASI'].includes(accessKey)) {
      return grantedKeys.some((key) => key.startsWith(`${accessKey}_`));
    }
    return false;
  }

  if (user.role === 'ADMIN_DEPT' && accessKey === ACCESS_KEYS.HC_KWITANSI_OBAT) {
    return false;
  }

  // Admin Departemen mengikuti akses yang diberikan di Manajemen Akun.
  // Pembatasan per fitur tetap diberlakukan oleh layout dan backend.

  // Evaluator FAW-SCM hanya mendapat pintu masuk Civil > e-ProM > Tender.
  // Hak mengelola tender dan menetapkan pemenang tetap ditentukan terpisah.
  if (
    isTenderEvaluator(user) &&
    ([ACCESS_KEYS.CIVIL, ACCESS_KEYS.CIVIL_PROJECT, ACCESS_KEYS.CIVIL_PROJECT_TENDER] as string[]).includes(accessKey)
  ) {
    return true;
  }

  // Karyawan biasa tidak boleh masuk e-ProM/Civil Project maupun Inventory,
  // kecuali SH/GL FAW-SCM yang diberi akses CIVIL_PROJECT (akses penuh e-ProM).
  if (user.role === 'KARYAWAN') {
    if (
      accessKey === ACCESS_KEYS.GA_INVENTORY ||
      accessKey.startsWith('CIVIL_INVENTORY') ||
      (accessKey.startsWith('CIVIL_PROJECT') && !isEpromAksesPenuh(user))
    ) {
      return false;
    }
  }

  if (
    user.role === 'ADMIN' ||
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SECTION_HEAD' ||
    user.role === 'PJO'
  ) {
    return true;
  }

  // Akses otomatis per role (cermin aksesOtomatisRole di backend):
  // - Portal IR umum: semua role internal boleh membuka & mengisi (kelola tetap dibatasi backend).
  // - Elektrik: seluruh GA MEP + MCU & Deklarasi Dinas sebagai karyawan.
  const roleTanpaIrOtomatis = ['VENDOR', 'TAMU', 'KLINIK', 'DOKTER'];
  const aksesOtomatis: string[] = roleTanpaIrOtomatis.includes(user.role) ? [] : [ACCESS_KEYS.HC_IR];
  if (user.role === 'ELEKTRIK') {
    aksesOtomatis.push(
      ACCESS_KEYS.CIVIL,
      ACCESS_KEYS.CIVIL_GA_MEP,
      ACCESS_KEYS.CIVIL_ELECTRIC,
      ACCESS_KEYS.CIVIL_ELECTRIC_KIP,
      ACCESS_KEYS.CIVIL_ELECTRIC_KWH,
      ACCESS_KEYS.CIVIL_AIR,
      ACCESS_KEYS.CIVIL_INVENTORY_ELECTRIC,
      ACCESS_KEYS.HC,
      ACCESS_KEYS.HC_MCU,
      ACCESS_KEYS.HC_DEKLARASI,
    );
  }
  const keys = [...(user.accessKeys ?? []), ...aksesOtomatis];

  // Beberapa fitur secara organisasi berada di panel Administrasi, tetapi
  // access key-nya memakai nama domain asal. Izin salah satu fitur tersebut
  // harus membuka card/panel Administrasi tanpa membuka fitur saudaranya.
  const administrasiChildKeys = [ACCESS_KEYS.GA_SAFETY_MEETING];
  if (
    accessKey === ACCESS_KEYS.ADMINISTRASI &&
    administrasiChildKeys.some((key) => keys.includes(key))
  ) {
    return true;
  }

  const groupLeaderDomain: Record<string, (key: string) => boolean> = {
    GRUP_LEADER_IR: (key) => key === ACCESS_KEYS.HC_IR,
    GRUP_LEADER_COMBEN: (key) => key === ACCESS_KEYS.HC_COMBEN,
    GRUP_LEADER_GA: (key) => key === ACCESS_KEYS.GA || key.startsWith('GA_') || key === ACCESS_KEYS.CIVIL || key.startsWith('CIVIL_'),
    GRUP_LEADER_RND: (key) => ([ACCESS_KEYS.HC_RND, ACCESS_KEYS.HC_ANAK_MAGANG, ACCESS_KEYS.HC_SURAT_BALASAN_MAGANG, ACCESS_KEYS.HC_SURAT_PENOLAKAN_MAGANG] as string[]).includes(key),
  };
  const aksesKaryawanGroupLeader = [
    ACCESS_KEYS.HC_IR,
    ACCESS_KEYS.HC_MCU,
    ACCESS_KEYS.HC_DEKLARASI,
    ACCESS_KEYS.HC_TUGAS_DINAS,
  ];
  const aturanGroupLeader = groupLeaderDomain[user.role];
  // Access key yang diberikan langsung lewat Manajemen Akun harus tetap
  // berlaku, termasuk P5M untuk Group Leader di luar domain GA.
  if (keys.includes(accessKey)) {
    return true;
  }
  if (
    aturanGroupLeader &&
    accessKey !== ACCESS_KEYS.HC &&
    !(aksesKaryawanGroupLeader as string[]).includes(accessKey) &&
    !aturanGroupLeader(accessKey)
  ) {
    return false;
  }

  // Group Leader GA adalah approver lintas modul GA dan Civil. Jangan
  // bergantung pada accessKeys lama akun yang mungkin belum tersinkron.
  if (user.role === 'GRUP_LEADER_GA' && aturanGroupLeader(accessKey)) {
    return true;
  }

  if (keys.includes('ALL')) return true;
  // A child permission also opens its department card (e.g. HC_MCU -> HC).
  if (['HC', 'GA', 'CIVIL', 'ADMINISTRASI'].includes(accessKey)) {
    return keys.some((key) => key.startsWith(`${accessKey}_`));
  }
  return false;
}

export function formatRole(role?: string): string {
  if (!role) {
    return '';
  }

  if (role === 'GRUP_LEADER_IR') return 'Group Leader IR';
  if (role === 'GRUP_LEADER_COMBEN') return 'Group Leader Comben & Benefit';
  if (role === 'GRUP_LEADER_GA') return 'Group Leader GA';
  if (role === 'GRUP_LEADER_RND') return 'Group Leader R & D';

  if (role === 'FA') {
    return 'FA';
  }

  if (role === 'HC') {
    return 'HC';
  }

  if (role === 'SUPER_ADMIN') {
    return 'Admin HC';
  }

  if (role === 'SHE') {
    return 'SHE (K3)';
  }

  if (role === 'KLINIK') {
    return 'Klinik Provider';
  }

  if (role === 'PJO') {
    return 'PJO';
  }

  if (role === 'OWNER') {
    return 'Owner';
  }

  if (role === 'KARYAWAN') {
    return 'Karyawan';
  }

  if (role === 'VENDOR') {
    return 'Vendor';
  }

  if (role === 'DRIVER') {
    return 'Driver';
  }

  if (role === 'ELEKTRIK') {
    return 'Elektrik';
  }

  if (role === 'GUDANG') {
    return 'Staff Gudang';
  }

  if (role === 'KORLAP') {
    return 'Koordinator Lapangan';
  }

  if (role === 'HOUSE_MAN') return 'House Man';
  if (role === 'HELPER_GA') return 'Helper GA';

  return role
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
