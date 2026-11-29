'use client';

// ==================================================
// FILE: frontend/src/app/ga/peminjaman-alat/notifikasi/page.tsx
// FUNGSI: (Admin) Pilih grup WA penerima notifikasi alat yang dipinjam
// lebih dari 1 x 24 jam dan belum dikembalikan. Daftar grup diambil dari
// Fonnte (nomor WA pengirim GA harus jadi anggota grup).
// ==================================================

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BellRing, RefreshCw, Send } from 'lucide-react';
import { getStoredUser } from '@/lib/access-control';
import { isAdminPeminjaman } from '@/components/tool-borrowing/akses';
import { toolBorrowingApi, type ToolNotifGroup } from '@/lib/tool-borrowing-api';
import tp from '@/components/transport/transport.module.css';
import tb from '@/components/tool-borrowing/tool-borrowing.module.css';

export default function NotifikasiWaPeminjaman() {
  const router = useRouter();
  const [grup, setGrup] = useState<ToolNotifGroup | null>(null);
  const [waAktif, setWaAktif] = useState(true);
  const [daftar, setDaftar] = useState<ToolNotifGroup[] | null>(null);
  const [pilihan, setPilihan] = useState('');
  const [busy, setBusy] = useState<'' | 'ambil' | 'simpan' | 'tes'>('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!isAdminPeminjaman(getStoredUser())) { router.replace('/ga/peminjaman-alat/monitoring'); return; }
    toolBorrowingApi.notifSetting()
      .then((data) => { setGrup(data.grup); setWaAktif(data.waAktif); setPilihan(data.grup?.id ?? ''); })
      .catch((caught) => setError(caught instanceof Error ? caught.message : 'Gagal memuat pengaturan'));
  }, [router]);

  async function jalankan(jenis: 'ambil' | 'simpan' | 'tes', aksi: () => Promise<void>) {
    setBusy(jenis); setError(''); setSuccess('');
    try { await aksi(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Gagal memproses'); }
    finally { setBusy(''); }
  }

  const ambilGrup = () => jalankan('ambil', async () => {
    const rows = await toolBorrowingApi.notifGroups();
    setDaftar(rows);
    if (!rows.length) setError('Nomor WA pengirim GA belum tergabung di grup mana pun. Masukkan nomor itu ke grup tujuan, lalu ambil ulang.');
  });

  const simpan = () => jalankan('simpan', async () => {
    const dipilih = (daftar ?? []).find((item) => item.id === pilihan) ?? (grup?.id === pilihan ? grup : null);
    const hasil = await toolBorrowingApi.saveNotifGroup(dipilih);
    setGrup(hasil.grup);
    setSuccess(hasil.grup ? `Notifikasi akan dikirim ke grup "${hasil.grup.nama}".` : 'Notifikasi grup WA dimatikan.');
  });

  const tes = () => jalankan('tes', async () => {
    await toolBorrowingApi.testNotif();
    setSuccess('Pesan tes terkirim. Cek grup WA.');
  });

  const opsi = daftar ?? (grup ? [grup] : []);

  return (
    <section>
      <div className={tp.hero}>
        <div>
          <span className={tp.heroIcon}><BellRing /></span>
          <div>
            <h1>Notifikasi WA Keterlambatan</h1>
            <p>Alat yang dipinjam lebih dari 1 × 24 jam dan belum dikembalikan dilaporkan ke grup WA. Dicek tiap jam, diulang tiap 24 jam selama belum kembali.</p>
          </div>
        </div>
      </div>

      {!waAktif && <p className={tp.pageError}>Token Fonnte (FONNTE_TOKEN) belum diisi di server, jadi notifikasi WA belum bisa dikirim.</p>}
      {error && <p className={tp.pageError}>{error}</p>}
      {success && <p className={tb.pageSuccess}>{success}</p>}

      <div className={tp.tablePanel} style={{ padding: 18 }}>
        <div className={tp.tableTitle}><h3>Grup Tujuan</h3><span>{grup ? `Aktif: ${grup.nama}` : 'Belum dipilih (notifikasi mati)'}</span></div>
        <div className={tp.filterPanel} style={{ gridTemplateColumns: 'minmax(220px, 1fr) auto auto auto', marginTop: 12 }}>
          <select value={pilihan} onChange={(e) => setPilihan(e.target.value)} aria-label="Pilih grup WA">
            <option value="">— Tidak ada (matikan notifikasi) —</option>
            {opsi.map((item) => <option key={item.id} value={item.id}>{item.nama}</option>)}
          </select>
          <button type="button" onClick={() => void ambilGrup()} disabled={!!busy}><RefreshCw size={14} /> {busy === 'ambil' ? 'Mengambil...' : 'Ambil daftar grup'}</button>
          <button type="button" className={tp.primary} onClick={() => void simpan()} disabled={!!busy || (pilihan === (grup?.id ?? ''))}>{busy === 'simpan' ? 'Menyimpan...' : 'Simpan'}</button>
          <button type="button" onClick={() => void tes()} disabled={!!busy || !grup}><Send size={14} /> {busy === 'tes' ? 'Mengirim...' : 'Kirim tes'}</button>
        </div>
        <p className={tb.subText} style={{ marginTop: 10 }}>
          Syarat: nomor WA pengirim notifikasi GA harus menjadi anggota grup tujuan. Klik &quot;Ambil daftar grup&quot; untuk memuat grup yang diikuti nomor tersebut.
        </p>
      </div>
    </section>
  );
}
