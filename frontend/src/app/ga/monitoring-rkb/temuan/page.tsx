"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { monitoringRkbApi, type BarangRkb, type MonitoringRkb, type ProjectRkb } from "@/lib/monitoring-rkb-api";
import { Stats, Riwayat, kondisi } from "../shared";

export default function TemuanRkbPage() {
  const [projects, setProjects] = useState<ProjectRkb[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("SEMUA");

  useEffect(() => {
    monitoringRkbApi
      .daftarProject()
      .then(setProjects)
      .catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat temuan RKB."));
  }, []);

  const [kategori, setKategori] = useState("");
  const [arsip, setArsip] = useState(false);
  const temuan = useMemo(
    () =>
      projects.flatMap((project) =>
        project.rkb.flatMap((rkb) =>
          rkb.barang.flatMap((barang) => {
            const hasil: Array<BarangRkb & { project: ProjectRkb; rkb: MonitoringRkb; recordKey: string; tanggalTemuan: string | null; temuanAktif: boolean }> = [];
            if (arsip) {
              (barang.riwayat ?? []).forEach((entry, index) => {
                if (entry.kondisi === "TIDAK_SESUAI" || entry.kondisi === "BARANG_TIDAK_ADA") {
                  hasil.push({ ...barang, keterangan: entry.kondisi, alasanKondisi: entry.catatan, project, rkb, recordKey: `riwayat-${barang.id}-${index}`, tanggalTemuan: entry.tanggal, temuanAktif: false });
                }
              });
            }
            if (barang.keterangan === "TIDAK_SESUAI" || barang.keterangan === "BARANG_TIDAK_ADA") {
              hasil.push({ ...barang, project, rkb, recordKey: `aktif-${barang.id}`, tanggalTemuan: null, temuanAktif: true });
            }
            return hasil;
          }),
        ),
      ),
    [projects, arsip],
  );

  const tampil = temuan.filter(
    (row) =>
      (!kategori || row.project.kategori === kategori) &&
      (status === "SEMUA" || status === row.keterangan) &&
      [
        row.namaBarang,
        row.project.namaProject,
        row.rkb.nomorRkb,
        row.alasanKondisi,
        ...(row.riwayat ?? []).map((e) => e.catatan),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const counts = ["TIDAK_SESUAI", "BARANG_TIDAK_ADA"].map(
    (k) => tampil.filter((b) => b.keterangan === k).length,
  );
  const categories = ["PROJECT", "MAINTENANCE", "ATK", "MATERIAL_ALAM", "MEP", "CIVIL", ...["FURNITURE", "BANGUNAN"].filter((c) => projects.some((project) => project.kategori === c))];
  function unduh() {
    const rows = [
      ["Barang", "Proyek", "Nomor RKB", "Jumlah", "Satuan", "Kondisi", "Catatan", "Riwayat"],
      ...tampil.map((b) => [
        b.namaBarang,
        b.project.namaProject,
        b.rkb.nomorRkb,
        b.qty,
        b.satuan,
        b.keterangan ? kondisi[b.keterangan] : "",
        b.alasanKondisi,
        b.riwayat?.map((e) => [e.tanggal ?? "Data awal", e.kondisi, e.catatan].join(" ")).join(" | "),
      ]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v ?? "")
                .replace(/^([\s]*[=@+\-])/, "'$1")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    a.download = "temuan-rkb.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <main>
      <header className="heading">
        <div>
          <div className="eyebrow">Dashboard Temuan</div>
          <h1>Barang Tidak Sesuai & Tidak Ada</h1>
          <p>Semua temuan dari seluruh RKB tampil otomatis di sini.</p>
        </div>
        <button className="secondary" onClick={unduh}>
          ↓ Unduh rekap
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      <Stats
        items={[
          ["Total temuan", tampil.length, "blue"],
          ["Barang tidak sesuai", counts[0], "amber"],
          ["Barang tidak ada", counts[1], "red"],
          ["RKB terdampak", new Set(tampil.map((b) => b.rkb.id)).size],
        ]}
      />
      <div className="insights">
        <div className="insight">
          <h3>Temuan menurut kondisi</h3>
          {[...counts, ...(arsip ? [tampil.length - counts[0] - counts[1]] : [])].map((n, i) => (
            <div key={i} className="bar-row">
              <span>{["Tidak sesuai", "Tidak ada", "Riwayat lainnya"][i]}</span>
              <div className="bar-bg">
                <div
                  className={i === 1 ? "bar-fill red" : "bar-fill"}
                  style={{
                    width: (100 * n) / (tampil.length || 1) + "%",
                    background: i === 2 ? "#078579" : undefined,
                  }}
                />
              </div>
              <b>{n}</b>
            </div>
          ))}
        </div>
        <div className="insight">
          <h3>Temuan per kategori</h3>
          <div className="mini-cats">
            {categories.map((c) => (
              <span key={c}>
                {c} <b>{tampil.filter((b) => b.project.kategori === c).length}</b>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="filterbar">
        <input
          placeholder="Cari barang, proyek atau nomor RKB"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Kondisi" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="SEMUA">Semua kondisi</option>
          {Object.entries(kondisi).map(
            ([k, v]) =>
              (arsip || k !== "SESUAI") && (
                <option key={k} value={k}>
                  {v}
                </option>
              ),
          )}
        </select>
        <select aria-label="Kategori" value={kategori} onChange={(e) => setKategori(e.target.value)}>
          <option value="">Semua kategori</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label>
          <input
            style={{ width: "auto", height: "auto" }}
            type="checkbox"
            checked={arsip}
            onChange={(e) => {
              setArsip(e.target.checked);
              setStatus("SEMUA");
            }}
          />{" "}
          Sertakan riwayat selesai
        </label>
      </div>
      <section className="detail-card">
        <div className="table-title">Daftar Kejadian Temuan · {tampil.length} kejadian</div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {["No", "Barang", "Proyek / RKB", "Jumlah", "Kondisi", "Status RKB", "Aksi"].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tampil.map((b, i) => (
                <tr key={b.recordKey}>
                  <td>{i + 1}</td>
                  <td>
                    <strong>{b.namaBarang}</strong>
                    <small>{b.spesifikasi}</small>
                    {!b.temuanAktif ? <small>Catatan riwayat</small> : <Riwayat item={b} />}
                  </td>
                  <td>
                    {b.project.namaProject}
                    <small>{b.rkb.nomorRkb}</small>
                  </td>
                  <td>
                    {b.qty} {b.satuan}
                  </td>
                  <td>
                    <span
                      className={
                        "pill " +
                        (b.keterangan === "BARANG_TIDAK_ADA"
                          ? "red"
                          : b.keterangan === "TIDAK_SESUAI"
                            ? "amber"
                            : "teal")
                      }
                    >
                      {b.keterangan ? kondisi[b.keterangan] : "Belum diperiksa"}
                    </span>
                    <small>{b.alasanKondisi}</small>
                    {b.tanggalTemuan ? <small>{new Date(b.tanggalTemuan).toLocaleString("id-ID", { timeZone: "Asia/Makassar", dateStyle: "medium", timeStyle: "short" })} WITA</small> : <small>Temuan aktif</small>}
                  </td>
                  <td>{b.status?.replaceAll("_", " ")}</td>
                  <td>
                    <Link
                      className="link-button"
                      href={"/ga/monitoring-rkb/" + b.project.id + "/rkb/" + b.rkb.id + "#barang-" + b.id}
                    >
                      Buka RKB →
                    </Link>
                  </td>
                </tr>
              ))}
              {!tampil.length && !error && (
                <tr>
                  <td colSpan={7}>Tidak ada temuan.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
