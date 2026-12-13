"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronRight, Edit3, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  monitoringRkbApi,
  SATUAN_INVENTORY,
  type BarangRkb,
  type HasilImporRkb,
  type KeteranganRkb,
  type MonitoringRkb,
  type MonitoringRkbInput,
  type ProjectRkb,
  type StatusRkb,
} from "@/lib/monitoring-rkb-api";
import styles from "../monitoring-rkb.module.css";
import { ImporRkbGambar } from "@/components/monitoring-rkb/impor-rkb-gambar";

import { formatTanggal } from "@/lib/format-tanggal";
const labels: Record<StatusRkb, string> = {
  WAITING_APPROVAL: "Waiting Approval",
  WAITING_SUPPLY: "Waiting Supply",
  CLOSE: "Close",
};
const classes: Record<StatusRkb, string> = {
  WAITING_APPROVAL: "waitingApproval",
  WAITING_SUPPLY: "waitingSupply",
  CLOSE: "close",
};
/** cek: catatan bila hasil impor gambar perlu dicek (jumlah/satuan tidak pasti). */
type BarangForm = BarangRkb & { fotoFile?: File | null; cek?: string };
const barangKosong = (): BarangForm => ({ namaBarang: "", qty: 1, satuan: "UNIT", keterangan: null, status: "WAITING_APPROVAL", fotoFile: null });

