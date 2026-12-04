"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { getStoredUser } from "@/lib/access-control";
import {
  Building,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileSignature,
  FileStack,
  FileText,
  Gauge,
  HardHat,
  LineChart,
  PackageCheck,
  Percent,
  Ruler,
  ShieldAlert,
  TrendingUp,
  Trophy,
  UsersRound,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  epromApi,
  formatWaktuRelatif,
  isEpromOwner,
  LABEL_STATUS_DEVIASI,
  type DashboardRingkasanEprom,
  type ProgressItem,
} from "@/lib/eprom-api";
import { ProgressTrendChart } from "@/components/civil-project/progress-trend-chart";
import styles from "./project-dashboard.module.css";

const quickActions = [
  { label: "Shop Drawing", href: "/civil/project/engineer?tab=shop-drawing", icon: Ruler, accent: "#0868f6", soft: "#eaf2ff" },
  { label: "Material Approval", href: "/civil/project/engineer?tab=material-approval", icon: FileText, accent: "#07984c", soft: "#e4f7ec" },
  { label: "Checklist Pekerjaan", href: "/civil/project/konstruksi?tab=checklist-tahapan", icon: ClipboardCheck, accent: "#7a4ce0", soft: "#f0ebff" },
  { label: "Inspeksi Area", href: "/civil/project/konstruksi?tab=inspeksi-area", icon: Eye, accent: "#ef7100", soft: "#fff2df" },
  { label: "Laporan Harian", href: "/civil/project/konstruksi?tab=progress-harian", icon: CalendarDays, accent: "#0aa3a3", soft: "#e4f7f7" },
  { label: "Laporan Mingguan", href: "/civil/project/konstruksi?tab=progress-mingguan", icon: CalendarRange, accent: "#0868f6", soft: "#eaf2ff" },
  { label: "Opname Pekerjaan", href: "/civil/project/financial", icon: Percent, accent: "#d53535", soft: "#ffeded" },
  { label: "Dokumen", href: "/civil/project/dokumen", icon: FileStack, accent: "#7a4ce0", soft: "#f0ebff" },
];

const projectAreaModules = [
  { label: "Engineer", href: "/civil/project/engineer", icon: HardHat, accent: "#0868f6", soft: "#eaf2ff" },
  { label: "Konstruksi", href: "/civil/project/konstruksi", icon: Building, accent: "#07984c", soft: "#e4f7ec" },
  { label: "Meeting Progress", href: "/civil/project/meeting", icon: UsersRound, accent: "#7a4ce0", soft: "#f0ebff" },
  { label: "Dokumen", href: "/civil/project/dokumen", icon: FileStack, accent: "#ef7100", soft: "#fff2df" },
  { label: "Financial & Monitoring", href: "/civil/project/financial", icon: Percent, accent: "#0aa3a3", soft: "#e4f7f7" },
  { label: "Project Closing", href: "/civil/project/closing", icon: PackageCheck, accent: "#d53535", soft: "#ffeded" },
];

const ownerAreaGroups = [
  {
    label: "Tender",
    icon: CheckCircle2,
    accent: "#0868f6",
    soft: "#eaf2ff",
    href: "/civil/project/tender",
    items: ["Upload Dokumen Tender", "Undangan Peserta Tender", "Klasifikasi Tender"],
  },
  {
    label: "Penentuan Pemenang",
    icon: Trophy,
    accent: "#ef7100",
    soft: "#fff2df",
    href: "/civil/project/tender",
    items: ["Evaluasi Penawaran (SPH)", "Bandingkan Harga Final", "Penetapan Pemenang Otomatis"],
  },
  {
    label: "Kontrak",
    icon: FileSignature,
    accent: "#7a4ce0",
    soft: "#f0ebff",
    href: "/civil/project/kontrak",
    items: ["Pembuatan Kontrak", "Legalitas Vendor"],
  },
];

const JUMLAH_LAPORAN_PER_HALAMAN = 7;

