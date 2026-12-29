"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { History, Search } from "lucide-react";
import { monitoringRkbApi, type KeteranganRkb, type ProjectRkb } from "@/lib/monitoring-rkb-api";
import { kondisi, Stats } from "../shared";

type Kejadian = {
  key: string;
  tanggal: string | null;
  kondisi: KeteranganRkb;
  catatan: string | null;
  namaBarang: string;
  qty: number;
  satuan: string;
  project: ProjectRkb;
  rkb: ProjectRkb["rkb"][number];
  barangId: number;
};

function tanggal(value: string | null) {
  if (!value) return "Tanggal tidak tercatat";
  return new Date(value).toLocaleString("id-ID", {
    timeZone: "Asia/Makassar",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " WITA";
}

export default function HistoryBarangPage() {
  const [projects, setProjects] = useState<ProjectRkb[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("SEMUA");

  useEffect(() => {
    monitoringRkbApi.daftarProject().then(setProjects).catch((err) =>
      setError(err instanceof Error ? err.message : "Gagal memuat history barang."),
    );
  }, []);

  const kejadian = useMemo(() => projects.flatMap((project) =>
    project.rkb.flatMap((rkb) => rkb.barang.flatMap((barang) =>
      (barang.riwayat ?? [])
        .filter((entry) => entry.kondisi === "TIDAK_SESUAI" || entry.kondisi === "BARANG_TIDAK_ADA")
        .map((entry, index) => ({
          key: `${barang.id}-${index}`,
          tanggal: entry.tanggal,
          kondisi: entry.kondisi as KeteranganRkb,
          catatan: entry.catatan,
          namaBarang: barang.namaBarang,
          qty: barang.qty,
          satuan: barang.satuan,
          project,
          rkb,
          barangId: barang.id!,
        })),
    )),
  ), [projects]);

  const tampil = kejadian
    .filter((item) => filter === "SEMUA" || item.kondisi === filter)
    .filter((item) => [item.namaBarang, item.project.namaProject, item.rkb.nomorRkb, item.rkb.requestBy, item.catatan]
      .join(" ").toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (b.tanggal ?? "").localeCompare(a.tanggal ?? ""));
  const tidakSesuai = tampil.filter((item) => item.kondisi === "TIDAK_SESUAI").length;
  const tidakAda = tampil.filter((item) => item.kondisi === "BARANG_TIDAK_ADA").length;

  return (
    <main>
      <header className="heading">
        <div>
          <div className="eyebrow"><History size={15} /> Riwayat Penerimaan</div>
          <h1>History Barang</h1>
          <p>Catatan kejadian barang tidak sesuai dan barang tidak ada, termasuk temuan yang sudah ditindaklanjuti.</p>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <Stats items={[["Total kejadian", tampil.length, "blue"], ["Tidak sesuai", tidakSesuai, "amber"], ["Barang tidak ada", tidakAda, "red"]]} />
      <div className="filterbar">
        <label className="searchBox"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari barang, RKB, peminta, atau keterangan" /></label>
        <select aria-label="Filter kondisi" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="SEMUA">Semua kejadian</option>
          <option value="TIDAK_SESUAI">Barang tidak sesuai</option>
          <option value="BARANG_TIDAK_ADA">Barang tidak ada</option>
        </select>
      </div>
      <section className="detail-card">
        <div className="table-title">Riwayat kejadian · {tampil.length}</div>
        <div className="table-wrap">
          <table>
            <thead><tr>{["Tanggal kejadian", "Barang", "Proyek / nomor RKB", "Request By", "Jumlah", "Temuan dan keterangan", "Aksi"].map((title) => <th key={title}>{title}</th>)}</tr></thead>
            <tbody>
              {tampil.map((item) => (
                <tr key={item.key}>
                  <td>{tanggal(item.tanggal)}</td>
                  <td><strong>{item.namaBarang}</strong></td>
                  <td>{item.project.namaProject}<small>{item.rkb.nomorRkb}</small></td>
                  <td>{item.rkb.requestBy || "—"}</td>
                  <td>{item.qty} {item.satuan}</td>
                  <td>
                    <span className={`pill ${item.kondisi === "BARANG_TIDAK_ADA" ? "red" : "amber"}`}>{kondisi[item.kondisi]}</span>
                    <small>{item.catatan || "Tidak ada keterangan"}</small>
                  </td>
                  <td><Link className="link-button" href={`/ga/monitoring-rkb/${item.project.id}/rkb/${item.rkb.id}#barang-${item.barangId}`}>Buka RKB →</Link></td>
                </tr>
              ))}
              {!tampil.length && !error && <tr><td colSpan={7}>Belum ada history barang sesuai filter.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
