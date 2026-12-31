'use client';

import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ClipboardCheck, History, Pencil, Save, Trash2, X } from 'lucide-react';
import { getStoredUser } from '@/lib/access-control';
import { isAdminPeminjaman } from '@/components/tool-borrowing/akses';
import { CONDITION, InspectionView, METODE } from '@/components/tool-borrowing/tool-borrowing-modals';
import { toolBorrowingApi, type ToolLoan } from '@/lib/tool-borrowing-api';
import tp from '@/components/transport/transport.module.css';
import tb from '@/components/tool-borrowing/tool-borrowing.module.css';

import { formatTanggal } from '@/lib/format-tanggal';
const waktu = (value: string) => formatTanggal(new Date(value), { waktu: true });
const waktuInput = (value: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export default function RiwayatPeminjaman() {
  const router = useRouter();
  const [rows, setRows] = useState<ToolLoan[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [lihat, setLihat] = useState<ToolLoan | null>(null);
  const [editRow, setEditRow] = useState<ToolLoan | null>(null);
  const [borrowedAt, setBorrowedAt] = useState('');
  const [returnedAt, setReturnedAt] = useState('');
  const [returnCondition, setReturnCondition] = useState('');
  const [returnNote, setReturnNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdminPeminjaman(getStoredUser())) { router.replace('/ga/peminjaman-alat/monitoring'); return; }
    toolBorrowingApi.history()
      .then(setRows)
      .catch((caught) => setError(caught instanceof Error ? caught.message : 'Gagal memuat riwayat'))
      .finally(() => setLoading(false));
  }, [router]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) =>
      (status === 'ALL' || (status === 'ACTIVE' ? !row.returnedAt : Boolean(row.returnedAt))) &&
      (!q || `${row.tool.code} ${row.tool.name} ${row.borrower.nrp} ${row.borrower.name}`.toLowerCase().includes(q)));
  }, [rows, search, status]);

  function editHistory(row: ToolLoan) {
    setError('');
    setEditRow(row);
    setBorrowedAt(waktuInput(row.borrowedAt));
    setReturnedAt(waktuInput(row.returnedAt));
    setReturnCondition(row.returnCondition ?? '');
    setReturnNote(row.returnNote ?? '');
  }

  async function saveHistory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editRow || !borrowedAt) return;
    if (returnedAt && !returnCondition) {
      setError('Pilih kondisi alat saat dikembalikan.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const updated = await toolBorrowingApi.updateHistory(editRow.id, {
        borrowedAt: new Date(borrowedAt).toISOString(),
        returnedAt: returnedAt ? new Date(returnedAt).toISOString() : null,
        returnCondition: returnedAt ? returnCondition as 'GOOD' | 'DAMAGED' | 'LOST' : null,
        returnNote: returnNote.trim() || null,
      });
      setRows((current) => current.map((row) => row.id === updated.id ? updated : row).sort((a, b) => new Date(b.borrowedAt).getTime() - new Date(a.borrowedAt).getTime()));
      setEditRow(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Riwayat gagal diperbarui');
    } finally {
      setSaving(false);
    }
  }

  async function deleteHistory(row: ToolLoan) {
    if (!window.confirm(`Hapus riwayat peminjaman ${row.tool.code} oleh ${row.borrower.name}? Status alat akan disesuaikan dengan riwayat tersisa.`)) return;
    setError('');
    try {
      await toolBorrowingApi.deleteHistory(row.id);
      setRows((current) => current.filter((item) => item.id !== row.id));
      if (lihat?.id === row.id) setLihat(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Riwayat gagal dihapus');
    }
  }

  return (
    <section>
      <div className={tp.hero}>
        <div>
          <span className={tp.heroIcon}><History /></span>
          <div>
            <h1>Riwayat &amp; Inspeksi</h1>
            <p>Riwayat peminjaman dan pengembalian. Buka lembar ceklist inspeksi (format PDF HCGA-94) dari kolom Inspeksi.</p>
          </div>
        </div>
      </div>

      {error && <p className={tp.pageError}>{error}</p>}

      <div className={tp.filterPanel} style={{ gridTemplateColumns: 'minmax(200px, 1fr) minmax(150px, 200px) auto' }}>
        <input placeholder="Cari kode, alat, NRP, atau nama..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Cari riwayat" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter status"><option value="ALL">Semua</option><option value="ACTIVE">Masih dipinjam</option><option value="DONE">Sudah kembali</option></select>
        <button type="button" onClick={() => { setSearch(''); setStatus('ALL'); }}>Reset</button>
      </div>

      <div className={tp.tablePanel}>
        <div className={tp.tableTitle}><h3>Riwayat Peminjaman</h3><span>Total {filtered.length} data</span></div>
        <div className={tp.tableScroll}>
          <table>
            <thead><tr><th>No</th><th>Tim</th><th>Alat</th><th>Peminjam</th><th>Waktu Pinjam</th><th>Metode</th><th>Inspeksi</th><th>Waktu Kembali</th><th>Kondisi</th><th>Aksi</th></tr></thead>
            <tbody>
              {filtered.map((row, index) => {
                const temuan = row.borrowInspection?.items.some((item) => item.condition === 'TIDAK_BAIK');
                return <tr key={row.id}>
                  <td>{index + 1}</td>
                  <td>{row.tool.owner}</td>
                  <td><b>{row.tool.code}</b><div className={tb.subText}>{row.tool.name}</div></td>
                  <td>{row.borrower.name}<div className={tb.subText}>NRP {row.borrower.nrp}</div></td>
                  <td>{waktu(row.borrowedAt)}</td>
                  <td>{row.borrowMethod ? METODE[row.borrowMethod] : '-'}</td>
                  <td>{row.borrowInspection
                    ? <button className={temuan ? tb.actionWarn : tb.actionSecondary} onClick={() => setLihat(row)}><ClipboardCheck size={14} /> {temuan ? 'Ada temuan' : 'Semua baik'}</button>
                    : <span className={tb.subText}>Belum ada</span>}</td>
                  <td>{row.returnedAt ? waktu(row.returnedAt) : '-'}</td>
                  <td>{row.returnCondition
                    ? <span className={`${tb.badge} ${row.returnCondition === 'GOOD' ? tb.available : tb.damaged}`}>{CONDITION[row.returnCondition]}</span>
                    : <span className={`${tb.badge} ${tb.borrowed}`}>Dipinjam</span>}</td>
                  <td><div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className={tb.actionSecondary} title="Edit riwayat" aria-label={`Edit riwayat ${row.tool.code}`} onClick={() => editHistory(row)}><Pencil size={14} /></button>
                    <button type="button" className={tb.actionWarn} title="Hapus riwayat" aria-label={`Hapus riwayat ${row.tool.code}`} onClick={() => void deleteHistory(row)}><Trash2 size={14} /></button>
                  </div></td>
                </tr>;
              })}
              {!filtered.length && <tr><td colSpan={10} className={tp.empty}>{loading ? 'Memuat data...' : 'Belum ada riwayat.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {lihat?.borrowInspection && <InspectionView loan={lihat} result={lihat.borrowInspection} onClose={() => setLihat(null)} />}

      {editRow && <div className={tb.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setEditRow(null); }}>
        <form className={`${tb.modal} ${tb.modalWide}`} onSubmit={(event) => void saveHistory(event)}>
          <button type="button" className={tb.close} aria-label="Tutup" onClick={() => setEditRow(null)} disabled={saving}><X /></button>
          <div className={tb.modalHead}><span className={tb.modalIcon}><Pencil size={20} /></span><div><h2>Edit Riwayat Peminjaman</h2><p>{editRow.tool.code} · {editRow.tool.name} · {editRow.borrower.name}</p></div></div>
          <div className={tb.formRow}>
            <label style={{ flex: 1, display: 'grid', gap: 6 }}>Waktu Pinjam<input type="datetime-local" value={borrowedAt} onChange={(event) => setBorrowedAt(event.target.value)} required /></label>
            <label style={{ flex: 1, display: 'grid', gap: 6 }}>Waktu Kembali<input type="datetime-local" value={returnedAt} onChange={(event) => setReturnedAt(event.target.value)} /></label>
          </div>
          <label style={{ width: '100%', display: 'grid', gap: 6, textAlign: 'left' }}>Kondisi saat kembali
            <select value={returnCondition} onChange={(event) => setReturnCondition(event.target.value)} disabled={!returnedAt} required={Boolean(returnedAt)}>
              <option value="">Belum kembali</option><option value="GOOD">Baik</option><option value="DAMAGED">Rusak</option><option value="LOST">Hilang</option>
            </select>
          </label>
          <label style={{ width: '100%', display: 'grid', gap: 6, textAlign: 'left' }}>Catatan pengembalian<textarea value={returnNote} onChange={(event) => setReturnNote(event.target.value)} disabled={!returnedAt} placeholder="Catatan opsional" /></label>
          {error && <p className={tb.modalError}>{error}</p>}
          <div className={tb.modalActions}>
            <button type="button" className={tb.actionSecondary} onClick={() => setEditRow(null)} disabled={saving}><X size={14} />Batal</button>
            <button type="submit" className={tb.actionPrimary} disabled={saving}><Save size={14} />{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</button>
          </div>
        </form>
      </div>}
    </section>
  );
}
