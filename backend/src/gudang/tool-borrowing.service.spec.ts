import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ToolBorrowingService } from './tool-borrowing.service';
import { resolveInspectionKey, templateByKey } from './tool-inspection-templates';

describe('resolveInspectionKey', () => {
  it.each([
    ['MESIN GERINDA TANGAN', 'MESIN_GERINDA'],
    ['BOR CORDLESS MAKITA', 'BOR_CORDLESS'],
    ['GUNTING TASO', 'GUNTING_TASO'],
    ['GUNTING BESI 24"', 'GUNTING_BESI'],
    ['BODY HARNESS DOUBLE LANYARD', 'BODY_HARNESS'],
    ['MULTIMETER', 'UMUM'],
  ])('%s -> %s', (name, key) => {
    expect(resolveInspectionKey(null, name)).toBe(key);
  });

  it('pilihan Master Alat mengalahkan tebakan nama', () => {
    expect(resolveInspectionKey('SCAFFOLDING', 'MESIN GERINDA')).toBe('SCAFFOLDING');
  });
});

describe('ToolBorrowingService.borrow', () => {
  const employee = { id: 5, nrp: '12345', name: 'BUDI', isActive: true };
  const tool = { id: 9, name: 'MESIN GERGAJI', inspectionType: null, isActive: true };
  const items = templateByKey('MESIN_GERGAJI')!.items;

  function setup() {
    const tx = {
      toolAsset: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      toolLoan: { create: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)) },
    };
    const prisma = {
      toolBorrowEmployee: { findUnique: jest.fn().mockResolvedValue(employee) },
      toolAsset: { findUnique: jest.fn().mockResolvedValue(tool) },
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    const access = { wajibGudang: jest.fn() };
    const service = new ToolBorrowingService(prisma as never, access as never);
    return { service, tx };
  }
  const actor = { id: 1, role: UserRole.GUDANG, nama: 'Petugas' };

  it('NRP manual + inspeksi lengkap menyimpan metode MANUAL dan hasil inspeksi', async () => {
    const { service, tx } = setup();
    await service.borrow(actor, 9, {
      nrp: '12345',
      inspection: { items: items.map(() => ({ condition: 'BAIK' })) },
    });
    const data = tx.toolLoan.create.mock.calls[0][0].data;
    expect(data.borrowMethod).toBe('MANUAL');
    expect(data.borrowInspection.templateKey).toBe('MESIN_GERGAJI');
    expect(data.borrowInspection.items).toHaveLength(items.length);
    expect(data.borrowInspection.inspectedBy).toEqual({ nrp: '12345', name: 'BUDI' });
  });

  it('menolak bila inspeksi belum lengkap', async () => {
    const { service } = setup();
    await expect(
      service.borrow(actor, 9, { nrp: '12345', inspection: { items: [{ condition: 'BAIK' }] } }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('menolak butir Tidak Baik tanpa kode bahaya dan menolak kode H', async () => {
    const { service } = setup();
    const tanpaKode = items.map((_, i) => ({ condition: i === 0 ? 'TIDAK_BAIK' : 'BAIK' }));
    await expect(service.borrow(actor, 9, { nrp: '12345', inspection: { items: tanpaKode } }))
      .rejects.toThrow(/kode bahaya/);
    const kodeH = items.map((_, i) => (i === 0 ? { condition: 'TIDAK_BAIK', hazardCode: 'H' } : { condition: 'BAIK' }));
    await expect(service.borrow(actor, 9, { nrp: '12345', inspection: { items: kodeH } }))
      .rejects.toThrow(/tidak boleh dipinjam/);
  });

  it('wajib scan QR atau isi NRP', async () => {
    const { service } = setup();
    await expect(service.borrow(actor, 9, { inspection: { items: [] } })).rejects.toThrow(/Scan QR atau isi NRP/);
  });
});

describe('ToolBorrowingService — Helper GA', () => {
  const employee = { id: 5, nrp: '777', name: 'HELPER SATU', isActive: true };
  const tool = { id: 9, name: 'MESIN GERGAJI', inspectionType: null, isActive: true };
  const items = templateByKey('MESIN_GERGAJI')!.items;
  const helper = { id: 40, role: UserRole.HELPER_GA, nama: 'HELPER SATU', nrp: '777', username: '777' };

  function setup(overrides: { employee?: unknown; userAda?: unknown } = {}) {
    const tx = {
      toolAsset: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn() },
      toolLoan: {
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
        findFirst: jest.fn(),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
      },
    };
    const prisma = {
      toolBorrowEmployee: {
        findUnique: jest.fn().mockResolvedValue('employee' in overrides ? overrides.employee : employee),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, isActive: true, ...data })),
      },
      toolAsset: { findUnique: jest.fn().mockResolvedValue(tool) },
      toolLoan: { findMany: jest.fn().mockResolvedValue([]) },
      user: {
        findFirst: jest.fn().mockResolvedValue(overrides.userAda ?? null),
        create: jest.fn().mockResolvedValue({ id: 99 }),
      },
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    // Aturan asli GudangAksesService: Helper GA bukan petugas Gudang.
    const access = { wajibGudang: jest.fn((role: UserRole) => { if (role === UserRole.HELPER_GA) throw new Error('bukan gudang'); }) };
    const service = new ToolBorrowingService(prisma as never, access as never);
    return { service, tx, prisma, access };
  }

  it('Helper meminjam atas nama sendiri (NRP dari akun), NRP di body diabaikan', async () => {
    const { service, tx, prisma, access } = setup();
    await service.borrow(helper, 9, { nrp: '999', inspection: { items: items.map(() => ({ condition: 'BAIK' })) } });
    expect(access.wajibGudang).not.toHaveBeenCalledWith(UserRole.HELPER_GA);
    expect(prisma.toolBorrowEmployee.findUnique).toHaveBeenCalledWith({ where: { nrp: '777' } });
    const data = tx.toolLoan.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ borrowerId: 5, borrowMethod: 'AKUN', borrowedByUserId: 40 });
  });

  it('Helper tidak bisa mengembalikan alat yang dipinjam orang lain', async () => {
    const { service, tx } = setup();
    tx.toolLoan.findFirst.mockResolvedValue({ id: 3, borrowerId: 8, borrower: { nrp: '888', name: 'LAIN' } });
    await expect(service.returnTool(helper, 9, { condition: 'GOOD' })).rejects.toThrow(/Identitas tidak sesuai/);
  });

  it('Helper yang NRP-nya belum terdaftar ditolak dengan pesan jelas', async () => {
    const { service } = setup({ employee: null });
    await expect(service.borrow(helper, 9, { inspection: { items: [] } })).rejects.toThrow(/belum terdaftar aktif/);
  });

  it('Helper tidak bisa membuka menu Admin (Database Karyawan & QR)', async () => {
    const { service } = setup();
    await expect(service.listEmployees(helper)).rejects.toThrow();
  });

  it('Pengembalian: daftar hanya pinjaman aktif milik Helper sendiri', async () => {
    const { service, prisma } = setup();
    await service.myLoans(helper);
    expect(prisma.toolLoan.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { borrowerId: 5, returnedAt: null } }));
  });

  it('Admin menambah NRP + nama otomatis membuat akun Helper GA (username & password = NRP)', async () => {
    const { service, prisma } = setup({ employee: null });
    const hasil = await service.createEmployee({ id: 1, role: UserRole.ADMIN }, { nrp: '555', name: 'helper baru' });
    expect(hasil.accountStatus).toBe('DIBUAT');
    const data = prisma.user.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ username: '555', nrp: '555', name: 'HELPER BARU', role: UserRole.HELPER_GA, accessKeys: ['GA_AKTIVITAS_HARIAN'] });
    expect(data.passwordHash).not.toBe('555');
  });

  it('NRP yang sudah punya akun tidak dibuat akun dobel', async () => {
    const { service, prisma } = setup({ employee: null, userAda: { id: 3, role: UserRole.KARYAWAN } });
    const hasil = await service.createEmployee({ id: 1, role: UserRole.ADMIN }, { nrp: '555', name: 'X' });
    expect(hasil.accountStatus).toBe('SUDAH_ADA');
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});