/** Hitung naik dari 0 ke target (persen) selama sekian ms, dipakai buat animasi angka & progress bar. */
function useCountUp(target: number, durasiMs = 1000): number {
  const [nilai, setNilai] = useState(0);

  useEffect(() => {
    let frame: number;
    const mulai = performance.now();
    const dari = 0;

    function tick(sekarang: number) {
      const t = Math.min(1, (sekarang - mulai) / durasiMs);
      const easeOut = 1 - Math.pow(1 - t, 3);
      setNilai(dari + (target - dari) * easeOut);
      if (t < 1) frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durasiMs]);

  return nilai;
}

function ProgressPerProjectRow({
  namaProject,
  href,
  persen,
  planned,
  deviasi,
}: {
  namaProject: string;
  href: string;
  persen: number;
  planned: number;
  deviasi: number;
}) {
  const persenTampil = useCountUp(Math.min(100, Math.max(0, persen)));

  return (
    <li className={styles.progressRow}>
      <div className={styles.progressRowTop}>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className={styles.progressIconBox}>
            <Building size={14} />
          </span>
          <Link href={href}>{namaProject}</Link>
        </span>
        <span style={{ display: "flex", gap: 10, fontSize: 12 }}><b style={{ color: "#ef7100" }}>Planned {planned.toFixed(1)}%</b><b style={{ color: "#0868f6" }}>Actual {persen.toFixed(1)}%</b><b style={{ color: deviasi >= 0 ? "#07984c" : "#d53535" }}>Deviasi {deviasi >= 0 ? "+" : ""}{deviasi.toFixed(1)}%</b></span>
      </div>
      <div className={styles.progressBarTrack}>
        <div className={styles.progressBarFill} style={{ width: `${persenTampil}%` }} />
      </div>
    </li>
  );
}

export default function CivilProjectDashboardPage() {
  const router = useRouter();
  const [boleh, setBoleh] = useState<boolean | null>(null);
  const [ringkasan, setRingkasan] = useState<DashboardRingkasanEprom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterChartId, setFilterChartId] = useState<number | "semua">("semua");
  const [projectDeviasiId, setProjectDeviasiId] = useState<number | null>(null);
  const [deviasiItems, setDeviasiItems] = useState<ProgressItem[]>([]);
  const [deviasiLoading, setDeviasiLoading] = useState(false);
  const [deviasiError, setDeviasiError] = useState<string | null>(null);
  const [halamanLaporan, setHalamanLaporan] = useState(1);

  useEffect(() => {
    // Dashboard ini berisi ringkasan lintas Vendor/Tender, khusus Owner.
    // Akun Vendor dialihkan ke Daftar Project miliknya sendiri.
    if (!isEpromOwner(getStoredUser())) {
      router.replace("/civil/project/engineer");
      return;
    }
    setBoleh(true);
  }, [router]);

  useEffect(() => {
    if (!boleh) return;

    epromApi.dashboard
      .ringkasan()
      .then((data) => {
        setRingkasan(data);
        setProjectDeviasiId((cur) => cur ?? data.progressPerProject[0]?.id ?? null);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Gagal memuat ringkasan"));
  }, [boleh]);

  const muatDeviasi = useCallback(() => {
    if (!projectDeviasiId) {
      setDeviasiItems([]);
      return;
    }
    setDeviasiLoading(true);
    epromApi.progress
      .mingguanTerbaru(projectDeviasiId)
      .then(setDeviasiItems)
      .catch((err: unknown) => setDeviasiError(err instanceof Error ? err.message : "Gagal memuat data"))
      .finally(() => setDeviasiLoading(false));
  }, [projectDeviasiId]);

  useEffect(muatDeviasi, [muatDeviasi]);

  useEffect(() => {
    setHalamanLaporan(1);
  }, [projectDeviasiId]);

  const trendTertampil = useMemo(() => {
    if (!ringkasan) return [];
    if (filterChartId === "semua") return ringkasan.progressTrend;
    return ringkasan.progressTrend.filter((s) => s.id === filterChartId);
  }, [ringkasan, filterChartId]);

  const totalHalamanLaporan = Math.max(
    1,
    Math.ceil(deviasiItems.length / JUMLAH_LAPORAN_PER_HALAMAN),
  );
  const awalLaporan = (halamanLaporan - 1) * JUMLAH_LAPORAN_PER_HALAMAN;
  const laporanTertampil = deviasiItems.slice(
    awalLaporan,
    awalLaporan + JUMLAH_LAPORAN_PER_HALAMAN,
  );

  const cards = [
    {
      label: "Total Project",
      value: ringkasan?.totalProject ?? 0,
      sub: "Project berjalan",
      icon: Building,
      accent: "#0868f6",
      soft: "#eaf2ff",
    },
    {
      label: "Tender Aktif",
      value: ringkasan?.tenderAktif ?? 0,
      sub: "Dalam proses",
      icon: FileStack,
      accent: "#07984c",
      soft: "#e4f7ec",
    },
    {
      label: "Approval Pending",
      value: ringkasan?.approvalPending ?? 0,
      sub: "Menunggu review Owner",
      icon: ClipboardCheck,
      accent: "#ef7100",
      soft: "#fff2df",
    },
    {
      label: "Legalitas Belum Lengkap",
      value: ringkasan?.legalitasBelumLengkap ?? 0,
      sub: "Vendor perlu ditindaklanjuti",
      icon: ShieldAlert,
      accent: "#d53535",
      soft: "#ffeded",
    },
    {
      label: "Progress Fisik",
      value:
        ringkasan?.progressFisikRataRata !== null && ringkasan?.progressFisikRataRata !== undefined
          ? `${ringkasan.progressFisikRataRata}%`
          : "-",
      sub: "Rata-rata Actual Laporan Mingguan",
      icon: TrendingUp,
      accent: "#7a4ce0",
      soft: "#f0ebff",
    },
  ];

  if (!boleh) {
    return null;
  }

  return (
    <div className={styles.page}>
      <div className={styles.statRow}>
        {cards.map((card) => {
          const CardIcon = card.icon;

          return (
            <div className={styles.statCard} key={card.label}>
              <span
                className={styles.statIcon}
                style={{ color: card.accent, background: card.soft }}
              >
                <CardIcon size={22} />
              </span>
              <div>
                <strong>{card.value}</strong>
                <span>{card.label}</span>
                <small>{card.sub}</small>
              </div>
            </div>
          );
        })}
      </div>

      <div className={styles.topGrid}>
        <div className={styles.chartCard}>
          <div className={`${styles.areaHeader} ${styles.chartHeaderRow}`}>
            <span style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <LineChart size={18} />
              Progress Proyek
            </span>
            {ringkasan && ringkasan.progressPerProject.length > 0 && (
              <select
                className={styles.chartFilter}
                value={filterChartId}
                onChange={(e) =>
                  setFilterChartId(e.target.value === "semua" ? "semua" : Number(e.target.value))
                }
              >
                <option value="semua">Semua Proyek</option>
                {ringkasan.progressPerProject.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.namaProject}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className={styles.chartBody}>
            {trendTertampil.length > 0 ? (
              <ProgressTrendChart
                seri={trendTertampil}
                detail={filterChartId !== "semua"}
              />
            ) : (
              <p className={styles.emptyText} style={{ margin: 0 }}>
                Belum ada data Laporan Mingguan untuk ditampilkan.
              </p>
            )}
          </div>
        </div>

        <div className={styles.areaCard}>
          <div className={`${styles.areaHeader} ${styles.areaHeaderProgress}`}>
            <Gauge size={18} />
            <span>Progress per Project</span>
          </div>

          {error && <p className={styles.errorText}>{error}</p>}

          {!error && (ringkasan?.progressPerProject.length ?? 0) === 0 && (
            <p className={styles.emptyText}>Belum ada data Laporan Mingguan.</p>
          )}

          <ul className={styles.progressList}>
            {ringkasan?.progressPerProject.map((item) => (
              <ProgressPerProjectRow
                key={item.id}
                namaProject={item.namaProject}
                href={`/civil/project/konstruksi/${item.id}?tab=progress-mingguan`}
                persen={item.progressPersen}
                planned={item.plannedPersen ?? item.progressPersen}
                deviasi={item.deviasiPersen ?? 0}
              />
            ))}
          </ul>
        </div>

        <div className={styles.notifCard}>
          <div className={styles.areaHeaderNotif}>
            <span>Notifikasi Terbaru</span>
          </div>

          {!error && (ringkasan?.aktivitasTerbaru.length ?? 0) === 0 && (
            <p className={styles.emptyText}>Belum ada aktivitas.</p>
          )}

          <ul className={styles.notifList}>
            {ringkasan?.aktivitasTerbaru.map((item, index) => {
              const isi = (
                <>
                  <span className={`${styles.notifDot} ${styles[`notif${item.jenis ?? "TENDER"}`] ?? ""}`} />
                  <div>
                    <p>{item.pesan}</p>
                    <small>{formatWaktuRelatif(item.waktu)}</small>
                  </div>
                </>
              );
              return (
                <li key={index}>
                  {item.href ? (
                    <Link href={item.href} className={styles.notifLink}>
                      {isi}
                    </Link>
                  ) : (
                    isi
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className={styles.quickActions}>
        {quickActions.map((item) => {
          const ItemIcon = item.icon;

          return (
            <Link
              key={item.label}
              href={item.href}
              className={styles.quickActionBtn}
              style={{ color: item.accent }}
            >
              <span
                className={styles.quickActionIcon}
                style={{ color: item.accent, background: item.soft }}
              >
                <ItemIcon size={18} />
              </span>
              <span style={{ color: "#26405f" }}>{item.label}</span>
            </Link>
          );
        })}
      </div>

      <div className={styles.bottomGrid}>
        <div className={styles.areaCard}>
          <div className={styles.plainHeader}>
            <span className={`${styles.headerBadge} ${styles.headerBadgeOwner}`}>
              <ClipboardCheck size={15} />
              Owner Area
            </span>
          </div>

          <div className={styles.ownerAreaGrid}>
            {ownerAreaGroups.map((group) => {
              const GroupIcon = group.icon;

              return (
                <div key={group.label} className={styles.ownerAreaColumn}>
                  <span className={styles.ownerAreaIcon} style={{ color: group.accent }}>
                    <GroupIcon size={20} />
                  </span>
                  <strong>{group.label}</strong>

                  <ul>
                    {group.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>

                  <Link
                    href={group.href}
                    className={styles.ownerAreaButton}
                    style={{ background: group.accent }}
                  >
                    Lihat Semua
                  </Link>
                </div>
              );
            })}
          </div>
        </div>

        <div className={styles.areaCard}>
          <div className={styles.plainHeader}>
            <span className={`${styles.headerBadge} ${styles.headerBadgeProject}`}>
              <Building size={15} />
              Project Area
            </span>
          </div>

          <div className={styles.projectIconGrid}>
            {projectAreaModules.map((item) => {
              const ItemIcon = item.icon;

              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={styles.projectIconBtn}
                  style={{ background: item.soft }}
                >
                  <span
                    className={styles.quickActionIcon}
                    style={{ color: item.accent, background: "#ffffff" }}
                  >
                    <ItemIcon size={20} />
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className={styles.areaCard}>
          <div className={styles.miniCardHeader}>
            <strong>Laporan Mingguan</strong>
            {ringkasan && ringkasan.progressPerProject.length > 0 && (
              <select
                value={projectDeviasiId ?? ""}
                  onChange={(e) => setProjectDeviasiId(Number(e.target.value))}
              >
                {ringkasan.progressPerProject.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.namaProject}
                  </option>
                ))}
              </select>
            )}
          </div>

          {deviasiError && <p className={styles.errorText}>{deviasiError}</p>}
          {deviasiLoading && <p className={styles.emptyText}>Memuat...</p>}
          {!deviasiLoading && deviasiItems.length === 0 && (
            <p className={styles.emptyText}>Belum ada data Laporan Mingguan untuk project ini.</p>
          )}

          {deviasiItems.length > 0 && (
            <div className={styles.miniTableWrap}>
              <table className={styles.miniTable}>
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Pekerjaan</th>
                    <th>Planned</th>
                    <th>Actual</th>
                    <th>Deviasi</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {laporanTertampil.map((item, index) => (
                    <tr key={item.id}>
                      <td>{awalLaporan + index + 1}</td>
                      <td>{item.namaPekerjaan}</td>
                      <td>{item.planned}%</td>
                      <td>{item.actual}%</td>
                      <td>
                        {item.deviasi !== undefined
                          ? `${item.deviasi > 0 ? "+" : ""}${item.deviasi}%`
                          : "-"}
                      </td>
                      <td>
                        {item.status && (
                          <span
                            className={styles.statusDot}
                            style={{
                              background:
                                item.status === "ON_TRACK"
                                  ? "#07984c"
                                  : item.status === "WASPADA"
                                    ? "#d97706"
                                    : "#d53535",
                            }}
                            title={LABEL_STATUS_DEVIASI[item.status]}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {deviasiItems.length > JUMLAH_LAPORAN_PER_HALAMAN && (
            <div className={styles.tablePagination}>
              <button
                type="button"
                onClick={() => setHalamanLaporan((nilai) => Math.max(1, nilai - 1))}
                disabled={halamanLaporan === 1}
              >
                Sebelumnya
              </button>
              <span>Halaman {halamanLaporan} dari {totalHalamanLaporan}</span>
              <button
                type="button"
                onClick={() => setHalamanLaporan((nilai) => Math.min(totalHalamanLaporan, nilai + 1))}
                disabled={halamanLaporan === totalHalamanLaporan}
              >
                Berikutnya
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}



