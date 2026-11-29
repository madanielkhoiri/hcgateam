import { UserRole } from '@prisma/client';
import { ToolBorrowingNotifService, formatLama } from './tool-borrowing-notif.service';

const JAM = 60 * 60 * 1000;

function setup(opts: { grup?: string | null; rows?: unknown[]; kirim?: boolean; aktif?: boolean } = {}) {
  const prisma = {
    appSetting: {
      findUnique: jest.fn().mockResolvedValue(
        opts.grup === null ? null : { value: JSON.stringify({ id: opts.grup ?? '1203@g.us', nama: 'GA Team' }) },
      ),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    toolLoan: { findMany: jest.fn().mockResolvedValue(opts.rows ?? []), updateMany: jest.fn() },
  };
  const whatsapp = { aktif: opts.aktif ?? true, kirim: jest.fn().mockResolvedValue(opts.kirim ?? true), daftarGrup: jest.fn() };
  return { service: new ToolBorrowingNotifService(prisma as never, whatsapp as never), prisma, whatsapp };
}

const sekarang = new Date('2026-11-29T10:00:00Z');
const pinjaman = (id: number, jam: number) => ({
  id,
  borrowedAt: new Date(sekarang.getTime() - jam * JAM),
  tool: { code: `GA-00${id}`, name: 'BOR LISTRIK', owner: 'GA' },
  borrower: { nrp: '777', name: 'HELPER SATU' },
});

describe('ToolBorrowingNotifService.cekTerlambat', () => {
  it('menggabungkan semua alat terlambat dalam satu pesan ke grup lalu menandai sudah dinotif', async () => {
    const { service, prisma, whatsapp } = setup({ rows: [pinjaman(1, 26), pinjaman(2, 50)] });
    expect(await service.cekTerlambat(sekarang)).toBe(2);
    expect(whatsapp.kirim).toHaveBeenCalledTimes(1);
    const [tujuan, pesan] = whatsapp.kirim.mock.calls[0];
    expect(tujuan).toBe('1203@g.us');
    expect(pesan).toContain('PEMINJAMAN ALAT TERLAMBAT');
    expect(pesan).toContain('GA-001');
    expect(pesan).toContain('2 hari 2 jam');
    expect(prisma.toolLoan.updateMany).toHaveBeenCalledWith({ where: { id: { in: [1, 2] } }, data: { overdueNotifiedAt: sekarang } });
  });

  it('hanya mengambil pinjaman > 24 jam yang belum dinotif atau dinotif ~24 jam lalu', async () => {
    const { service, prisma } = setup();
    await service.cekTerlambat(sekarang);
    const where = prisma.toolLoan.findMany.mock.calls[0][0].where;
    expect(where.returnedAt).toBeNull();
    expect(where.borrowedAt.lte).toEqual(new Date(sekarang.getTime() - 24 * JAM));
    const ulang = where.OR[1].overdueNotifiedAt.lte as Date;
    expect(sekarang.getTime() - ulang.getTime()).toBeGreaterThan(23 * JAM);
    expect(sekarang.getTime() - ulang.getTime()).toBeLessThan(24 * JAM);
  });

  it('tidak menandai bila pengiriman gagal (dicoba lagi jam berikutnya)', async () => {
    const { service, prisma } = setup({ rows: [pinjaman(1, 30)], kirim: false });
    expect(await service.cekTerlambat(sekarang)).toBe(0);
    expect(prisma.toolLoan.updateMany).not.toHaveBeenCalled();
  });

  it('tidak melakukan apa-apa bila grup belum dipilih', async () => {
    const { service, prisma } = setup({ grup: null });
    expect(await service.cekTerlambat(sekarang)).toBe(0);
    expect(prisma.toolLoan.findMany).not.toHaveBeenCalled();
  });
});

describe('ToolBorrowingNotifService — pengaturan', () => {
  it('hanya Admin yang boleh mengatur grup', async () => {
    const { service } = setup();
    await expect(service.pengaturan({ id: 1, role: UserRole.HELPER_GA })).rejects.toThrow(/Admin/);
  });

  it('menolak ID grup yang bukan grup WA', async () => {
    const { service } = setup();
    await expect(service.simpanGrup({ id: 1, role: UserRole.ADMIN }, { id: '0812345' })).rejects.toThrow(/tidak valid/);
  });

  it('formatLama', () => {
    expect(formatLama(26 * JAM)).toBe('1 hari 2 jam');
    expect(formatLama(48 * JAM)).toBe('2 hari');
    expect(formatLama(5 * JAM)).toBe('5 jam');
  });
});
