import { getAccessToken } from './access-control';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

export type ToolEmployee = {
  id: number; nrp: string; name: string; isActive: boolean; qrPayload: string;
  /** Akun login dengan NRP ini (Helper GA dibuat otomatis); null = belum punya akun. */
  account?: { role: string; isActive: boolean } | null;
};
export type ToolNotifGroup = { id: string; nama: string };
/** Peminjaman aktif milik Helper GA yang login. */
export type MyToolLoan = { id: number; borrowedAt: string; tool: Omit<ToolAsset, 'loans' | 'inspectionKey'>; borrower: ToolEmployee };
export type ToolAsset = {
  id: number; owner: 'GA' | 'ELECTRIC'; code: string; name: string;
  status: 'AVAILABLE' | 'BORROWED' | 'DAMAGED' | 'LOST';
  inspectionType: string | null;
  /** Jenis checklist yang dipakai: pilihan Master Alat atau tebakan dari nama alat. */
  inspectionKey: string;
  loans: Array<{ id: number; borrowedAt: string; borrower: ToolEmployee }>;
};
export type ToolInspectionTemplate = {
  key: string; title: string; withLocation?: boolean; items: Array<{ item: string; standard: string }>;
};
export type ToolInspectionResult = {
  form: string; templateKey: string; title: string;
  items: Array<{ no: number; item: string; standard: string; condition: 'BAIK' | 'TIDAK_BAIK'; hazardCode: 'H' | 'S' | 'M' | null; note: string | null }>;
  notes: string | null;
  location: string | null;
  inspectedBy: { nrp: string; name: string };
  checkedBy: { userId: number; name: string | null };
  inspectedAt: string;
};
export type ToolLoan = {
  id: number; borrowedAt: string; returnedAt: string | null;
  returnCondition: 'GOOD' | 'DAMAGED' | 'LOST' | null; returnNote: string | null;
  borrowMethod: 'SCAN' | 'MANUAL' | 'AKUN' | null; returnMethod: 'SCAN' | 'MANUAL' | 'AKUN' | null;
  borrowInspection: ToolInspectionResult | null;
  tool: ToolAsset; borrower: ToolEmployee; returner: ToolEmployee | null;
};
export type ToolIdentity = { qrData?: string; nrp?: string };
export type ToolInspectionInput = {
  items: Array<{ condition: 'BAIK' | 'TIDAK_BAIK' | ''; hazardCode: string; note: string }>;
  notes: string;
  location: string;
};

function auth(json = false): HeadersInit {
  const token = getAccessToken();
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(json ? { 'Content-Type': 'application/json' } : {}) };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { ...init, headers: { ...auth(Boolean(init?.body)), ...init?.headers }, cache: 'no-store' });
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { message?: string | string[] } | null;
    const message = Array.isArray(data?.message) ? data.message.join(', ') : data?.message;
    throw new Error(message || `Permintaan gagal (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export const toolBorrowingApi = {
  employees: () => request<ToolEmployee[]>('/gudang/tool-borrowing/employees'),
  lookupEmployee: (nrp: string) => request<{ nrp: string; name: string }>(`/gudang/tool-borrowing/employees/lookup?nrp=${encodeURIComponent(nrp)}`),
  createEmployee: (data: { nrp: string; name: string }) => request<ToolEmployee & { accountStatus: 'DIBUAT' | 'SUDAH_ADA'; accountRole: string }>('/gudang/tool-borrowing/employees', { method: 'POST', body: JSON.stringify(data) }),
  updateEmployee: (id: number, data: { name?: string; isActive?: boolean }) => request<ToolEmployee & { qrBerubah: boolean }>(`/gudang/tool-borrowing/employees/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteEmployee: (id: number) => request<{ message: string }>(`/gudang/tool-borrowing/employees/${id}`, { method: 'DELETE' }),
  createEmployeeAccount: (id: number) => request<{ accountStatus: 'DIBUAT' }>(`/gudang/tool-borrowing/employees/${id}/account`, { method: 'POST' }),
  myLoans: () => request<MyToolLoan[]>('/gudang/tool-borrowing/my-loans'),
  notifSetting: () => request<{ grup: ToolNotifGroup | null; waAktif: boolean }>('/gudang/tool-borrowing/notif-wa'),
  notifGroups: () => request<ToolNotifGroup[]>('/gudang/tool-borrowing/notif-wa/groups'),
  saveNotifGroup: (grup: ToolNotifGroup | null) => request<{ grup: ToolNotifGroup | null }>('/gudang/tool-borrowing/notif-wa', { method: 'PATCH', body: JSON.stringify(grup ?? {}) }),
  testNotif: () => request<{ ok: true }>('/gudang/tool-borrowing/notif-wa/test', { method: 'POST' }),
  qrBlob: async (id: number) => {
    const response = await fetch(`${API_URL}/gudang/tool-borrowing/employees/${id}/qr`, { headers: auth() });
    if (!response.ok) throw new Error('Gagal membuat QR karyawan');
    return response.blob();
  },
  inspectionTemplates: () => request<ToolInspectionTemplate[]>('/gudang/tool-borrowing/inspection-templates'),
  tools: (owner?: string) => request<ToolAsset[]>(`/gudang/tool-borrowing/tools${owner ? `?owner=${owner}` : ''}`),
  createTool: (data: { owner: string; code: string; name: string; inspectionType: string }) => request<ToolAsset>('/gudang/tool-borrowing/tools', { method: 'POST', body: JSON.stringify(data) }),
  updateToolInspection: (id: number, inspectionType: string) => request<ToolAsset>(`/gudang/tool-borrowing/tools/${id}`, { method: 'PATCH', body: JSON.stringify({ inspectionType }) }),
  updateTool: (id: number, data: { owner?: string; code?: string; name?: string; inspectionType?: string; status?: string }) => request<ToolAsset>(`/gudang/tool-borrowing/tools/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteTool: (id: number) => request<{ permanen: boolean; message: string }>(`/gudang/tool-borrowing/tools/${id}`, { method: 'DELETE' }),
  borrow: (id: number, data: ToolIdentity & { inspection: ToolInspectionInput }) => request(`/gudang/tool-borrowing/tools/${id}/borrow`, { method: 'POST', body: JSON.stringify(data) }),
  returnTool: (id: number, data: ToolIdentity & { condition: string; note: string }) => request(`/gudang/tool-borrowing/tools/${id}/return`, { method: 'POST', body: JSON.stringify(data) }),
  history: () => request<ToolLoan[]>('/gudang/tool-borrowing/history'),
  updateHistory: (id: number, data: { borrowedAt: string; returnedAt: string | null; returnCondition: 'GOOD' | 'DAMAGED' | 'LOST' | null; returnNote: string | null }) => request<ToolLoan>(`/gudang/tool-borrowing/history/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteHistory: (id: number) => request<{ message: string }>(`/gudang/tool-borrowing/history/${id}`, { method: 'DELETE' }),
};
