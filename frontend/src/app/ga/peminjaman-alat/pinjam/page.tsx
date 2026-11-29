'use client';

// ==================================================
// FILE: frontend/src/app/ga/peminjaman-alat/pinjam/page.tsx
// FUNGSI: Menu "Peminjaman" untuk Helper GA - pilih alat yang tersedia,
// isi inspeksi, lalu pinjam atas nama sendiri (NRP dari akun login).
// Boleh meminjam lebih dari satu alat sekaligus.
// ==================================================

import { useEffect, useMemo, useState } from 'react';
import { HardHat, PackageSearch, Wrench } from 'lucide-react';
import { getStoredUser } from '@/lib/access-control';
import { LoanModal } from '@/components/tool-borrowing/tool-borrowing-modals';
import { toolBorrowingApi, type ToolAsset, type ToolInspectionTemplate } from '@/lib/tool-borrowing-api';
import tp from '@/components/transport/transport.module.css';
import tb from '@/components/tool-borrowing/tool-borrowing.module.css';
import hp from '@/components/tool-borrowing/helper.module.css';

export default function PeminjamanHelper() {
  const [tools, setTools] = useState<ToolAsset[]>([]);
  const [templates, setTemplates] = useState<ToolInspectionTemplate[]>([]);
  const [search, setSearch] = useState('');
  const [owner, setOwner] = useState('ALL');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<ToolAsset | null>(null);
  const [diri, setDiri] = useState<{ nrp: string; name: string } | null>(null);

  async function load() {
    setLoading(true); setError('');
    try {
      const [toolRows, templateRows] = await Promise.all([toolBorrowingApi.tools(), toolBorrowingApi.inspectionTemplates()]);
      setTools(toolRows); setTemplates(templateRows);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Gagal memuat data'); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    const user = getStoredUser();
    if (user) setDiri({ nrp: String(user.nrp || user.username || ''), name: user.name.toUpperCase() });
    void load();
  }, []);

  const tersedia = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tools.filter((tool) =>
      tool.status === 'AVAILABLE' &&
      (owner === 'ALL' || tool.owner === owner) &&
      (!q || `${tool.code} ${tool.name}`.toLowerCase().includes(q)));
  }, [tools, search, owner]);

  const judulTemplate = (key: string) => templates.find((item) => item.key === key)?.title ?? key;

  return (
    <section>
      <div className={tp.hero}>
        <div>
          <span className={tp.heroIcon}><HardHat /></span>
          <div>
            <h1>Peminjaman Alat</h1>
            <p>Pilih alat yang akan dipinjam, isi inspeksi, lalu simpan. Batas peminjaman 1 × 24 jam.</p>
          </div>
        </div>
      </div>

      {error && <p className={tp.pageError}>{error}</p>}
      {success && <p className={tb.pageSuccess}>{success}</p>}

      <div className={tp.filterPanel} style={{ gridTemplateColumns: 'minmax(200px, 1fr) minmax(140px, 180px) auto' }}>
        <input placeholder="Cari kode atau nama alat..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Cari alat" />
        <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter tim"><option value="ALL">Semua tim</option><option value="GA">GA</option><option value="ELECTRIC">Electric</option></select>
        <button type="button" onClick={() => { setSearch(''); setOwner('ALL'); }}>Reset</button>
      </div>

      {tersedia.length ? (
        <div className={hp.grid}>
          {tersedia.map((tool) => (
            <article key={tool.id} className={hp.card}>
              <div className={hp.cardTop}>
                <span className={hp.icon}><Wrench size={20} /></span>
                <div><strong>{tool.name}</strong><small>{tool.code}</small></div>
              </div>
              <div className={hp.meta}>
                <span className={hp.chip}>Tim {tool.owner === 'ELECTRIC' ? 'Electric' : 'GA'}</span>
                <span className={hp.chip}>{judulTemplate(tool.inspectionKey)}</span>
              </div>
              <button type="button" className={hp.action} disabled={!diri} onClick={() => { setSuccess(''); setTarget(tool); }}>Pinjam</button>
            </article>
          ))}
        </div>
      ) : (
        <div className={hp.kosong}>
          <PackageSearch size={34} />
          <strong>{loading ? 'Memuat alat...' : 'Tidak ada alat tersedia'}</strong>
          {!loading && <span>Semua alat sedang dipinjam atau tidak cocok dengan pencarian.</span>}
        </div>
      )}

      {target && diri && <LoanModal
        tool={target}
        mode="borrow"
        diriSendiri={diri}
        template={templates.find((item) => item.key === target.inspectionKey) ?? templates.find((item) => item.key === 'UMUM')}
        templateTitle={judulTemplate(target.inspectionKey)}
        onClose={() => setTarget(null)}
        onDone={async (message) => { setTarget(null); setSuccess(`${message} Kembalikan lewat menu Pengembalian.`); await load(); }}
      />}
    </section>
  );
}
