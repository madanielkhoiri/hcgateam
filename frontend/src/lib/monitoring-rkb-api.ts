import { getAccessToken } from './access-control';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';
export type KategoriRkb = 'PROJECT' | 'MAINTENANCE' | 'ATK' | 'FURNITURE' | 'BANGUNAN' | 'MATERIAL_ALAM' | 'MEP' | 'CIVIL';
export type StatusRkb = 'WAITING_APPROVAL' | 'WAITING_SUPPLY' | 'CLOSE';
export type KeteranganRkb = 'SESUAI' | 'TIDAK_SESUAI' | 'BARANG_TIDAK_ADA';
export const SATUAN_INVENTORY = ['BATANG','BOTOL','BUAH','CM','DERIJEN','DUS','KARUNG','KG','KOLI','KOTAK','LEMBAR','LITER','LUSI','M2','M3','METER','MM','PAC','PC','RET','RIM','ROLL','SAK','SET','TABUNG','TUBE','UNIT'] as const;
export type PerubahanKondisi = { tanggal: string | null; kondisi: KeteranganRkb | null; catatan: string | null };
export type BarangRkb = { spesifikasi?: string | null; catatanUpdate?: string | null; catatanUpdateAt?: string | null; riwayat?: PerubahanKondisi[]; id?: number; namaBarang: string; qty: number; satuan: string; keterangan?: KeteranganRkb | null; alasanKondisi?: string | null; fotoUrl?: string | null; fotoCloseUrl?: string | null; status?: StatusRkb; createdAt?: string; closedAt?: string | null };
export type ProjectRkb = { id:number; namaProject:string; kategori:KategoriRkb; rkb:MonitoringRkb[]; createdAt:string; updatedAt:string };
export type MonitoringRkb = { id: number; projectId:number; tanggal: string; nomorRkb: string; requestBy?: string | null; kategori: KategoriRkb; status: StatusRkb; barang: BarangRkb[]; project?:ProjectRkb; createdAt: string; updatedAt: string };
/** Hasil baca gambar/PDF RKB (belum disimpan). */
export type HasilImporRkb = {
  nomorRkb: string | null;
  tanggal: string | null;
  catatan: string | null;
  barang: Array<{ namaBarang: string; qty: number; satuan: string; satuanAsli: string; keteranganDokumen: string; qtyTerbaca: boolean; satuanDikenali: boolean }>;
};
export type MonitoringRkbInput = { projectId:number; tanggal:string; nomorRkb:string; requestBy?:string; status:StatusRkb; barang?:BarangRkb[] };
export type GenderReminderRkb = 'LAKI_LAKI' | 'PEREMPUAN';
export type AkunReminderRkb = { id:number; name:string; nrp:string|null; departemen:string|null; jabatan:string|null; phoneNumber:string|null; gender:GenderReminderRkb|null };
export type KontakReminderRkb = { id:number; ownerId:number; accountId:number|null; nama:string; nomorWa:string; gender:GenderReminderRkb|null; createdAt:string; updatedAt:string };

