'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Pencil, Plus, QrCode, Trash2, UserPlus, X } from 'lucide-react';
import { formatRole, getStoredUser } from '@/lib/access-control';
import { isAdminPeminjaman } from '@/components/tool-borrowing/akses';
import { toolBorrowingApi, type ToolEmployee } from '@/lib/tool-borrowing-api';
import tp from '@/components/transport/transport.module.css';
import tb from '@/components/tool-borrowing/tool-borrowing.module.css';

export default function DatabaseKaryawanQr() {
  const router = useRouter();
  const [rows, setRows] = useState<ToolEmployee[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ nrp: '', name: '' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editRow, setEditRow] = useState<ToolEmployee | null>(null);
  const [editForm, setEditForm] = useState({ name: '', isActive: true });
  const [hapusRow, setHapusRow] = useState<ToolEmployee | null>(null);

  async function load() {
    setLoading(true); setError('');
    try { setRows(await toolBorrowingApi.employees()); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Gagal memuat data'); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    if (!isAdminPeminjaman(getStoredUser())) { router.replace('/ga/peminjaman-alat/monitoring'); return; }
    void load();
  }, [router]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => !q || `${row.nrp} ${row.name}`.toLowerCase().includes(q));
  }, [rows, search]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setFormError('');
    try {
      const hasil = await toolBorrowingApi.createEmployee(form);
      setModal(false); setForm({ nrp: '', name: '' });
      setSuccess(hasil.accountStatus === 'DIBUAT'
        ? `Karyawan, QR unik, dan akun Helper GA berhasil dibuat. Login: username ${hasil.nrp}, password awal ${hasil.nrp}.`
        : `Karyawan dan QR unik berhasil dibuat. NRP ${hasil.nrp} sudah punya akun login (${formatRole(hasil.accountRole)}), jadi tidak dibuat akun baru.`);
      await load();
    } catch (caught) { setFormError(caught instanceof Error ? caught.message : 'Gagal menyimpan karyawan'); }
    finally { setBusy(false); }
  }

  async function simpanEdit(event: FormEvent) {
    event.preventDefault();
    if (!editRow) return;
    setBusy(true); setFormError(''); setSuccess('');
    try {
      const hasil = await toolBorrowingApi.updateEmployee(editRow.id, editForm);
      setSuccess(`Data ${hasil.nrp} - ${hasil.name} diperbarui.${hasil.qrBerubah ? ' Nama berubah, jadi QR lama tidak berlaku lagi: unduh & cetak ulang QR-nya.' : ''}`);
      setEditRow(null);
      await load();
    } catch (caught) { setFormError(caught instanceof Error ? caught.message : 'Gagal menyimpan perubahan'); }
    finally { setBusy(false); }
  }

  async function hapus() {
    if (!hapusRow) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      const hasil = await toolBorrowingApi.deleteEmployee(hapusRow.id);
      setSuccess(hasil.message);
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Gagal menghapus karyawan'); }
    finally { setHapusRow(null); setBusy(false); }
  }

  async function buatAkun(employee: ToolEmployee) {
    setError(''); setSuccess('');
    try {
      await toolBorrowingApi.createEmployeeAccount(employee.id);
      setSuccess(`Akun Helper GA untuk ${employee.name} dibuat. Login: username ${employee.nrp}, password awal ${employee.nrp}.`);
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Gagal membuat akun'); }
  }

  async function unduhQr(employee: ToolEmployee) {
    try {
      const blob = await toolBorrowingApi.qrBlob(employee.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `QR-${employee.nrp}-${employee.name}.svg`; anchor.click();
      URL.revokeObjectURL(url);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Gagal mengunduh QR'); }
  }

  return (
    <section>
      <div className={tp.hero}>
        <div>
          <span className={tp.heroIcon}><QrCode /></span>
          <div>
            <h1>Database Karyawan &amp; QR</h1>
            <p>Data NRP dan nama untuk QR peminjam. Menambah karyawan otomatis membuat akun login Helper GA (username &amp; password awal = NRP).</p>
          </div>
        </div>
        <div className={tp.heroActions}>
          <button className={tp.primary} onClick={() => { setFormError(''); setModal(true); }}><Plus /> Tambah Karyawan</button>
        </div>
      </div>

      {error && <p className={tp.pageError}>{error}</p>}
      {success && <p className={tb.pageSuccess}>{success}</p>}

      <div className={tp.filterPanel} style={{ gridTemplateColumns: 'minmax(220px, 420px) auto' }}>
        <input placeholder="Cari NRP atau nama..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Cari karyawan" />
        <button type="button" onClick={() => setSearch('')}>Reset</button>
      </div>

      <div className={tp.tablePanel}>
        <div className={tp.tableTitle}><h3>Data Karyawan</h3><span>Total {filtered.length} karyawan</span></div>
        <div className={tp.tableScroll}>
          <table>
            <thead><tr><th>No</th><th>NRP</th><th>Nama</th><th>Status</th><th>Akun Login</th><th>QR</th><th>Aksi</th></tr></thead>
            <tbody>
              {filtered.map((row, index) => <tr key={row.id}>
                <td>{index + 1}</td>
                <td><b>{row.nrp}</b></td>
                <td>{row.name}</td>
                <td><span className={`${tb.badge} ${row.isActive ? tb.available : tb.lost}`}>{row.isActive ? 'Aktif' : 'Nonaktif'}</span></td>
                <td>{row.account
                  ? <span className={`${tb.badge} ${row.account.isActive ? tb.available : tb.lost}`}>{formatRole(row.account.role)}{row.account.isActive ? '' : ' (nonaktif)'}</span>
                  : <button className={tb.actionSecondary} onClick={() => void buatAkun(row)}><UserPlus size={14} /> Buat Akun Helper</button>}</td>
                <td><button className={tb.actionSecondary} onClick={() => void unduhQr(row)}><Download size={14} /> Unduh QR</button></td>
                <td>
                  <div className={tp.actions}>
                    <button type="button" title="Edit karyawan" aria-label={`Edit ${row.nrp}`} onClick={() => { setFormError(''); setEditRow(row); setEditForm({ name: row.name, isActive: row.isActive }); }}><Pencil /></button>
                    <button type="button" title="Hapus karyawan" aria-label={`Hapus ${row.nrp}`} onClick={() => { setError(''); setHapusRow(row); }}><Trash2 /></button>
                  </div>
                </td>
              </tr>)}
              {!filtered.length && <tr><td colSpan={7} className={tp.empty}>{loading ? 'Memuat data...' : 'Belum ada karyawan.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {modal && <div className={tp.modalBack}>
        <form className={tp.modal} onSubmit={submit}>
          <header>
            <div><h2>Tambah Karyawan</h2><p>QR unik dan akun Helper GA dibuat otomatis dari NRP dan nama.</p></div>
            <button type="button" onClick={() => setModal(false)} aria-label="Tutup"><X /></button>
          </header>
          <div className={tp.formGrid}>
            <label>NRP<input required value={form.nrp} onChange={(e) => setForm((cur) => ({ ...cur, nrp: e.target.value }))} /></label>
            <label>Nama Karyawan<input required value={form.name} onChange={(e) => setForm((cur) => ({ ...cur, name: e.target.value }))} /></label>
          </div>
          {formError && <p className={tp.error}>{formError}</p>}
          <footer>
            <button type="button" onClick={() => setModal(false)}>Batal</button>
            <button className={tp.primary} disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan'}</button>
          </footer>
        </form>
      </div>}

      {editRow && <div className={tp.modalBack}>
        <form className={tp.modal} onSubmit={simpanEdit}>
          <header>
            <div><h2>Edit Karyawan</h2><p>NRP tidak bisa diubah karena menjadi username akun login. Bila NRP salah, hapus lalu daftarkan ulang.</p></div>
            <button type="button" onClick={() => setEditRow(null)} aria-label="Tutup"><X /></button>
          </header>
          <div className={tp.formGrid}>
            <label>NRP<input value={editRow.nrp} disabled /></label>
            <label>Status
              <select value={editForm.isActive ? '1' : '0'} onChange={(e) => setEditForm((cur) => ({ ...cur, isActive: e.target.value === '1' }))}>
                <option value="1">Aktif - boleh meminjam</option>
                <option value="0">Nonaktif - tidak bisa meminjam</option>
              </select>
            </label>
            <label style={{ gridColumn: '1/-1' }}>Nama Karyawan<input required value={editForm.name} onChange={(e) => setEditForm((cur) => ({ ...cur, name: e.target.value }))} /></label>
          </div>
          {editForm.name.trim().toUpperCase() !== editRow.name && <p style={{ margin: '0 20px 16px', fontSize: 12, color: '#a35a00' }}>Nama tercetak di QR. Setelah disimpan, QR lama tidak berlaku dan harus dicetak ulang.</p>}
          {formError && <p className={tp.error}>{formError}</p>}
          <footer>
            <button type="button" onClick={() => setEditRow(null)}>Batal</button>
            <button className={tp.primary} disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan'}</button>
          </footer>
        </form>
      </div>}

      {hapusRow && <div className={tp.modalBack}>
        <div className={tp.modal}>
          <header>
            <div><h2>Hapus Karyawan</h2><p>{hapusRow.nrp} - {hapusRow.name}</p></div>
            <button type="button" onClick={() => setHapusRow(null)} aria-label="Tutup"><X /></button>
          </header>
          <p style={{ margin: 0, padding: '18px 22px', fontSize: 13, lineHeight: 1.55 }}>
            Karyawan yang sudah pernah meminjam alat tidak bisa dihapus agar riwayat tetap utuh - gunakan Edit lalu ubah status menjadi Nonaktif.
            Akun login (bila ada) tidak ikut terhapus; nonaktifkan di Manajemen Akun bila perlu.
          </p>
          <footer>
            <button type="button" onClick={() => setHapusRow(null)}>Batal</button>
            <button type="button" className={tp.primary} style={{ background: '#d92d3f', borderColor: '#d92d3f' }} disabled={busy} onClick={() => void hapus()}>{busy ? 'Menghapus...' : 'Hapus'}</button>
          </footer>
        </div>
      </div>}
    </section>
  );
}
