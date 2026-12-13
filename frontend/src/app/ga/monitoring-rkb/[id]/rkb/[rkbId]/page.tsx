"use client";
import { useParams } from "next/navigation";
import { Edit3, Package, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  monitoringRkbApi,
  SATUAN_INVENTORY,
  type BarangRkb,
  type KeteranganRkb,
  type MonitoringRkb,
  type StatusRkb,
} from "@/lib/monitoring-rkb-api";
import styles from "../../../monitoring-rkb.module.css";
import { urlUploads } from "@/lib/uploads-url";

import { formatTanggal } from "@/lib/format-tanggal";
type BarangForm = BarangRkb & { fotoFile?: File | null };
const kosong = (): BarangForm => ({ namaBarang: "", qty: 1, satuan: "UNIT", keterangan: null, fotoFile: null });
const label: Record<StatusRkb, string> = {
  WAITING_APPROVAL: "Waiting Approval",
  WAITING_SUPPLY: "Waiting Supply",
  CLOSE: "Close",
};
const statusClass: Record<StatusRkb, string> = {
  WAITING_APPROVAL: "waitingApproval",
  WAITING_SUPPLY: "waitingSupply",
  CLOSE: "close",
};

export default function DetailRkb() {
  const p = useParams<{ id: string; rkbId: string }>(),
    rkbId = Number(p.rkbId);
  const [rkb, setRkb] = useState<MonitoringRkb | null>(null),
    [rows, setRows] = useState<BarangForm[]>([kosong()]),
    [modal, setModal] = useState(false),
    [editId, setEditId] = useState<number | null>(null),
    [error, setError] = useState(""),
    [errorForm, setErrorForm] = useState(""),
    [menyimpan, setMenyimpan] = useState(false),
    [statusDiproses, setStatusDiproses] = useState<number | null>(null),
    [keteranganDiproses, setKeteranganDiproses] = useState<number | null>(null),
    [alasanDialog, setAlasanDialog] = useState<{ id: number; keterangan: KeteranganRkb; alasan: string } | null>(null);
  const load = useCallback(async () => {
    try {
      setRkb(await monitoringRkbApi.detail(rkbId));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "RKB gagal dimuat");
    }
  }, [rkbId]);
  useEffect(() => {
    void load();
  }, [load]);
  function tambah() {
    setErrorForm("");
    setEditId(null);
    setRows([kosong()]);
    setModal(true);
  }
  function edit(b: BarangRkb) {
    setErrorForm("");
    setEditId(b.id!);
    setRows([{ ...b, qty: Number(b.qty) }]);
    setModal(true);
  }
  function ubah(i: number, k: keyof BarangForm, v: string | File | null) {
    setRows((x) =>
      x.map((b, n) =>
        n === i ? { ...b, [k]: k === "qty" ? Number(v) : v } : b,
      ),
    );
  }
  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    // Kirim hanya kolom yang boleh diubah. Data barang dari server juga
    // membawa rkbId/urutan/dll - bila ikut terkirim, server menolak (400)
    // sehingga edit tidak pernah tersimpan.
    const payload: BarangRkb[] = rows.map((item) => ({
      namaBarang: item.namaBarang,
      qty: Number(item.qty),
      satuan: item.satuan,
      keterangan: item.keterangan ?? null,
      alasanKondisi: item.alasanKondisi ?? null,
      ...(item.status ? { status: item.status } : {}),
    }));
    setMenyimpan(true);
    setErrorForm("");
    try {
      if (editId) {
        await monitoringRkbApi.ubahBarang(rkbId, editId, payload[0]);
        if (rows[0].fotoFile) await monitoringRkbApi.unggahFotoBarang(rkbId, editId, rows[0].fotoFile);
      } else {
        const hasil = await monitoringRkbApi.tambahBarang(rkbId, payload);
        const itemBaru = hasil.barang.slice(-rows.length);
        await Promise.all(rows.map((item, index) => item.fotoFile && itemBaru[index]?.id
          ? monitoringRkbApi.unggahFotoBarang(rkbId, itemBaru[index].id!, item.fotoFile)
          : Promise.resolve()));
      }
      setModal(false);
      await load();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : "Barang gagal disimpan");
    } finally {
      setMenyimpan(false);
    }
  }
  async function hapus(b: BarangRkb) {
    if (!b.id || !confirm(`Hapus ${b.namaBarang}?`)) return;
    await monitoringRkbApi.hapusBarang(rkbId, b.id);
    await load();
  }
  async function setStatusBarang(barangId: number, status: StatusRkb) {
    setStatusDiproses(barangId);
    setError("");
    try {
      setRkb(await monitoringRkbApi.ubahStatusBarang(rkbId, barangId, status));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status barang gagal diubah");
    } finally {
      setStatusDiproses(null);
    }
  }
  async function setKeteranganBarang(barangId: number, keterangan: KeteranganRkb | null, alasanKondisi?: string) {
    setKeteranganDiproses(barangId);
    setError("");
    try { setRkb(await monitoringRkbApi.ubahKeteranganBarang(rkbId, barangId, keterangan, alasanKondisi)); setAlasanDialog(null); }
    catch (e) { setError(e instanceof Error ? e.message : "Keterangan barang gagal diubah"); }
    finally { setKeteranganDiproses(null); }
  }
  function pilihKeterangan(b: BarangRkb, keterangan: KeteranganRkb | null) {
    if (!b.id) return;
    if (keterangan === "TIDAK_SESUAI" || keterangan === "BARANG_TIDAK_ADA") {
      setAlasanDialog({ id: b.id, keterangan, alasan: b.keterangan === keterangan ? b.alasanKondisi ?? "" : "" });
    } else void setKeteranganBarang(b.id, keterangan);
  }
  return (
    <main className={styles.page}>
      {error && <div className={styles.error}>{error}</div>}
      {rkb && (
        <>
          <header className={styles.detailHeader}>
            <div>
              <span className={styles.eyebrow}>{rkb.project?.namaProject}</span>
              <h1>{rkb.nomorRkb}</h1>
              <p>
                {formatTanggal(new Date(rkb.tanggal))}
              </p>
            </div>
            <button className={styles.primary} onClick={tambah}>
              <Plus size={16} /> Tambah Barang
            </button>
          </header>
          <section className={styles.summary}>
            <article>
              <span>Total Barang</span>
              <strong>{rkb.barang.length}</strong>
            </article>
            <article>
              <span>Project</span>
              <strong className={styles.summaryText}>
                {rkb.project?.namaProject}
              </strong>
            </article>
          </section>
          <section className={styles.tableWrap}>
            <div className={styles.sectionHead}>
              <Package size={20} />
              <div>
                <h2>Daftar Barang</h2>
                <p>Barang untuk nomor {rkb.nomorRkb}</p>
              </div>
            </div>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>No</th>
                  <th>Nama Barang</th>
                  <th>QTY</th>
                  <th>Satuan</th>
                  <th>Keterangan</th>
                  <th>Foto</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rkb.barang.map((b, i) => (
                  <tr key={b.id}>
                    <td>{i + 1}</td>
                    <td>
                      <strong>{b.namaBarang}</strong>
                    </td>
                    <td>{Number(b.qty).toLocaleString("id-ID")}</td>
                    <td>{b.satuan}</td>
                    <td><select className={`${styles.statusSelect} ${b.keterangan === "TIDAK_SESUAI" || b.keterangan === "BARANG_TIDAK_ADA" ? styles.notConform : b.keterangan === "SESUAI" ? styles.conform : ""}`} value={b.keterangan ?? ""} disabled={keteranganDiproses === b.id} onChange={(e) => pilihKeterangan(b, e.target.value ? e.target.value as KeteranganRkb : null)}><option value="">Pilih Keterangan</option><option value="SESUAI">Sesuai</option><option value="TIDAK_SESUAI">Tidak Sesuai</option><option value="BARANG_TIDAK_ADA">Barang Tidak Ada</option></select>{b.alasanKondisi && <button type="button" className={styles.reasonLink} onClick={() => pilihKeterangan(b, b.keterangan ?? null)} title="Edit alasan">{b.alasanKondisi}</button>}</td>
                    <td>{b.fotoUrl ? <a href={urlUploads(b.fotoUrl)} target="_blank" rel="noreferrer"><img loading="lazy" decoding="async" className={styles.itemPhoto} src={urlUploads(b.fotoUrl)} alt={`Foto ${b.namaBarang}`}/></a> : <span className={styles.noPhoto}>Belum ada</span>}</td>
                    <td>
                      <select
                        className={`${styles.statusSelect} ${styles[statusClass[b.status ?? "WAITING_APPROVAL"]]}`}
                        value={b.status ?? "WAITING_APPROVAL"}
                        disabled={statusDiproses === b.id}
                        onChange={(e) => void setStatusBarang(b.id!, e.target.value as StatusRkb)}
                      >
                        {Object.entries(label).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                      </select>
                    </td>
                    <td>
                      <div className={styles.actions}>
                        <button
                          className={styles.iconButton}
                          onClick={() => edit(b)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className={styles.danger}
                          onClick={() => void hapus(b)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rkb.barang.length === 0 && (
              <div className={styles.empty}>Belum ada barang.</div>
            )}
          </section>
        </>
      )}
      {modal && (
        <div className={styles.overlay}>
          <section className={styles.modal}>
            <header className={styles.modalHeader}>
              <h2>{editId ? "Edit Barang" : "Tambah Barang"}</h2>
              <button
                className={styles.closeButton}
                onClick={() => setModal(false)}
              >
                <X size={18} />
              </button>
            </header>
            <form className={styles.form} onSubmit={simpan}>
              <div className={styles.itemsHeader}>
                <h3>Barang ({rows.length})</h3>
                {!editId && (
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => setRows((v) => [...v, kosong()])}
                  >
                    <Plus size={14} /> Tambah Baris
                  </button>
                )}
              </div>
              {rows.map((b, i) => (
                <div key={i}>
                <div className={styles.itemEditGrid}>
                  <input
                    required
                    placeholder="Nama barang"
                    value={b.namaBarang}
                    onChange={(e) => ubah(i, "namaBarang", e.target.value)}
                  />
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="any"
                    value={b.qty}
                    onChange={(e) => ubah(i, "qty", e.target.value)}
                  />
                  <select required value={b.satuan} onChange={(e) => ubah(i, "satuan", e.target.value)}>{SATUAN_INVENTORY.map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select>
                  <select value={b.keterangan ?? ""} onChange={(e) => ubah(i, "keterangan", e.target.value ? e.target.value as KeteranganRkb : null)}><option value="">Pilih Keterangan</option><option value="SESUAI">Sesuai</option><option value="TIDAK_SESUAI">Tidak Sesuai</option><option value="BARANG_TIDAK_ADA">Barang Tidak Ada</option></select>
                  <label className={styles.photoInput}><span>{b.fotoUrl ? "Ganti foto" : "Foto barang"}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => ubah(i, "fotoFile", e.target.files?.[0] ?? null)}/></label>
                  {!editId && (
                    <button
                      type="button"
                      className={styles.remove}
                      disabled={rows.length === 1}
                      onClick={() =>
                        setRows((v) => v.filter((_, n) => n !== i))
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
                {(b.keterangan === "TIDAK_SESUAI" || b.keterangan === "BARANG_TIDAK_ADA") && <label className={styles.reasonField}><span>Alasan / keterangan *</span><textarea required value={b.alasanKondisi ?? ""} onChange={(e) => ubah(i, "alasanKondisi", e.target.value)} placeholder={b.keterangan === "BARANG_TIDAK_ADA" ? "Contoh: ada di surat jalan, tetapi barang tidak ditemukan" : "Contoh: jumlah barang yang datang kurang"}/></label>}
                </div>
              ))}
              {errorForm && <div className={styles.error}>{errorForm}</div>}
              <footer className={styles.footer}>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => setModal(false)}
                >
                  Batal
                </button>
                <button className={styles.primary} disabled={menyimpan}>{menyimpan ? "Menyimpan..." : "Simpan Barang"}</button>
              </footer>
            </form>
          </section>
        </div>
      )}
      {alasanDialog && <div className={styles.overlay}><section className={styles.modalSmall}><header className={styles.modalHeader}><h2>{alasanDialog.keterangan === "BARANG_TIDAK_ADA" ? "Barang Tidak Ada" : "Barang Tidak Sesuai"}</h2><button type="button" className={styles.closeButton} onClick={() => setAlasanDialog(null)}><X size={18}/></button></header><form className={styles.form} onSubmit={(e) => { e.preventDefault(); void setKeteranganBarang(alasanDialog.id, alasanDialog.keterangan, alasanDialog.alasan); }}><label className={styles.reasonField}><span>Alasan / keterangan *</span><textarea required autoFocus value={alasanDialog.alasan} onChange={(e) => setAlasanDialog({ ...alasanDialog, alasan: e.target.value })} placeholder={alasanDialog.keterangan === "BARANG_TIDAK_ADA" ? "Contoh: tercantum di surat jalan, tetapi barang tidak ada" : "Contoh: jumlah yang datang kurang"}/></label><footer className={styles.footer}><button type="button" className={styles.secondary} onClick={() => setAlasanDialog(null)}>Batal</button><button type="submit" className={styles.primary} disabled={keteranganDiproses !== null}>Simpan Keterangan</button></footer></form></section></div>}
    </main>
  );
}