async function request<T>(path = '', init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const response = await fetch(`${API_URL}/monitoring-rkb${path}`, {
    ...init, cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = Array.isArray(body?.message) ? body.message[0] : body?.message;
    throw new Error(message || `Permintaan gagal (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export const monitoringRkbApi = {
  daftar: (filter?: { kategori?: string; status?: string; cari?: string; projectId?:number }) => {
    const params = new URLSearchParams();
    if (filter?.kategori) params.set('kategori', filter.kategori);
    if (filter?.status) params.set('status', filter.status);
    if (filter?.cari) params.set('cari', filter.cari);
    if (filter?.projectId) params.set('projectId', String(filter.projectId));
    const query = params.toString();
    return request<MonitoringRkb[]>(query ? `?${query}` : '');
  },
  buat: (data: MonitoringRkbInput) => request<MonitoringRkb>('', { method: 'POST', body: JSON.stringify(data) }),
  detail: (id: number) => request<MonitoringRkb>(`/${id}`),
  ubah: (id: number, data: MonitoringRkbInput) => request<MonitoringRkb>(`/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  ubahStatus: (id: number, status: StatusRkb) => request<MonitoringRkb>(`/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  hapus: (id: number) => request<{ message: string }>(`/${id}`, { method: 'DELETE' }),
  tambahBarang: (id: number, barang: BarangRkb[]) => request<MonitoringRkb>(`/${id}/barang`, { method: 'POST', body: JSON.stringify({ barang }) }),
  ubahBarang: (id: number, barangId: number, barang: BarangRkb) => request<MonitoringRkb>(`/${id}/barang/${barangId}`, { method: 'PATCH', body: JSON.stringify(barang) }),
  unggahFotoBarang: async (id: number, barangId: number, foto: File) => {
    const token = getAccessToken();
    const form = new FormData();
    form.append('foto', foto);
    const response = await fetch(`${API_URL}/monitoring-rkb/${id}/barang/${barangId}/foto`, {
      method: 'POST', body: form, headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(Array.isArray(body?.message) ? body.message[0] : body?.message || `Permintaan gagal (${response.status})`);
    }
    return response.json() as Promise<BarangRkb>;
  },
  unggahFotoCloseBarang: async (id: number, barangId: number, foto: File) => {
    const token = getAccessToken();
    const form = new FormData();
    form.append('foto', foto);
    const response = await fetch(`${API_URL}/monitoring-rkb/${id}/barang/${barangId}/foto-close`, {
      method: 'POST', body: form, headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(Array.isArray(body?.message) ? body.message[0] : body?.message || `Permintaan gagal (${response.status})`);
    }
    return response.json() as Promise<BarangRkb>;
  },
  imporGambar: async (file: Blob, namaFile: string) => {
    const token = getAccessToken();
    const form = new FormData();
    form.append('file', file, namaFile);
    const response = await fetch(`${API_URL}/monitoring-rkb/impor-gambar`, {
      method: 'POST', body: form, headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(Array.isArray(body?.message) ? body.message[0] : body?.message || `Permintaan gagal (${response.status})`);
    }
    return response.json() as Promise<HasilImporRkb>;
  },
  ubahStatusBarang: (id: number, barangId: number, status: StatusRkb) => request<MonitoringRkb>(`/${id}/barang/${barangId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  ubahKeteranganBarang: (id: number, barangId: number, keterangan: KeteranganRkb | null, alasanKondisi?: string) => request<MonitoringRkb>(`/${id}/barang/${barangId}/keterangan`, { method: 'PATCH', body: JSON.stringify({ keterangan, alasanKondisi }) }),
  hapusBarang: (id: number, barangId: number) => request<{ message: string }>(`/${id}/barang/${barangId}`, { method: 'DELETE' }),
  daftarProject: () => request<ProjectRkb[]>('/projects'),
  detailProject: (id:number) => request<ProjectRkb>(`/projects/${id}`),
  buatProject: (data:{namaProject:string;kategori:KategoriRkb}) => request<ProjectRkb>('/projects',{method:'POST',body:JSON.stringify(data)}),
  ubahProject: (id:number,data:{namaProject:string;kategori:KategoriRkb}) => request<ProjectRkb>(`/projects/${id}`,{method:'PATCH',body:JSON.stringify(data)}),
  hapusProject: (id:number) => request<{message:string}>(`/projects/${id}`,{method:'DELETE'}),
  daftarAkunReminder: () => request<AkunReminderRkb[]>('/reminder/accounts'),
  daftarKontakReminder: () => request<KontakReminderRkb[]>('/reminder/contacts'),
  favoritkanAkunReminder: (accountId:number) => request<KontakReminderRkb>(`/reminder/contacts/account/${accountId}`,{method:'POST'}),
  tambahKontakReminder: (nama:string,nomorWa:string,gender:GenderReminderRkb) => request<KontakReminderRkb>('/reminder/contacts',{method:'POST',body:JSON.stringify({nama,nomorWa,gender})}),
  hapusKontakReminder: (contactId:number) => request<{message:string}>(`/reminder/contacts/${contactId}`,{method:'DELETE'}),
  kirimReminder: (rkbId:number,accountIds:number[],contactIds:number[]) => request<{total:number;terkirim:number;gagal:string[];barang:number}>(`/${rkbId}/reminder`,{method:'POST',body:JSON.stringify({accountIds,contactIds})}),
};
