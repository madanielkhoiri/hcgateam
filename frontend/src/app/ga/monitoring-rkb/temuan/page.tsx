"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Archive, ArrowUpRight, Download, FileWarning, PackageX, Search } from "lucide-react";
import { monitoringRkbApi, type BarangRkb, type KeteranganRkb, type MonitoringRkb, type ProjectRkb } from "@/lib/monitoring-rkb-api";
import { kondisi } from "../shared";
import styles from "../monitoring-rkb.module.css";

type Temuan = BarangRkb & {
  project: ProjectRkb;
  rkb: MonitoringRkb;
  recordKey: string;
  tanggalTemuan: string | null;
  temuanAktif: boolean;
};

const daftarKategori = [
  ["PROJECT", "Project"], ["MAINTENANCE", "Maintenance"], ["ATK", "ATK"],
  ["MATERIAL_ALAM", "Material Alam"], ["MEP", "MEP"], ["CIVIL", "Civil"],
] as const;
const kondisiTemuan: KeteranganRkb[] = ["TIDAK_SESUAI", "BARANG_TIDAK_ADA"];

function tanggalTemuan(value: string | null) {
  if (!value) return "Temuan aktif";
  return new Date(value).toLocaleString("id-ID", {
    timeZone: "Asia/Makassar", dateStyle: "medium", timeStyle: "short",
  }) + " WITA";
}

