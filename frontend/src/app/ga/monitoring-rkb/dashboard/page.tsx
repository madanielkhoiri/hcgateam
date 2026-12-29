"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Boxes, Clock3, ClipboardList, PackageCheck } from "lucide-react";
import { monitoringRkbApi, type KategoriRkb, type ProjectRkb } from "@/lib/monitoring-rkb-api";
import { umurBarangHari } from "../shared";
import styles from "../monitoring-rkb.module.css";

const kategori: Array<{ value: KategoriRkb; label: string }> = [
  { value: "PROJECT", label: "Project" },
  { value: "MAINTENANCE", label: "Maintenance" },
  { value: "ATK", label: "ATK" },
  { value: "MATERIAL_ALAM", label: "Material Alam" },
  { value: "MEP", label: "MEP" },
  { value: "CIVIL", label: "Civil" },
];
const statusColors = ["#9aa9bb", "#1687f8", "#10a572"];

export default function DashboardRkb() {
  const [data, setData] = useState<ProjectRkb[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    monitoringRkbApi.daftarProject()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Data dashboard gagal dimuat."));
  }, []);

  const semuaRkb = useMemo(() => data.flatMap((project) => project.rkb), [data]);
  const semuaBarang = useMemo(() => semuaRkb.flatMap((rkb) => rkb.barang.map((barang) => ({ barang, rkb }))), [semuaRkb]);
  const legacyKategori: Array<{ value: KategoriRkb; label: string }> = [
    { value: "FURNITURE", label: "Furniture (data lama)" },
    { value: "BANGUNAN", label: "Bangunan (data lama)" },
  ];
  const grafikKategori = [...kategori, ...legacyKategori.filter((item) => data.some((project) => project.kategori === item.value))]
    .map((item) => ({ ...item, total: data.filter((project) => project.kategori === item.value).length }));
  const grafikStatus = [
    { label: "Menunggu Approval", total: semuaRkb.filter((rkb) => rkb.status === "WAITING_APPROVAL").length },
    { label: "Menunggu Supply", total: semuaRkb.filter((rkb) => rkb.status === "WAITING_SUPPLY").length },
    { label: "Close", total: semuaRkb.filter((rkb) => rkb.status === "CLOSE").length },
  ];
  const barangTelat = semuaBarang.filter(({ barang, rkb }) => barang.status !== "CLOSE" && umurBarangHari(barang, rkb.tanggal) >= 7);
  const jumlahTemuan = semuaBarang.filter(({ barang }) => barang.keterangan === "TIDAK_SESUAI" || barang.keterangan === "BARANG_TIDAK_ADA").length;
  const maksimumKategori = Math.max(1, ...grafikKategori.map((item) => item.total));
  const totalStatus = grafikStatus.reduce((total, item) => total + item.total, 0);
  let sudut = 0;
  const irisanDonut = grafikStatus.map((item, index) => {
    const awal = sudut;
    sudut += totalStatus ? (item.total / totalStatus) * 360 : 0;
    return `${statusColors[index]} ${awal}deg ${sudut}deg`;
  }).join(", ");
  const perhatian = data.flatMap((project) => project.rkb.flatMap((rkb) => {
    const openAges = rkb.barang.filter((barang) => barang.status !== "CLOSE")
      .map((barang) => umurBarangHari(barang, rkb.tanggal));
    const maxAge = openAges.length ? Math.max(...openAges) : 0;
    return maxAge >= 7 ? [{ project, rkb, maxAge }] : [];
  })).sort((a, b) => b.maxAge - a.maxAge);

  return (
    <main className={styles.page}>
      <header className={styles.dashboardHeading}>
        <h1>Dashboard Monitoring RKB</h1>
        <p>Grafik ringkasan berdasarkan kategori dan status pengadaan.</p>
      </header>
      {error && <div className={styles.error} role="alert">{error}</div>}

      <section className={styles.dashboardKpis} aria-label="Ringkasan RKB">
        {[
          { label: "Total RKB", value: semuaRkb.length, icon: <ClipboardList size={25} />, tone: "blue" },
          { label: "Total Barang", value: semuaBarang.length, icon: <Boxes size={25} />, tone: "teal" },
          { label: "Barang Telat", value: barangTelat.length, icon: <Clock3 size={25} />, tone: barangTelat.length ? "red" : "amber" },
          { label: "Temuan", value: jumlahTemuan, icon: <PackageCheck size={25} />, tone: jumlahTemuan ? "amber" : "green" },
        ].map((item) => (
          <article className={`${styles.dashboardKpi} ${styles[`kpi${item.tone}`]}`} key={item.label}>
            <span className={styles.kpiIcon}>{item.icon}</span>
            <div><span className={styles.kpiLabel}>{item.label}</span><strong>{item.value}</strong></div>
          </article>
        ))}
      </section>

      <section className={styles.dashboardCharts}>
        <article className={styles.dashboardPanel}>
          <header className={styles.dashboardPanelHead}><h2>RKB Berdasarkan Kategori</h2><span>Total {data.length} data</span></header>
          <div className={styles.categoryChart}>
            {grafikKategori.map((item) => (
              <div className={styles.categoryChartRow} key={item.value}>
                <span>{item.label}</span>
                <div className={styles.categoryTrack}>
                  <div className={`${styles.categoryFill} ${styles[`fill${item.value}`]}`} style={{ width: `${item.total ? Math.max(2, (item.total / maksimumKategori) * 100) : 0}%` }} />
                </div>
                <strong>{item.total}</strong>
              </div>
            ))}
          </div>
        </article>

        <article className={styles.dashboardPanel}>
          <header className={styles.dashboardPanelHead}><h2>Status Pengadaan</h2><span>Total {semuaRkb.length} RKB</span></header>
          <div className={styles.statusChartBody}>
            <div className={styles.statusDonut} style={{ background: totalStatus ? `conic-gradient(${irisanDonut})` : "#eaf0f6" }} aria-label={`Total ${totalStatus} RKB`}>
              <div className={styles.statusDonutCenter}><span>Total</span><strong>{totalStatus}</strong></div>
            </div>
            <div className={styles.statusLegend}>
              {grafikStatus.map((item, index) => (
                <div className={styles.statusLegendRow} key={item.label}>
                  <i style={{ backgroundColor: statusColors[index] }} />
                  <span>{item.label}</span><strong>{item.total}</strong>
                </div>
              ))}
            </div>
          </div>
        </article>
      </section>

      <section className={styles.attentionPanel}>
        <header className={styles.attentionHead}>
          <span className={styles.attentionIcon}><AlertTriangle size={21} /></span>
          <div><h2>Perhatian</h2><p>{perhatian.length ? "Ada barang yang melewati batas waktu pengadaan." : "Tidak ada RKB yang melewati batas waktu pengadaan."}</p></div>
          <strong className={styles.attentionCount}>{perhatian.length} RKB</strong>
        </header>
        {perhatian.length ? (
          <div className={styles.attentionList}>
            {perhatian.map(({ project, rkb, maxAge }) => (
              <article className={`${styles.attentionRow} ${maxAge >= 14 ? styles.attentionCritical : styles.attentionWarning}`} key={`${project.id}-${rkb.id}`}>
                <span className={styles.attentionStatus}><Clock3 size={18} /><strong>RKB Telat</strong></span>
                <span className={styles.attentionAge}>{maxAge >= 14 ? "14+ hari" : `${maxAge} hari`}</span>
                <span className={styles.attentionProject}><small>Project</small><strong>{project.namaProject}</strong></span>
                <span className={styles.attentionNumber}><small>No. RKB</small><strong>{rkb.nomorRkb}</strong></span>
                <Link href={`/ga/monitoring-rkb/${project.id}/rkb/${rkb.id}`}>Lihat RKB <span aria-hidden="true">→</span></Link>
              </article>
            ))}
          </div>
        ) : (
          <div className={styles.attentionEmpty}>Semua RKB masih dalam batas waktu.</div>
        )}
      </section>
    </main>
  );
}