describe('ToolBorrowingService — CRUD Master Alat & Karyawan', () => {
  const admin = { id: 1, role: UserRole.ADMIN, nama: 'Admin' };
  const alat = { id: 9, owner: 'GA', code: 'GRG-01', name: 'MESIN GERGAJI', status: 'AVAILABLE', inspectionType: null, isActive: true };

  function setup(o: { tool?: unknown; bentrok?: unknown; employee?: unknown; pinjamAktif?: number } = {}) {
    const prisma = {
      toolAsset: {
        findUnique: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve(where.owner_code ? (o.bentrok ?? null) : (o.tool ?? { ...alat, _count: { loans: 0 } })),
        ),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...alat, ...data })),
        delete: jest.fn().mockResolvedValue({}),
      },
      toolBorrowEmployee: {
        findUnique: jest.fn().mockResolvedValue(
          o.employee ?? { id: 5, nrp: '777', name: 'LAMA', isActive: true, _count: { borrowings: 0, returns: 0 } },
        ),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 5, nrp: '777', name: 'LAMA', isActive: true, ...data })),
        delete: jest.fn().mockResolvedValue({}),
      },
      toolLoan: { count: jest.fn().mockResolvedValue(o.pinjamAktif ?? 0) },
    };
    const access = { wajibGudang: jest.fn() };
    return { service: new ToolBorrowingService(prisma as never, access as never), prisma };
  }

  it('edit alat: nama, kode, status Rusak -> Tersedia', async () => {
    const { service, prisma } = setup({ tool: { ...alat, status: 'DAMAGED' } });
    await service.updateTool(admin, 9, { code: 'grg-02', name: 'gergaji besar', status: 'AVAILABLE' });
    expect(prisma.toolAsset.update).toHaveBeenCalledWith({
      where: { id: 9 },
      data: { owner: 'GA', code: 'GRG-02', name: 'GERGAJI BESAR', status: 'AVAILABLE' },
    });
  });

  it('edit alat: kode bentrok ditolak, status alat dipinjam tidak bisa diubah manual', async () => {
    const a = setup({ bentrok: { id: 3, isActive: true } });
    await expect(a.service.updateTool(admin, 9, { code: 'X-1' })).rejects.toThrow('sudah terdaftar');
    const b = setup({ tool: { ...alat, status: 'BORROWED' } });
    await expect(b.service.updateTool(admin, 9, { status: 'AVAILABLE' })).rejects.toThrow('sedang dipinjam');
  });

  it('hapus alat: dipinjam ditolak, punya riwayat dinonaktifkan, tanpa riwayat dihapus permanen', async () => {
    const a = setup({ tool: { ...alat, status: 'BORROWED', _count: { loans: 1 } } });
    await expect(a.service.deleteTool(admin, 9)).rejects.toThrow('sedang dipinjam');
    const b = setup({ tool: { ...alat, _count: { loans: 4 } } });
    expect((await b.service.deleteTool(admin, 9)).permanen).toBe(false);
    expect(b.prisma.toolAsset.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { isActive: false } });
    const c = setup();
    expect((await c.service.deleteTool(admin, 9)).permanen).toBe(true);
    expect(c.prisma.toolAsset.delete).toHaveBeenCalled();
  });

  it('edit karyawan: nama berubah menandai QR harus dicetak ulang; nonaktif ditolak bila masih meminjam', async () => {
    const a = setup();
    const hasil = await a.service.updateEmployee(admin, 5, { name: 'baru' });
    expect(hasil.qrBerubah).toBe(true);
    const b = setup({ pinjamAktif: 2 });
    await expect(b.service.updateEmployee(admin, 5, { isActive: false })).rejects.toThrow('masih meminjam');
  });

  it('hapus karyawan: punya riwayat ditolak, tanpa riwayat dihapus', async () => {
    const a = setup({ employee: { id: 5, nrp: '777', name: 'X', _count: { borrowings: 1, returns: 0 } } });
    await expect(a.service.deleteEmployee(admin, 5)).rejects.toThrow('Nonaktifkan');
    const b = setup();
    await b.service.deleteEmployee(admin, 5);
    expect(b.prisma.toolBorrowEmployee.delete).toHaveBeenCalledWith({ where: { id: 5 } });
  });

  it('bukan Admin tidak bisa edit/hapus', async () => {
    const { service } = setup();
    const gudang = { id: 2, role: UserRole.GUDANG };
    await expect(service.deleteTool(gudang as never, 9)).rejects.toThrow('Admin');
    await expect(service.updateEmployee(gudang as never, 5, { name: 'x' })).rejects.toThrow('Admin');
  });
});