export default function DaftarRkbProject() {
  const { id } = useParams<{ id: string }>(),
    projectId = Number(id);
  const [project, setProject] = useState<ProjectRkb | null>(null),
    [modal, setModal] = useState(false),
    [editId, setEditId] = useState<number | null>(null),
    [tanggal, setTanggal] = useState(new Date().toISOString().slice(0, 10)),
    [nomor, setNomor] = useState(""),
    [status, setStatus] = useState<StatusRkb>("WAITING_APPROVAL"),
    [barang, setBarang] = useState<BarangForm[]>([barangKosong()]),
    [infoImpor, setInfoImpor] = useState(""),
    [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setProject(await monitoringRkbApi.detailProject(projectId));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Project gagal dimuat");
    }
  }, [projectId]);
  useEffect(() => {
    void load();
  }, [load]);
  function tambah() {
    setError("");
    setInfoImpor("");
    setEditId(null);
    setTanggal(new Date().toISOString().slice(0, 10));
    setNomor("");
    setStatus("WAITING_APPROVAL");
    setBarang([barangKosong()]);
    setModal(true);
  }
  /** Isi form Tambah RKB dari hasil baca gambar (belum disimpan). */
  function terapkanImpor(hasil: HasilImporRkb, formBaru: boolean) {
    if (formBaru) tambah();
    if (hasil.nomorRkb) setNomor(hasil.nomorRkb);
    if (hasil.tanggal) setTanggal(hasil.tanggal);
    const baru: BarangForm[] = hasil.barang.map((b) => {
      const catatan = [
        b.qtyTerbaca ? "" : "jumlah tidak terbaca",
        b.satuanDikenali ? "" : `satuan "${b.satuanAsli || "-"}" ditebak ${b.satuan}`,
      ].filter(Boolean);
      return {
        ...barangKosong(),
        namaBarang: b.namaBarang,
        qty: b.qty,
        satuan: b.satuan,
        cek: catatan.length ? `Cek: ${catatan.join(", ")}` : undefined,
      };
    });
    if (baru.length) {
      setBarang((lama) => {
        const kosong = lama.every((b) => !b.namaBarang.trim());
        return formBaru || kosong ? baru : [...lama, ...baru];
      });
    }
    const perluCek = baru.filter((b) => b.cek).length;
    setInfoImpor(
      `${baru.length} barang terbaca dari gambar${hasil.nomorRkb ? ` (nomor ${hasil.nomorRkb})` : ""}.` +
        (perluCek ? ` ${perluCek} baris bertanda kuning perlu dicek.` : "") +
        " Periksa nomor RKB, tanggal, dan nama barang sebelum menyimpan." +
        (hasil.catatan ? ` Catatan dokumen: ${hasil.catatan}` : ""),
    );
    setModal(true);
  }
  function edit(r: MonitoringRkb) {
    setError("");
    setInfoImpor("");
    setEditId(r.id);
    setTanggal(r.tanggal.slice(0, 10));
    setNomor(r.nomorRkb);
    setStatus(r.status);
    setBarang([]);
    setModal(true);
  }
  function ubahBarang(i: number, k: keyof BarangForm, v: string | File | null) {
    setBarang((rows) =>
      rows.map((b, n) =>
        // Baris yang jumlah/satuannya sudah disentuh dianggap sudah dicek.
        n === i ? { ...b, [k]: k === "qty" ? Number(v) : v, ...(k === "qty" || k === "satuan" ? { cek: undefined } : {}) } : b,
      ),
    );
  }
  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    const barangPayload: BarangRkb[] = barang.map(({ fotoFile: _fotoFile, cek: _cek, ...item }) => item);
    const d: MonitoringRkbInput = {
      projectId,
      tanggal,
      nomorRkb: nomor,
      status,
      ...(!editId ? { barang: barangPayload } : {}),
    };
    try {
      if (editId) await monitoringRkbApi.ubah(editId, d);
      else {
        const hasil = await monitoringRkbApi.buat(d);
        await Promise.all(barang.map((item, index) => item.fotoFile && hasil.barang[index]?.id
          ? monitoringRkbApi.unggahFotoBarang(hasil.id, hasil.barang[index].id!, item.fotoFile)
          : Promise.resolve()));
      }
      setModal(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "RKB gagal disimpan");
    }
  }
  async function hapus(r: MonitoringRkb) {
    if (!confirm(`Hapus RKB ${r.nomorRkb}?`)) return;
    await monitoringRkbApi.hapus(r.id);
    await load();
  }
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>{project?.namaProject || "Project RKB"}</h1>
          <p>Daftar RKB dipisahkan berdasarkan nomor.</p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-start" }}>
          <ImporRkbGambar className={styles.secondary} label="Impor dari Gambar" onHasil={(h) => terapkanImpor(h, true)} />
          <button className={styles.primary} onClick={tambah}>
            <Plus size={16} /> Tambah RKB
          </button>
        </div>
      </header>
      {error && <div className={styles.error}>{error}</div>}
      <section className={styles.rkbGrid}>
        {project?.rkb.map((r) => (
          <article className={styles.rkbCard} key={r.id}>
            <Link
              className={styles.cardLink}
              href={`/ga/monitoring-rkb/${projectId}/rkb/${r.id}`}
            >
              <div className={styles.cardTop}>
                <span className={`${styles.pill} ${styles[classes[r.status]]}`}>
                  {labels[r.status]}
                </span>
              </div>
              <span className={styles.eyebrow}>{project.namaProject}</span>
              <h2>{r.nomorRkb}</h2>
              <p>
                {formatTanggal(new Date(r.tanggal))}
              </p>
              <div className={styles.cardMetric}>
                <strong>{r.barang.length}</strong>
                <span>Barang terdaftar</span>
                <ChevronRight size={20} />
              </div>
            </Link>
            <div className={styles.cardActions}>
              <button className={styles.iconButton} onClick={() => edit(r)}>
                <Edit3 size={15} /> Edit
              </button>
              <button className={styles.danger} onClick={() => void hapus(r)}>
                <Trash2 size={15} />
              </button>
            </div>
          </article>
        ))}
      </section>
      {project?.rkb.length === 0 && (
        <div className={styles.empty}>
          Belum ada nomor RKB pada project ini.
        </div>
      )}
      {modal && (
        <div className={styles.overlay}>
          <section className={editId ? styles.modalSmall : styles.modal}>
            <header className={styles.modalHeader}>
              <h2>{editId ? "Edit RKB" : "Tambah RKB"}</h2>
              <button
                className={styles.closeButton}
                onClick={() => setModal(false)}
              >
                <X size={18} />
              </button>
            </header>
            <form className={styles.form} onSubmit={simpan}>
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Nomor RKB</span>
                  <input
                    required
                    value={nomor}
                    onChange={(e) => setNomor(e.target.value)}
                  />
                </label>
                <label className={styles.field}>
                  <span>Tanggal</span>
                  <input
                    required
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                  />
                </label>
              </div>
              {!editId && (
                <>
                  <div className={styles.itemsHeader}>
                    <h3>Daftar Barang ({barang.length})</h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      <ImporRkbGambar className={styles.secondary} onHasil={(h) => terapkanImpor(h, false)} />
                      <button
                        type="button"
                        className={styles.secondary}
                        onClick={() => setBarang((v) => [...v, barangKosong()])}
                      >
                        <Plus size={14} /> Tambah Barang
                      </button>
                    </div>
                  </div>
                  {infoImpor ? (
                    <div style={{ margin: "0 0 12px", padding: "10px 12px", color: "#1e3a8a", background: "#eef4ff", border: "1px solid #c9dafc", borderRadius: 9, fontSize: 12 }}>
                      {infoImpor}
                    </div>
                  ) : null}
                  {barang.map((b, i) => (
                    <div key={i} style={b.cek ? { marginBottom: 9, padding: 6, background: "#fffaeb", border: "1px solid #f5c451", borderRadius: 10 } : undefined}>
                    <div className={`${styles.itemRow} ${styles.itemRowWithStatus}`} style={b.cek ? { marginBottom: 4 } : undefined}>
                      <input
                        required
                        placeholder="Nama barang"
                        value={b.namaBarang}
                        onChange={(e) =>
                          ubahBarang(i, "namaBarang", e.target.value)
                        }
                      />
                      <select value={b.keterangan ?? ""} onChange={(e) => ubahBarang(i, "keterangan", e.target.value ? e.target.value as KeteranganRkb : null)}>
                        <option value="">Pilih Keterangan</option>
                        <option value="SESUAI">Sesuai</option>
                        <option value="TIDAK_SESUAI">Tidak Sesuai</option>
                        <option value="BARANG_TIDAK_ADA">Barang Tidak Ada</option>
                      </select>
                      <select
                        className={`${styles.statusSelect} ${styles[classes[b.status ?? "WAITING_APPROVAL"]]}`}
                        value={b.status ?? "WAITING_APPROVAL"}
                        onChange={(e) => ubahBarang(i, "status", e.target.value)}
                      >
                        {Object.entries(labels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      <input
                        required
                        type="number"
                        min="0.01"
                        step="any"
                        placeholder="QTY"
                        value={b.qty}
                        onChange={(e) => ubahBarang(i, "qty", e.target.value)}
                      />
                      <select required value={b.satuan} onChange={(e) => ubahBarang(i, "satuan", e.target.value)}>
                        {SATUAN_INVENTORY.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                      </select>
                      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => ubahBarang(i, "fotoFile", e.target.files?.[0] ?? null)}/>
                      <button
                        type="button"
                        className={styles.remove}
                        disabled={barang.length === 1}
                        onClick={() =>
                          setBarang((v) => v.filter((_, n) => n !== i))
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    {(b.keterangan === "TIDAK_SESUAI" || b.keterangan === "BARANG_TIDAK_ADA") && <label className={styles.reasonField}><span>Alasan / keterangan *</span><textarea required value={b.alasanKondisi ?? ""} onChange={(e) => ubahBarang(i, "alasanKondisi", e.target.value)} placeholder={b.keterangan === "BARANG_TIDAK_ADA" ? "Contoh: tercantum di surat jalan, tetapi barang tidak ada" : "Contoh: jumlah yang datang kurang"}/></label>}
                    {b.cek ? <div style={{ padding: "0 4px", color: "#8a4b00", fontSize: 11, fontWeight: 700 }}>{b.cek}</div> : null}
                    </div>
                  ))}
                </>
              )}
              {error && <div className={styles.error}>{error}</div>}
              <footer className={styles.footer}>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => setModal(false)}
                >
                  Batal
                </button>
                <button className={styles.primary}>Simpan RKB</button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
