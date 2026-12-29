"use client";

import { Stats, jumlahKejadian, umurBarangHari } from "./shared";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Edit3, Trash2, X } from "lucide-react";
import { monitoringRkbApi, type KategoriRkb, type ProjectRkb } from "@/lib/monitoring-rkb-api";
import styles from "./monitoring-rkb.module.css";

const KATEGORI: Array<{ value: KategoriRkb; label: string }> = [
  { value: "PROJECT", label: "Project" },
  { value: "MAINTENANCE", label: "Maintenance" },
  { value: "ATK", label: "ATK" },
  { value: "MATERIAL_ALAM", label: "Material Alam" },
  { value: "MEP", label: "MEP" },
  { value: "CIVIL", label: "Civil" },
];
const LEGACY_KATEGORI: Array<{ value: KategoriRkb; label: string }> = [
  { value: "FURNITURE", label: "Furniture" },
  { value: "BANGUNAN", label: "Bangunan" },
];

export default function DaftarProjectRkb() {
  const [data, setData] = useState<ProjectRkb[]>([]);
  const [modal, setModal] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [nama, setNama] = useState("");
  const [kategori, setKategori] = useState<KategoriRkb>("PROJECT");
  const [filterKategori, setFilterKategori] = useState<"SEMUA" | KategoriRkb>("SEMUA");
  const [cari, setCari] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      setData(await monitoringRkbApi.daftarProject());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Data gagal dimuat");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const hasilFilter = useMemo(
    () =>
      data.filter((item) => {
        const kategoriCocok = filterKategori === "SEMUA" || item.kategori === filterKategori;
        const pencarianCocok = [item.namaProject, ...item.rkb.map((r) => r.nomorRkb)]
          .join(" ")
          .toLowerCase()
          .includes(cari.trim().toLowerCase());
        return kategoriCocok && pencarianCocok;
      }),
    [data, filterKategori, cari],
  );

  function tambah() {
    setEditId(null);
    setNama("");
    setKategori("PROJECT");
    setModal(true);
  }
  function edit(project: ProjectRkb) {
    setEditId(project.id);
    setNama(project.namaProject);
    setKategori(project.kategori);
    setModal(true);
  }

  async function simpan(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { namaProject: nama, kategori };
      if (editId) await monitoringRkbApi.ubahProject(editId, payload);
      else await monitoringRkbApi.buatProject(payload);
      setModal(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Data gagal disimpan");
    } finally {
      setSaving(false);
    }
  }

  async function hapus(project: ProjectRkb) {
    if (!confirm(`Hapus ${project.namaProject} beserta seluruh data RKB di dalamnya?`)) return;
    try {
      await monitoringRkbApi.hapusProject(project.id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Data gagal dihapus");
    }
  }

  const requests = hasilFilter.flatMap((p) => p.rkb);
  const goods = requests.flatMap((r) => r.barang);
  return (
    <main>
      <header className="heading">
        <div>
          <div className="eyebrow">Pengadaan & Monitoring</div>
          <h1>Daftar RKB</h1>
          <p>Pantau semua permintaan barang, progres, dan temuan dari satu tempat.</p>
        </div>
        <button className="primary" onClick={tambah}>
          ＋ Tambah RKB
        </button>
      </header>
      {error && <div className={styles.error}>{error}</div>}
      <Stats
        items={[
          ["Total RKB", requests.length, "blue"],
          ["Total barang", goods.length],
          ["Barang tidak sesuai", jumlahKejadian(goods, "TIDAK_SESUAI"), "amber"],
          ["Barang tidak ada", jumlahKejadian(goods, "BARANG_TIDAK_ADA"), "red"],
        ]}
      />
      <div className="filterbar">
        <input
          placeholder="Cari nama proyek atau nomor RKB"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
        />
        <select
          aria-label="Kategori"
          value={filterKategori}
          onChange={(e) => setFilterKategori(e.target.value as typeof filterKategori)}
        >
          <option value="SEMUA">Semua kategori</option>
          {KATEGORI.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      {[...KATEGORI, ...LEGACY_KATEGORI.filter((legacy) => data.some((project) => project.kategori === legacy.value))].map((c) => {
        const list = hasilFilter.filter((p) => p.kategori === c.value);
        if (!list.length) return null;
        return (
          <section className="section" key={c.value}>
            <div className="section-title">
              <h2>
                <i
                  className={
                    c.value === "PROJECT" ? "dot" : c.value === "MAINTENANCE" ? "dot orange" : "dot teal"
                  }
                />
                {c.label}
              </h2>
              <small>{list.length} proyek</small>
            </div>
            <div className="cards">
              {list.map((project) => (
                <article key={project.id} className="card">
                  {(() => {
                    const closeCount = project.rkb.filter((rkb) => rkb.status === "CLOSE").length;
                    const openCount = project.rkb.length - closeCount;
                    const notSuitableCount = project.rkb.reduce(
                      (total, rkb) => total + jumlahKejadian(rkb.barang, "TIDAK_SESUAI"),
                      0,
                    );
                    const missingCount = project.rkb.reduce(
                      (total, rkb) => total + jumlahKejadian(rkb.barang, "BARANG_TIDAK_ADA"),
                      0,
                    );
                    const aging = project.rkb.flatMap((rkb) => rkb.barang
                      .filter((barang) => barang.status !== "CLOSE")
                      .map((barang) => umurBarangHari(barang, rkb.tanggal)));
                    const lateCount = aging.filter((hari) => hari >= 7).length;
                    const criticalLateCount = aging.filter((hari) => hari >= 14).length;
                    return (
                      <div className={styles.projectMetrics} aria-label="Ringkasan status RKB proyek">
                        <span><strong>{closeCount}</strong> Close</span>
                        <span><strong>{openCount}</strong> Open</span>
                        <span className={criticalLateCount ? styles.lateMetricDanger : lateCount ? styles.lateMetricWarning : styles.lateMetricOkay}>
                          <strong>{lateCount}</strong> Barang telat
                          {criticalLateCount > 0 && <small>{criticalLateCount} sudah 14+ hari</small>}
                        </span>
                        <span><strong>{notSuitableCount}</strong> Tidak sesuai</span>
                        <span><strong>{missingCount}</strong> Barang tidak ada</span>
                      </div>
                    );
                  })()}
                  <div className="item-title">
                    <span
                      className={
                        c.value === "PROJECT"
                          ? "pill"
                          : c.value === "MAINTENANCE"
                            ? "pill amber"
                            : "pill teal"
                      }
                    >
                      {c.value}
                    </span>
                    <div className={styles.actions}>
                      <button aria-label="Edit" className={styles.iconButton} onClick={() => edit(project)}>
                        <Edit3 size={14} />
                      </button>
                      <button
                        aria-label="Hapus"
                        className={styles.danger}
                        onClick={() => void hapus(project)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <h3>{project.namaProject}</h3>
                  <p>{project.rkb[0]?.nomorRkb || "Belum ada nomor RKB"}</p>
                  <div className="card-bottom">
                    <strong>
                      {project.rkb.length} nomor RKB · {project.rkb.flatMap((r) => r.barang).length} barang
                    </strong>
                    <Link className="link-button" href={"/ga/monitoring-rkb/" + project.id}>
                      Lihat detail →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
      {!hasilFilter.length && !error && <div className={styles.empty}>Data tidak ditemukan.</div>}
      {modal && (
        <div className={styles.overlay}>
          <section className={styles.modalSmall}>
            <header className={styles.modalHeader}>
              <h2>{editId ? "Edit RKB" : "Tambah RKB"}</h2>
              <button className={styles.closeButton} onClick={() => setModal(false)}>
                <X size={18} />
              </button>
            </header>
            <form className={styles.form} onSubmit={simpan}>
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Nama</span>
                  <input
                    required
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    placeholder="Contoh: TPS 3R"
                  />
                </label>
                <label className={styles.field}>
                  <span>Kategori</span>
                  <select value={kategori} onChange={(e) => setKategori(e.target.value as KategoriRkb)}>
                    {KATEGORI.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <footer className={styles.footer}>
                <button type="button" className={styles.secondary} onClick={() => setModal(false)}>
                  Batal
                </button>
                <button className={styles.primary} disabled={saving}>
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
