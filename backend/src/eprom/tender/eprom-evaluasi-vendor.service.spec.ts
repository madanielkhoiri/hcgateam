import { BadRequestException } from '@nestjs/common';
import { EpromEvaluasiVendorService } from './eprom-evaluasi-vendor.service';

const complete = { adminScore: 10, hseScore: 10, response: 'ikut', invitationDate: '2026-01-01', responseDate: '2026-01-02', durationDays: 10, sphRounds: [{ deadline: '2026-01-03', receivedAt: '2026-01-02', value: 100, verification: 'yes' }], presentation: { method: 10, hsePresentation: 10, finance: 10, warranty: 10, experience: 10, boq: 10, organization: 10, equipmentReadiness: 10, workSchedule: 10, mobilization: 10, riskMitigation: 10, progressReporting: 10 }, manpowerOffered: 10, localWorkers: 8 };
function service(tender: any) {
  const prisma: any = { tenderProcess: { findUnique: jest.fn().mockResolvedValue(tender) } };
  return new EpromEvaluasiVendorService(prisma, {} as any, {} as any);
}

describe('EpromEvaluasiVendorService - format Revisi 16', () => {
  it('menghitung ranking lengkap menjadi 100', async () => {
    const evaluasi = { vendorId: 1, evaluasiData: complete, dokumenAdminFiles: ['a.pdf'], dokumenHseFiles: ['h.pdf'] };
    const hasil = await service({ id: 1, namaTender: 'Tender', jenisTender: 'VENDOR', evaluasiConfig: { manpowerRequirement: 10 }, undangan: [{ vendorId: 1, vendor: { id: 1, namaVendor: 'PT A' } }], evaluasiVendor: [evaluasi] }).daftar(1);
    expect(hasil.vendors[0]).toMatchObject({ eligible: true, score: 100, localPercent: 80 });
  });

  describe('ubah oleh penilai yang penilaiannya sudah FINAL', () => {
    function siapkan(role: string) {
      const tender = { id: 1, namaTender: 'Tender', jenisTender: 'VENDOR', evaluasiConfig: {}, sph: [], undangan: [{ vendorId: 1, vendor: { id: 1, namaVendor: 'PT A' } }], evaluasiVendor: [], evaluasiPenilai: [{ id: 9, vendorId: 1, userId: 5, status: 'FINAL', data: { adminScore: 8 } }] };
      const upsertPenilai = jest.fn();
      const upsertBersama = jest.fn((args: any) => args);
      const prisma: any = {
        tenderProcess: { findUnique: jest.fn().mockResolvedValue(tender), update: jest.fn() },
        evaluasiVendor: { findUnique: jest.fn().mockResolvedValue({ evaluasiData: { durationDays: 10 }, dokumenAdminFiles: [], dokumenHseFiles: [] }), upsert: upsertBersama },
        evaluasiVendorPenilai: { upsert: upsertPenilai },
        $transaction: jest.fn().mockResolvedValue([]),
      };
      const svc = new EpromEvaluasiVendorService(prisma, {} as any, {} as any);
      return { svc, upsertPenilai, upsertBersama };
    }

    it('pengelola tender tetap bisa memperbarui SPH/durasi, nilai pribadinya tidak diubah', async () => {
      const { svc, upsertPenilai, upsertBersama } = siapkan('ADMIN');
      await svc.ubah(1, 1, { data: { durationDays: 20, adminScore: 1 } }, { id: 5, role: 'ADMIN' as any });
      expect(upsertBersama.mock.calls[0][0].update.evaluasiData).toMatchObject({ durationDays: 20 });
      expect(upsertPenilai).not.toHaveBeenCalled();
    });

    it('penilai biasa (Karyawan) tetap ditolak', async () => {
      const { svc } = siapkan('KARYAWAN');
      await expect(svc.ubah(1, 1, { data: { adminScore: 1 } }, { id: 5, role: 'KARYAWAN' as any })).rejects.toThrow(/sudah difinalisasi/);
    });
  });

  it('rata-rata penilai FINAL ikut menghitung format lama: D Ya/Tidak (true=10) dan C skala 100', async () => {
    const bersama = { response: 'ikut', durationDays: 10, sphRounds: [{ value: 100, verification: 'yes' }] };
    const presYa = Object.fromEntries(Object.keys(complete.presentation).map((k) => [k, true]));
    const hasil = await service({
      id: 1, namaTender: 'Tender', jenisTender: 'VENDOR', evaluasiConfig: {}, sph: [],
      undangan: [{ vendorId: 1, vendor: { id: 1, namaVendor: 'PT A' } }],
      evaluasiVendor: [{ vendorId: 1, evaluasiData: bersama, dokumenAdminFiles: [], dokumenHseFiles: [] }],
      evaluasiPenilai: [{ vendorId: 1, userId: 7, status: 'FINAL', namaSnapshot: 'Rachmat', data: { adminScore: 80, hseScore: 100, presentation: presYa } }],
    }).daftar(1);
    expect(hasil.vendors[0].aggregateData).toMatchObject({ adminScore: 8, hseScore: 10 });
    expect(Object.values(hasil.vendors[0].aggregateData.presentation as Record<string, number>).every((v) => v === 10)).toBe(true);
    expect(hasil.vendors[0].score).toBeCloseTo(98, 5);
  });

  it('vendor yang belum memasukkan SPH tidak menahan nilai harga & durasi vendor lain', async () => {
    const hasil = await service({
      id: 1, namaTender: 'Tender', jenisTender: 'VENDOR', evaluasiConfig: {}, sph: [],
      undangan: [{ vendorId: 1, vendor: { id: 1, namaVendor: 'PT A' } }, { vendorId: 2, vendor: { id: 2, namaVendor: 'PT Tanpa SPH' } }],
      evaluasiVendor: [
        { vendorId: 1, evaluasiData: complete, dokumenAdminFiles: [], dokumenHseFiles: [] },
        { vendorId: 2, evaluasiData: { response: 'ikut', sphRounds: [{ value: undefined, verification: 'pending' }] }, dokumenAdminFiles: [], dokumenHseFiles: [] },
      ],
    }).daftar(1);
    const a = hasil.vendors.find((v: any) => v.vendorId === 1);
    expect(a).toMatchObject({ eligible: true, score: 100 });
  });

  it('menolak evaluasi untuk tender internal', async () => {
    await expect(service({ id: 1, jenisTender: 'INTERNAL' }).daftar(1)).rejects.toBeInstanceOf(BadRequestException);
  });
});
