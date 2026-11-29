'use client';

// ==================================================
// FILE: frontend/src/app/ga/peminjaman-alat/kembali/page.tsx
// FUNGSI: Menu "Pengembalian" untuk Helper GA - hanya alat yang sedang
// dipinjam Helper yang login. Kosong bila tidak ada pinjaman. Lewat
// 1 x 24 jam ditandai Terlambat (notifikasi grup WA dikirim backend).
// ==================================================

import { useEffect, useState } from 'react';
import { Clock3, PackageCheck, Undo2 } from 'lucide-react';
import { getStoredUser } from '@/lib/access-control';
import { formatTanggalWaktu } from '@/lib/format-tanggal';
import { LoanModal } from '@/components/tool-borrowing/tool-borrowing-modals';
import { toolBorrowingApi, type MyToolLoan, type ToolAsset } from '@/lib/tool-borrowing-api';
import tp from '@/components/transport/transport.module.css';
import tb from '@/components/tool-borrowing/tool-borrowing.module.css';
import hp from '@/components/tool-borrowing/helper.module.css';

const JAM = 60 * 60 * 1000;

function lama(ms: number) {
  const totalJam = Math.max(0, Math.floor(ms / JAM));
  if (totalJam < 1) return 'kurang dari 1 jam';
  const hari = Math.floor(totalJam / 24);
  const jam = totalJam % 24;
  return [hari ? `${hari} hari` : '', jam ? `${jam} jam` : ''].filter(Boolean).join(' ');
}

export default function PengembalianHelper() {
  const [loans, setLoans] = useState<MyToolLoan[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<MyToolLoan | null>(null);
  const [diri, setDiri] = useState<{ nrp: string; name: string } | null>(null);
  const [sekarang, setSekarang] = useState(() => Date.now());

  async function load() {
    setLoading(true); setError('');
    try { setLoans(await toolBorrowingApi.myLoans()); setSekarang(Date.now()); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Gagal memuat data'); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    const user = getStoredUser();
    if (user) setDiri({ nrp: String(user.nrp || user.username || ''), name: user.name.toUpperCase() });
    void load();
    // Lama pinjam & tanda terlambat diperbarui tiap menit.
    const timer = window.setInterval(() => setSekarang(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  /** LoanModal memakai bentuk ToolAsset; peminjam = pinjaman ini. */
  const sebagaiAlat = (loan: MyToolLoan): ToolAsset => ({
    ...loan.tool,
    inspectionKey: '',
    loans: [{ id: loan.id, borrowedAt: loan.borrowedAt, borrower: loan.borrower }],
  });

  return (
    <section>
      <div className={tp.hero}>
        <div>
          <span className={tp.heroIcon}><Undo2 /></span>
          <div>
            <h1>Pengembalian Alat</h1>
            <p>Alat yang sedang Anda pinjam. Kembalikan paling lambat 1 × 24 jam sejak dipinjam.</p>
          </div>
        </div>
      </div>

      {error && <p className={tp.pageError}>{error}</p>}
      {success && <p className={tb.pageSuccess}>{success}</p>}

      {loans.length ? (
        <div className={hp.grid}>
          {loans.map((loan) => {
            const durasi = sekarang - new Date(loan.borrowedAt).getTime();
            const telat = durasi > 24 * JAM;
            return (
              <article key={loan.id} className={`${hp.card} ${telat ? hp.cardLate : ''}`}>
                <div className={hp.cardTop}>
                  <span className={`${hp.icon} ${telat ? hp.iconLate : ''}`}><Clock3 size={20} /></span>
                  <div><strong>{loan.tool.name}</strong><small>{loan.tool.code}</small></div>
                </div>
                <div className={hp.meta}>
                  <span className={hp.chip}>Tim {loan.tool.owner === 'ELECTRIC' ? 'Electric' : 'GA'}</span>
                  <span className={`${hp.chip} ${telat ? hp.chipLate : ''}`}>{telat ? 'Terlambat' : 'Dipinjam'}</span>
                </div>
                <p className={hp.info}>
                  Dipinjam {formatTanggalWaktu(loan.borrowedAt)}<br />
                  Lama pinjam: <b>{lama(durasi)}</b>
                </p>
                <button type="button" className={`${hp.action} ${hp.actionReturn}`} disabled={!diri} onClick={() => { setSuccess(''); setTarget(loan); }}>Kembalikan</button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className={hp.kosong}>
          <PackageCheck size={34} />
          <strong>{loading ? 'Memuat...' : 'Tidak ada alat yang sedang Anda pinjam'}</strong>
        </div>
      )}

      {target && diri && <LoanModal
        tool={sebagaiAlat(target)}
        mode="return"
        diriSendiri={diri}
        templateTitle=""
        onClose={() => setTarget(null)}
        onDone={async (message) => { setTarget(null); setSuccess(message); await load(); }}
      />}
    </section>
  );
}
