"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { monitoringRkbApi, type ProjectRkb } from "@/lib/monitoring-rkb-api";
import styles from "../monitoring-rkb.module.css";

export default function TemuanRkbPage() {
  const [projects, setProjects] = useState<ProjectRkb[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("SEMUA");

  useEffect(() => {
    monitoringRkbApi.daftarProject().then(setProjects).catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat temuan RKB."));
  }, []);

  const temuan = useMemo(() => projects.flatMap((project) => project.rkb.flatMap((rkb) => rkb.barang
    .filter((barang) => barang.keterangan === "TIDAK_SESUAI" || barang.keterangan === "BARANG_TIDAK_ADA")
    .map((barang) => ({ ...barang, project, rkb })))), [projects]);
  const tampil = temuan.filter((row) => (status === "SEMUA" || row.keterangan === status)
    && `${row.namaBarang} ${row.project.namaProject} ${row.rkb.nomorRkb} ${row.alasanKondisi ?? ""}`.toLowerCase().includes(search.toLowerCase()));

  return <main className={styles.page}>
    <header className={styles.header}><div><h1>Barang Bermasalah</h1><p>Pantau barang tidak sesuai dan barang yang tercantum tetapi tidak ada.</p></div></header>
    {error && <p role="alert">{error}</p>}
    <div className={styles.findingSummary}>
      <div><span>Total temuan</span><strong>{temuan.length}</strong></div>
      <div><span>Tidak sesuai</span><strong>{temuan.filter((row) => row.keterangan === "TIDAK_SESUAI").length}</strong></div>
      <div><span>Barang tidak ada</span><strong>{temuan.filter((row) => row.keterangan === "BARANG_TIDAK_ADA").length}</strong></div>
    </div>
    <div className={styles.findingFilters}>
      <input aria-label="Cari temuan" placeholder="Cari barang, RKB, project, atau alasan" value={search} onChange={(event) => setSearch(event.target.value)} />
      <select aria-label="Filter status temuan" value={status} onChange={(event) => setStatus(event.target.value)}><option value="SEMUA">Semua status</option><option value="TIDAK_SESUAI">Tidak Sesuai</option><option value="BARANG_TIDAK_ADA">Barang Tidak Ada</option></select>
    </div>
    <div className={styles.findingTableWrap}><table className={styles.findingTable}><thead><tr><th>Barang</th><th>Project / RKB</th><th>Jumlah</th><th>Status</th><th>Alasan / keterangan</th><th>Detail</th></tr></thead><tbody>
      {tampil.map((row) => <tr key={row.id}><td><strong>{row.namaBarang}</strong></td><td>{row.project.namaProject}<small>{row.rkb.nomorRkb}</small></td><td>{row.qty} {row.satuan}</td><td><span className={row.keterangan === "BARANG_TIDAK_ADA" ? styles.findingMissing : styles.findingMismatch}>{row.keterangan === "BARANG_TIDAK_ADA" ? "Barang Tidak Ada" : "Tidak Sesuai"}</span></td><td>{row.alasanKondisi || "Alasan belum diisi"}</td><td><Link href={`/ga/monitoring-rkb/${row.project.id}/rkb/${row.rkb.id}`}>Lihat RKB</Link></td></tr>)}
      {!tampil.length && <tr><td colSpan={6}>Tidak ada temuan untuk filter ini.</td></tr>}
    </tbody></table></div>
  </main>;
}