export default function TemuanRkbPage() {
  const [projects, setProjects] = useState<ProjectRkb[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("SEMUA");
  const [kategori, setKategori] = useState("");
  const [arsip, setArsip] = useState(false);

  useEffect(() => {
    monitoringRkbApi.daftarProject()
      .then(setProjects)
      .catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat temuan RKB."))
      .finally(() => setLoaded(true));
  }, []);

  const temuan = useMemo(() => projects.flatMap((project) => project.rkb.flatMap((rkb) =>
    rkb.barang.flatMap((barang) => {
      const hasil: Temuan[] = [];
      if (arsip) {
        (barang.riwayat ?? []).forEach((entry, index) => {
          if (entry.kondisi === "TIDAK_SESUAI" || entry.kondisi === "BARANG_TIDAK_ADA") {
            hasil.push({
              ...barang, keterangan: entry.kondisi, alasanKondisi: entry.catatan,
              project, rkb, recordKey: `riwayat-${barang.id}-${index}`,
              tanggalTemuan: entry.tanggal, temuanAktif: false,
            });
          }
        });
      }
      if (barang.keterangan === "TIDAK_SESUAI" || barang.keterangan === "BARANG_TIDAK_ADA") {
        hasil.push({ ...barang, project, rkb, recordKey: `aktif-${barang.id}`, tanggalTemuan: null, temuanAktif: true });
      }
      return hasil;
    }),
  )), [projects, arsip]);

  const tampil = temuan.filter((row) =>
    (!kategori || row.project.kategori === kategori) &&
    (status === "SEMUA" || status === row.keterangan) &&
    [row.namaBarang, row.project.namaProject, row.rkb.nomorRkb, row.alasanKondisi, row.rkb.requestBy]
      .join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const totalTemuan = temuan.length;
  const totalTidakSesuai = temuan.filter((row) => row.keterangan === "TIDAK_SESUAI").length;
  const totalTidakAda = temuan.filter((row) => row.keterangan === "BARANG_TIDAK_ADA").length;
  const terdampak = new Set(temuan.map((row) => row.rkb.id)).size;
  const categories = [
    ...daftarKategori,
    ...(["FURNITURE", "BANGUNAN"] as const)
      .filter((key) => projects.some((project) => project.kategori === key))
      .map((key) => [key, key === "FURNITURE" ? "Furniture" : "Bangunan"] as const),
  ];

  function unduh() {
    const rows = [
      ["Barang", "Proyek", "Nomor RKB", "Request By", "Jumlah", "Satuan", "Kondisi", "Tanggal kejadian", "Catatan"],
      ...tampil.map((item) => [
        item.namaBarang, item.project.namaProject, item.rkb.nomorRkb, item.rkb.requestBy,
        item.qty, item.satuan, item.keterangan ? kondisi[item.keterangan] : "", item.tanggalTemuan, item.alasanKondisi,
      ]),
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replace(/^([\s]*[=@+\-])/, "'$1").replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = "temuan-rkb.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <main className={styles.page}>
      <header className={styles.findingsHeading}>
        <div>
          <span className={styles.findingsEyebrow}><AlertTriangle size={14} /> Monitoring penerimaan</span>
          <h1>Temuan Barang</h1>
          <p>Pantau barang tidak sesuai dan barang yang tercantum di surat jalan tetapi belum ditemukan.</p>
        </div>
        <button className={styles.findingsExport} onClick={unduh} disabled={!tampil.length}>
          <Download size={16} /> Unduh rekap
        </button>
      </header>

      {error && <div className={styles.error} role="alert">{error}</div>}

      <section className={styles.findingsKpis} aria-label="Ringkasan temuan barang">
        <article className={styles.findingsKpi}>
          <span className={styles.findingsKpiIcon}><FileWarning size={21} /></span>
          <div><small>Total kejadian</small><strong>{totalTemuan}</strong></div>
        </article>
        <article className={`${styles.findingsKpi} ${styles.findingsKpiAmber}`}>
          <span className={styles.findingsKpiIcon}><AlertTriangle size={21} /></span>
          <div><small>Barang tidak sesuai</small><strong>{totalTidakSesuai}</strong></div>
        </article>
        <article className={`${styles.findingsKpi} ${styles.findingsKpiRed}`}>
          <span className={styles.findingsKpiIcon}><PackageX size={21} /></span>
          <div><small>Barang tidak ada</small><strong>{totalTidakAda}</strong></div>
        </article>
        <article className={`${styles.findingsKpi} ${styles.findingsKpiTeal}`}>
          <span className={styles.findingsKpiIcon}><Archive size={21} /></span>
          <div><small>RKB terdampak</small><strong>{terdampak}</strong></div>
        </article>
      </section>

      <section className={styles.findingsOverview}>
        <article className={styles.findingsPanel}>
          <header><div><h2>Komposisi temuan</h2><p>Jumlah kejadian berdasarkan kondisi barang.</p></div><span>{temuan.length} kejadian</span></header>
          <div className={styles.findingsBars}>
            {kondisiTemuan.map((key, index) => (
              <div className={styles.findingsBarRow} key={key}>
                <div><span>{kondisi[key]}</span><strong>{index === 0 ? totalTidakSesuai : totalTidakAda}</strong></div>
                <div className={styles.findingsBarTrack}>
                  <span className={index === 0 ? styles.findingsBarAmber : styles.findingsBarRed} style={{ width: `${((index === 0 ? totalTidakSesuai : totalTidakAda) / Math.max(1, totalTemuan)) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </article>
        <article className={styles.findingsPanel}>
          <header><div><h2>Temuan per kategori</h2><p>Distribusi kejadian dari seluruh kelompok RKB.</p></div></header>
          <div className={styles.findingsCategoryList}>
            {categories.map(([key, label]) => {
              const total = temuan.filter((item) => item.project.kategori === key).length;
              return <span key={key}>{label}<strong>{total}</strong></span>;
            })}
          </div>
        </article>
      </section>

      <section className={styles.findingsListPanel}>
        <header className={styles.findingsListHead}>
          <div><h2>Daftar kejadian</h2><p>{tampil.length} kejadian sesuai pencarian dan filter.</p></div>
          <label className={styles.findingsArchiveToggle}>
            <input type="checkbox" checked={arsip} onChange={(event) => { setArsip(event.target.checked); setStatus("SEMUA"); }} />
            Sertakan riwayat selesai
          </label>
        </header>
        <div className={styles.findingsFilters}>
          <label className={styles.findingsSearch}><Search size={17} /><input placeholder="Cari barang, proyek, nomor RKB, atau keterangan" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <select aria-label="Filter kategori" value={kategori} onChange={(event) => setKategori(event.target.value)}>
            <option value="">Semua kategori</option>
            {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div className={styles.findingsTabs} role="group" aria-label="Filter kondisi temuan">
          {[
            ["SEMUA", "Semua", temuan.length],
            ["TIDAK_SESUAI", "Tidak sesuai", totalTidakSesuai],
            ["BARANG_TIDAK_ADA", "Barang tidak ada", totalTidakAda],
          ].map(([key, label, count]) => (
            <button key={key} className={status === key ? styles.findingsTabActive : ""} onClick={() => setStatus(String(key))}>
              {label} <strong>{count}</strong>
            </button>
          ))}
        </div>
        <div className={styles.findingsTableWrap}>
          <table className={styles.findingsTable}>
            <thead><tr>{["No", "Barang", "Proyek / RKB", "Jumlah", "Temuan", "Status RKB", "Aksi"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>
              {tampil.map((item, index) => (
                <tr key={item.recordKey}>
                  <td>{String(index + 1).padStart(2, "0")}</td>
                  <td className={styles.findingsItemCell}>
                    <strong>{item.namaBarang}</strong>
                    {item.spesifikasi && <small>{item.spesifikasi}</small>}
                    <small>{item.temuanAktif ? "Temuan aktif" : `Riwayat · ${tanggalTemuan(item.tanggalTemuan)}`}</small>
                  </td>
                  <td className={styles.findingsProjectCell}><strong>{item.project.namaProject}</strong><small>{item.rkb.nomorRkb}</small></td>
                  <td>{Number(item.qty).toLocaleString("id-ID")} {item.satuan}</td>
                  <td>
                    <span className={`${styles.findingsCondition} ${item.keterangan === "BARANG_TIDAK_ADA" ? styles.conditionMissing : styles.conditionMismatch}`}>
                      {item.keterangan ? kondisi[item.keterangan] : "Belum diperiksa"}
                    </span>
                    <small className={styles.findingsNote}>{item.alasanKondisi || "Tanpa keterangan"}</small>
                  </td>
                  <td><span className={styles.findingsStatus}>{item.status?.replaceAll("_", " ") || "—"}</span></td>
                  <td><Link className={styles.findingsOpenLink} href={`/ga/monitoring-rkb/${item.project.id}/rkb/${item.rkb.id}#barang-${item.id}`}>Buka RKB <ArrowUpRight size={15} /></Link></td>
                </tr>
              ))}
              {!tampil.length && <tr><td className={styles.findingsEmpty} colSpan={7}>{loaded ? "Tidak ada kejadian untuk filter ini." : "Memuat temuan barang…"}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
