"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Building,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  ClipboardCheck,
  ClipboardList,
  Cog,
  Eye,
  FileCheck2,
  FileSignature,
  FileStack,
  FileText,
  FileWarning,
  FolderOpen,
  Gauge,
  Handshake,
  HardHat,
  ListChecks,
  ListTodo,
  Lock,
  MailWarning,
  Megaphone,
  Menu,
  MessageSquare,
  PackageCheck,
  PenTool,
  Percent,
  Ruler,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  StickyNote,
  TrendingUp,
  Users,
  UsersRound,
  UserCog,
  ScrollText,
  KeyRound,
  LogOut,
  Wrench,
  X,
} from "lucide-react";
import { Suspense, type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import {
  ACCESS_KEYS,
  clearSession,
  formatRole,
  getAccessToken,
  getStoredUser,
  hasAccess,
  isTenderEvaluator,
  saveStoredUser,
  type PortalUser,
} from "@/lib/access-control";
import {
  epromApi,
  isEpromOwner,
  isEpromVendor,
  type DashboardRingkasanEprom,
  type Project,
  type RingkasanPendingClosing,
  type RingkasanPendingEngineer,
  type RingkasanPendingKonstruksi,
  type RingkasanStatusApproval,
  type TipeEngineer,
  type TipeSafetyMeeting,
  type TenderProcess,
} from "@/lib/eprom-api";
import { MobileBottomNav } from "@/components/module-shell/mobile-bottom-nav";
import { PageTransition } from "@/components/page-transition/page-transition";
import { buatInisial } from "@/lib/buat-inisial";
import styles from "./project-layout.module.css";

// ==================================================
// Status sidebar ciut (desktop), disimpan di localStorage per browser.
// Cadangan di memori bila localStorage tidak tersedia (mode privat).
// ==================================================
const KUNCI_SIDEBAR_CIUT = "eprom-sidebar-ciut";
let sidebarCiutCadangan = false;

function bacaSidebarCiut(): boolean {
  try {
    return window.localStorage.getItem(KUNCI_SIDEBAR_CIUT) === "1";
  } catch {
    return sidebarCiutCadangan;
  }
}

function simpanSidebarCiut(ciut: boolean) {
  sidebarCiutCadangan = ciut;
  try {
    window.localStorage.setItem(KUNCI_SIDEBAR_CIUT, ciut ? "1" : "0");
  } catch {
    // tetap pakai cadangan di memori
  }
  window.dispatchEvent(new Event(KUNCI_SIDEBAR_CIUT));
}

function langgananSidebarCiut(ubah: () => void) {
  window.addEventListener(KUNCI_SIDEBAR_CIUT, ubah);
  window.addEventListener("storage", ubah);
  return () => {
    window.removeEventListener(KUNCI_SIDEBAR_CIUT, ubah);
    window.removeEventListener("storage", ubah);
  };
}

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

type NavItem = {
  label: string;
  href: string;
  icon: React.ElementType;
  badge?: number;
  statusBadges?: RingkasanStatusApproval;
};

type NavGroup = {
  id: string;
  label: string;
  icon: React.ElementType;
  items: NavItem[];
  badge?: number;
  statusBadges?: RingkasanStatusApproval;
};

const STATUS_KOSONG: RingkasanStatusApproval = { PENDING: 0, APPROVED: 0, REJECTED: 0 };

function tambahStatus(
  total: RingkasanStatusApproval,
  status?: RingkasanStatusApproval,
): RingkasanStatusApproval {
  if (!status) return total;
  return {
    PENDING: total.PENDING + status.PENDING,
    APPROVED: total.APPROVED + status.APPROVED,
    REJECTED: total.REJECTED + status.REJECTED,
  };
}

const dashboardItem: NavItem = { label: "Dashboard", href: "/civil/project", icon: Gauge };
const dataVendorItem: NavItem = { label: "Data Vendor", href: "/civil/project/vendor", icon: Users };
const performanceVendorItem: NavItem = {
  label: "Performance Vendor",
  href: "/civil/project/performance-vendor",
  icon: TrendingUp,
};

const performanceInternalItem: NavItem = {
  label: "Performance Internal",
  href: "/civil/project/performance-internal",
  icon: TrendingUp,
};

const segeraHadirItems: NavItem[] = [];

const TAB_ENGINEER: { tab: TipeEngineer; label: string; icon: React.ElementType }[] = [
  { tab: "shop-drawing", label: "Shop Drawing", icon: Ruler },
  { tab: "material-approval", label: "Material Approval", icon: FileText },
  { tab: "metode-pekerjaan", label: "Metode Pekerjaan", icon: Wrench },
  { tab: "sertifikasi-pekerjaan", label: "Sertifikasi Pekerjaan", icon: ShieldCheck },
  { tab: "peralatan-list", label: "Daftar Peralatan", icon: ClipboardList },
  { tab: "komisioning-alat-berat", label: "Komisioning Alat Berat", icon: Cog },
];

const TAB_KONSTRUKSI: { tab: string; label: string; icon: React.ElementType }[] = [
  { tab: "checklist-tahapan", label: "Checklist Tahapan Pekerjaan", icon: ClipboardCheck },
  { tab: "inspeksi-area", label: "Inspeksi Area Pekerjaan", icon: Eye },
  { tab: "progress-harian", label: "Laporan Harian", icon: CalendarDays },
  { tab: "progress-mingguan", label: "Laporan Mingguan", icon: CalendarRange },
  { tab: "progress-bulanan", label: "Laporan Bulanan", icon: CalendarCheck },
  { tab: "inspeksi-peralatan", label: "Inspeksi Peralatan", icon: Cog },
  { tab: "tta", label: "TTA", icon: AlertTriangle },
  { tab: "kta", label: "KTA", icon: ShieldAlert },
  { tab: "ibpr", label: "IBPR", icon: FileWarning },
  { tab: "jsa", label: "JSA", icon: FileText },
  { tab: "sosialisasi-jsa", label: "Sosialisasi JSA", icon: Megaphone },
];

const TIPE_KONSTRUKSI_BADGE = new Set(["checklist-tahapan", "ibpr", "jsa"]);

const TAB_MEETING: { tab: string; label: string; icon: React.ElementType }[] = [
  { tab: "meeting", label: "Meeting", icon: CalendarClock },
  { tab: "dokumentasi", label: "Dokumentasi Meeting", icon: Camera },
  { tab: "mom", label: "MOM", icon: ListTodo },
];

const TAB_SAFETY_MEETING: {
  tab: TipeSafetyMeeting;
  label: string;
  icon: React.ElementType;
}[] = [
  { tab: "p5m", label: "P5M", icon: ClipboardCheck },
  { tab: "safety-talk", label: "Safety Talk", icon: MessageSquare },
  { tab: "fatigue-test", label: "Fatigue Test", icon: Gauge },
];

const TAB_DOKUMEN: { tab: string; label: string; icon: React.ElementType }[] = [
  { tab: "surat-teguran", label: "Surat Teguran", icon: MailWarning },
  { tab: "surat-peringatan", label: "Surat Peringatan", icon: ShieldAlert },
  { tab: "coaching-counseling", label: "Coaching & Counseling", icon: MessageSquare },
  { tab: "memo", label: "Memo", icon: StickyNote },
];

const TAB_CLOSING: { tab: string; label: string; icon: React.ElementType }[] = [
  { tab: "as-build-drawing", label: "As Build Drawing", icon: PenTool },
  { tab: "komisioning", label: "Komisioning", icon: Settings2 },
  { tab: "serah-terima", label: "Serah Terima", icon: Handshake },
  { tab: "masa-pemeliharaan-checklist", label: "Checklist Masa Pemeliharaan", icon: ClipboardCheck },
  { tab: "ba-serah-terima", label: "BA Serah Terima", icon: FileCheck2 },
];

type ProjectLayoutProps = {
  children: ReactNode;
};

export default function CivilProjectLayout({ children }: ProjectLayoutProps) {
  return (
    <Suspense fallback={<main className={styles.loading}>Memuat modul Project...</main>}>
      <CivilProjectLayoutInner>{children}</CivilProjectLayoutInner>
    </Suspense>
  );
}

function CivilProjectLayoutInner({ children }: ProjectLayoutProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [user, setUser] = useState<PortalUser | null>(null);
  const [ringkasan, setRingkasan] = useState<DashboardRingkasanEprom | null>(null);
  const [engineerPending, setEngineerPending] = useState(0);
  const [engineerStatus, setEngineerStatus] = useState<RingkasanStatusApproval>(STATUS_KOSONG);
  const [engineerRingkasan, setEngineerRingkasan] = useState<RingkasanPendingEngineer | null>(null);
  const [konstruksiPending, setKonstruksiPending] = useState(0);
  const [konstruksiStatus, setKonstruksiStatus] = useState<RingkasanStatusApproval>(STATUS_KOSONG);
  const [statusPerTipe, setStatusPerTipe] = useState<Record<string, RingkasanStatusApproval>>({});
  const [badgeReadRevision, setBadgeReadRevision] = useState(0);
  const [konstruksiRingkasan, setKonstruksiRingkasan] = useState<RingkasanPendingKonstruksi | null>(
    null,
  );
  const [financialPending, setFinancialPending] = useState(0);
  const [financialRingkasanAktif, setFinancialRingkasanAktif] = useState<number | null>(null);
  const [closingPending, setClosingPending] = useState(0);
  const [closingRingkasan, setClosingRingkasan] = useState<RingkasanPendingClosing | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  // Sidebar desktop bisa diciutkan jadi ikon saja; pilihan diingat per browser.
  const sidebarCiut = useSyncExternalStore(langgananSidebarCiut, bacaSidebarCiut, () => false);
  const [profileOpen, setProfileOpen] = useState(false);
  // null = akses vendor belum selesai dimuat. Pada kondisi ini jangan pernah
  // membuka semua submenu (fail closed), terutama di jaringan mobile lambat.
  const [menuNonaktifVendor, setMenuNonaktifVendor] = useState<string[] | null>(null);
  const [activeTender, setActiveTender] = useState<TenderProcess | null>(null);

  const boleh = isEpromOwner(user);
  const evaluatorTender = isTenderEvaluator(user) && !boleh;
  const vendorSaya = isEpromVendor(user);
  const tenderDetailMatch = /^\/civil\/project\/tender\/(\d+)/.exec(pathname);
  const activeTenderId = tenderDetailMatch ? tenderDetailMatch[1] : null;
  const engineerDetailMatch = /^\/civil\/project\/engineer\/(\d+)/.exec(pathname);
  const activeEngineerProjectId = engineerDetailMatch ? engineerDetailMatch[1] : null;
  const konstruksiDetailMatch = /^\/civil\/project\/konstruksi\/(\d+)/.exec(pathname);
  const activeKonstruksiProjectId = konstruksiDetailMatch ? konstruksiDetailMatch[1] : null;
  const fileDetailMatch = /^\/civil\/project\/project-files\/(\d+)/.exec(pathname);
  const activeFileProjectId = fileDetailMatch ? fileDetailMatch[1] : null;
  const meetingDetailMatch = /^\/civil\/project\/meeting\/(\d+)/.exec(pathname);
  const activeMeetingProjectId = meetingDetailMatch ? meetingDetailMatch[1] : null;
  const safetyMeetingDetailMatch =
    /^\/civil\/project\/safety-meeting\/(\d+)/.exec(pathname);
  const activeSafetyMeetingProjectId = safetyMeetingDetailMatch
    ? safetyMeetingDetailMatch[1]
    : null;
  const dokumenDetailMatch = /^\/civil\/project\/dokumen\/(\d+)/.exec(pathname);
  const activeDokumenProjectId = dokumenDetailMatch ? dokumenDetailMatch[1] : null;
  const financialDetailMatch = /^\/civil\/project\/financial\/(\d+)/.exec(pathname);
  const activeFinancialProjectId = financialDetailMatch ? financialDetailMatch[1] : null;
  const closingDetailMatch = /^\/civil\/project\/closing\/(\d+)/.exec(pathname);
  const activeClosingProjectId = closingDetailMatch ? closingDetailMatch[1] : null;
  const activeTab = searchParams.get("tab");

  useEffect(() => {
    if (!activeTenderId) {
      setActiveTender(null);
      return;
    }
    let aktif = true;
    epromApi.tender.detail(Number(activeTenderId))
      .then((tender) => { if (aktif) setActiveTender(tender); })
      .catch(() => { if (aktif) setActiveTender(null); });
    return () => { aktif = false; };
  }, [activeTenderId]);

  // Project Internal punya vendor bayangan; akses submenunya diatur lewat
  // Data Vendor dan berlaku juga untuk Owner/Admin yang membuka project itu.
  const [menuNonaktifInternal, setMenuNonaktifInternal] = useState<string[] | null>(null);
  const activeProjectId =
    activeEngineerProjectId ??
    activeKonstruksiProjectId ??
    activeFileProjectId ??
    activeMeetingProjectId ??
    activeSafetyMeetingProjectId ??
    activeDokumenProjectId ??
    activeFinancialProjectId ??
    activeClosingProjectId;

  useEffect(() => {
    if (!activeProjectId || vendorSaya) {
      setMenuNonaktifInternal(null);
      return;
    }
    let aktif = true;
    epromApi.project.detail(Number(activeProjectId))
      .then((project) => {
        if (aktif) {
          setMenuNonaktifInternal(
            project.kontrak.vendor.internal ? (project.kontrak.vendor.menuNonaktif ?? []) : null,
          );
        }
      })
      .catch(() => { if (aktif) setMenuNonaktifInternal(null); });
    return () => { aktif = false; };
  }, [activeProjectId, vendorSaya, pathname]);

  const navGroups: NavGroup[] = [
    {
      id: "tender",
      label: "Tender",
      icon: FileStack,
      items: [
        { label: "Daftar Tender", href: "/civil/project/tender", icon: ListChecks },
        ...(activeTenderId && activeTender
          ? [
              ...(boleh
                ? [
                    ...(activeTender.jenisTender !== "INTERNAL" || activeTender.internalAktif ? [{
                      label: "Upload Dokumen",
                      href: `/civil/project/tender/${activeTenderId}?tab=dokumen`,
                      icon: FolderOpen,
                    }] : []),
                    ...(activeTender.jenisTender === "VENDOR" ? [{
                      label: "Undangan Tender",
                      href: `/civil/project/tender/${activeTenderId}?tab=undangan`,
                      icon: Send,
                    }] : []),
                  ]
                : []),
              ...(activeTender.jenisTender === "VENDOR" ? [{
                label: "Klasifikasi & Evaluasi",
                href: `/civil/project/tender/${activeTenderId}?tab=sph`,
                icon: ClipboardList,
              }] : []),
            ]
          : []),
      ],
    },
  ];

  const kontrakGroup: NavGroup = {
    id: "kontrak",
    label: "Kontrak",
    icon: Handshake,
    items: [
      ...(boleh
        ? [{ label: "Pembuatan Kontrak", href: "/civil/project/kontrak", icon: FileSignature }]
        : []),
      ...(vendorSaya
        ? []
        : [{ label: "Legalitas Vendor", href: "/civil/project/kontrak/legalitas", icon: ShieldCheck }]),
    ],
  };

  const totalPendingProjekAktif = engineerRingkasan
    ? Object.values(engineerRingkasan).reduce((a, b) => a + b, 0)
    : null;

  const totalPendingKonstruksiAktif = konstruksiRingkasan
    ? Object.values(konstruksiRingkasan).reduce((a, b) => a + b, 0)
    : null;

  const totalPendingClosingAktif = closingRingkasan
    ? Object.values(closingRingkasan).reduce((a, b) => a + b, 0)
    : null;

  const statusTipeTerlihat = (tipe: string): RingkasanStatusApproval => {
    const status = statusPerTipe[tipe] ?? STATUS_KOSONG;
    if (!vendorSaya || !user) return status;
    const sudahDibaca = typeof window === 'undefined'
      ? 0
      : Number(localStorage.getItem(`eprom-approved-read:${user.id}:${tipe}`) ?? 0);
    return { ...status, APPROVED: Math.max(0, status.APPROVED - sudahDibaca) };
  };

  void badgeReadRevision;
  const engineerStatusTerlihat = {
    ...engineerStatus,
    APPROVED: ['shop-drawing', 'material-approval', 'metode-pekerjaan']
      .reduce((total, tipe) => total + statusTipeTerlihat(tipe).APPROVED, 0),
  };
  const konstruksiStatusTerlihat = {
    ...konstruksiStatus,
    APPROVED: statusTipeTerlihat('checklist-tahapan').APPROVED,
  };

  const projectAreaGroups: NavGroup[] = [
    {
      id: "engineer",
      label: "Engineer",
      icon: HardHat,
      badge: totalPendingProjekAktif ?? engineerPending,
      statusBadges: vendorSaya ? engineerStatusTerlihat : undefined,
      items: [
        { label: "Daftar Project", href: "/civil/project/engineer", icon: ListChecks },
        ...((activeEngineerProjectId ?? (activeTab === 'dokpro' ? activeFileProjectId : null))
          ? TAB_ENGINEER.map((t) => ({
              label: t.label,
              href: `/civil/project/engineer/${activeEngineerProjectId ?? activeFileProjectId}?tab=${t.tab}`,
              icon: t.icon,
              badge: engineerRingkasan?.[t.tab] ?? 0,
              statusBadges: vendorSaya && ['shop-drawing', 'material-approval', 'metode-pekerjaan'].includes(t.tab)
                ? statusTipeTerlihat(t.tab)
                : undefined,
            }))
          : []),
        ...((activeEngineerProjectId ?? activeFileProjectId) ? [{ label: 'Dokpro', href: `/civil/project/project-files/${activeEngineerProjectId ?? activeFileProjectId}?tab=dokpro`, icon: FileText }] : []),
      ],
    },
    {
      id: "konstruksi",
      label: "Konstruksi",
      icon: Building,
      badge: totalPendingKonstruksiAktif ?? konstruksiPending,
      statusBadges: vendorSaya ? konstruksiStatusTerlihat : undefined,
      items: [
        { label: "Daftar Project", href: "/civil/project/konstruksi", icon: ListChecks },
        ...((activeKonstruksiProjectId ?? (activeTab === 'izin-kerja-khusus' ? activeFileProjectId : null))
          ? TAB_KONSTRUKSI.map((t) => ({
              label: t.label,
              href: `/civil/project/konstruksi/${activeKonstruksiProjectId ?? activeFileProjectId}?tab=${t.tab}`,
              icon: t.icon,
              badge: TIPE_KONSTRUKSI_BADGE.has(t.tab)
                ? (konstruksiRingkasan?.[t.tab as keyof RingkasanPendingKonstruksi] ?? 0)
                : 0,
              statusBadges: vendorSaya && t.tab === 'checklist-tahapan'
                ? statusTipeTerlihat(t.tab)
                : undefined,
            }))
          : []),
        ...((activeKonstruksiProjectId ?? activeFileProjectId) ? [{ label: 'Izin Kerja Khusus', href: `/civil/project/project-files/${activeKonstruksiProjectId ?? activeFileProjectId}?tab=izin-kerja-khusus`, icon: ShieldCheck }] : []),
      ],
    },
    {
      id: "meeting",
      label: "Meeting Progress",
      icon: UsersRound,
      items: [
        { label: "Daftar Project", href: "/civil/project/meeting", icon: ListChecks },
        ...(activeMeetingProjectId
          ? TAB_MEETING.map((t) => ({
              label: t.label,
              href: `/civil/project/meeting/${activeMeetingProjectId}?tab=${t.tab}`,
              icon: t.icon,
            }))
          : []),
      ],
    },
    {
      id: "safety-meeting",
      label: "Safety Meeting",
      icon: ShieldCheck,
      items: [
        {
          label: "Daftar Tender",
          href: "/civil/project/safety-meeting",
          icon: ListChecks,
        },
        ...(activeSafetyMeetingProjectId
          ? TAB_SAFETY_MEETING.map((item) => ({
              label: item.label,
              href: `/civil/project/safety-meeting/${activeSafetyMeetingProjectId}?tab=${item.tab}`,
              icon: item.icon,
            }))
          : []),
      ],
    },
    {
      id: "dokumen",
      label: "Dokumen",
      icon: FileStack,
      items: [
        { label: "Daftar Project", href: "/civil/project/dokumen", icon: ListChecks },
        ...(activeDokumenProjectId
          ? TAB_DOKUMEN.map((t) => ({
              label: t.label,
              href: `/civil/project/dokumen/${activeDokumenProjectId}?tab=${t.tab}`,
              icon: t.icon,
            }))
          : []),
      ],
    },
    {
      id: "financial",
      label: "Financial & Monitoring",
      icon: Percent,
      badge: financialRingkasanAktif ?? financialPending,
      items: [
        {
          label: "Daftar Project",
          href: "/civil/project/financial",
          icon: ListChecks,
        },
        ...(activeFinancialProjectId
          ? [
              {
                label: "Opname Pekerjaan",
                href: `/civil/project/financial/${activeFinancialProjectId}`,
                icon: Percent,
                badge: financialRingkasanAktif ?? 0,
              },
            ]
          : []),
      ],
    },
    {
      id: "closing",
      label: "Project Closing",
      icon: PackageCheck,
      badge: totalPendingClosingAktif ?? closingPending,
      items: [
        { label: "Daftar Project", href: "/civil/project/closing", icon: ListChecks },
        ...(activeClosingProjectId
          ? TAB_CLOSING.map((t) => ({
              label: t.label,
              href: `/civil/project/closing/${activeClosingProjectId}?tab=${t.tab}`,
              icon: t.icon,
              badge: closingRingkasan?.[t.tab as keyof RingkasanPendingClosing] ?? 0,
            }))
          : []),
      ],
    },
  ];

  const bottomNavItems = (evaluatorTender
    ? [{ label: "Tender", href: "/civil/project/tender" }]
    : projectAreaGroups
        .map((g) => ({ label: g.label, href: g.items[0]?.href }))
        .filter((item): item is { label: string; href: string } => Boolean(item.href)))
    .map((item) => ({ ...item, initial: buatInisial(item.label) }));

  const contextGroupId = activeTenderId
    ? "tender"
    : activeEngineerProjectId || (activeFileProjectId && activeTab === "dokpro")
      ? "engineer"
      : activeKonstruksiProjectId || (activeFileProjectId && activeTab === "izin-kerja-khusus")
        ? "konstruksi"
        : activeMeetingProjectId
          ? "meeting"
          : activeSafetyMeetingProjectId
            ? "safety-meeting"
            : activeDokumenProjectId
              ? "dokumen"
              : activeFinancialProjectId
                ? "financial"
                : activeClosingProjectId
                  ? "closing"
                  : null;
  const contextGroup = [...navGroups, ...projectAreaGroups].find(
    (group) => group.id === contextGroupId,
  );
  const contextItems = (contextGroup?.items.slice(1) ?? []).filter((item) => {
    const query = item.href.split("?")[1];
    const key = query ? new URLSearchParams(query).get("tab") : null;
    if (!key) return true;
    if (!vendorSaya) return !(menuNonaktifInternal ?? []).includes(key);
    return menuNonaktifVendor !== null && !menuNonaktifVendor.includes(key);
  });

  useEffect(() => {
    let active = true;

    async function muat() {
      const token = getAccessToken();
      const stored = getStoredUser();

      if (!token || !stored) {
        clearSession();
        router.replace("/login");
        return;
      }

      let current = stored;

      try {
        const response = await fetch(`${API_URL}/auth/profile`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });

        if (response.status === 401) {
          clearSession();
          router.replace("/login");
          return;
        }

        if (response.ok) {
          current = (await response.json()) as PortalUser;
          saveStoredUser(current);
        }
      } catch {
        // Gunakan data login terakhir saat backend sementara tidak terjangkau.
      }

      if (!hasAccess(current, ACCESS_KEYS.CIVIL_PROJECT)) {
        router.replace("/civil");
        return;
      }

      if (
        isTenderEvaluator(current) &&
        !isEpromOwner(current) &&
        !pathname.startsWith("/civil/project/tender")
      ) {
        router.replace("/civil/project/tender");
        return;
      }

      if (active) {
        setUser(current);
      }
    }

    void muat();

    return () => {
      active = false;
    };
  }, [pathname, router]);

  useEffect(() => {
    if (!user) {
      return;
    }

    if (evaluatorTender) {
      setMenuNonaktifVendor([]);
      return;
    }

    if (vendorSaya) {
      setMenuNonaktifVendor(null);
      epromApi.vendor.aksesSaya()
        .then((vendor) => setMenuNonaktifVendor(vendor.menuNonaktif ?? []))
        // Gagal memuat akses tidak boleh berarti semua submenu terbuka.
        .catch(() => setMenuNonaktifVendor(null));
    } else {
      setMenuNonaktifVendor([]);
    }

    epromApi.dashboard
      .ringkasan()
      .then((data) => setRingkasan(data))
      .catch(() => setRingkasan(null));

    function muatEngineerPending() {
      epromApi.project
        .daftar()
        .then((projects: Project[]) => {
          const total = projects.reduce((sum, p) => sum + (p.pendingEngineer ?? 0), 0);
          setEngineerPending(total);
          setEngineerStatus(
            projects.reduce(
              (sum, project) => tambahStatus(sum, project.approvalStatusEngineer),
              STATUS_KOSONG,
            ),
          );
          setStatusPerTipe(
            projects.reduce<Record<string, RingkasanStatusApproval>>((semua, project) => {
              const rincian = {
                'shop-drawing': project.approvalStatusShopDrawing,
                'material-approval': project.approvalStatusMaterialApproval,
                'metode-pekerjaan': project.approvalStatusMetodePekerjaan,
                'checklist-tahapan': project.approvalStatusChecklistTahapan,
                ...project.approvalStatusPerTipe,
              };
              Object.entries(rincian).forEach(([tipe, status]) => {
                semua[tipe] = tambahStatus(semua[tipe] ?? STATUS_KOSONG, status);
              });
              return semua;
            }, {}),
          );
        })
        .catch(() => { setEngineerPending(0); setEngineerStatus(STATUS_KOSONG); });
    }

    function muatKonstruksiPending() {
      epromApi.project
        .daftar()
        .then((projects: Project[]) => {
          const total = projects.reduce((sum, p) => sum + (p.pendingKonstruksi ?? 0), 0);
          setKonstruksiPending(total);
          setKonstruksiStatus(
            projects.reduce(
              (sum, project) => tambahStatus(sum, project.approvalStatusKonstruksi),
              STATUS_KOSONG,
            ),
          );
        })
        .catch(() => { setKonstruksiPending(0); setKonstruksiStatus(STATUS_KOSONG); });
    }

    function muatFinancialPending() {
      epromApi.project
        .daftar()
        .then((projects: Project[]) => {
          const total = projects.reduce((sum, p) => sum + (p.pendingFinancial ?? 0), 0);
          setFinancialPending(total);
        })
        .catch(() => setFinancialPending(0));
    }

    function muatClosingPending() {
      epromApi.project
        .daftar()
        .then((projects: Project[]) => {
          const total = projects.reduce((sum, p) => sum + (p.pendingClosing ?? 0), 0);
          setClosingPending(total);
        })
        .catch(() => setClosingPending(0));
    }

    muatEngineerPending();
    muatKonstruksiPending();
    muatFinancialPending();
    muatClosingPending();
    window.addEventListener("eprom-engineer-updated", muatEngineerPending);
    window.addEventListener("eprom-konstruksi-updated", muatKonstruksiPending);
    window.addEventListener("eprom-financial-updated", muatFinancialPending);
    window.addEventListener("eprom-closing-updated", muatClosingPending);
    return () => {
      window.removeEventListener("eprom-engineer-updated", muatEngineerPending);
      window.removeEventListener("eprom-konstruksi-updated", muatKonstruksiPending);
      window.removeEventListener("eprom-financial-updated", muatFinancialPending);
      window.removeEventListener("eprom-closing-updated", muatClosingPending);
    };
  }, [evaluatorTender, user]);

  useEffect(() => {
    if (!vendorSaya || !user || !activeTab || typeof window === 'undefined') return;
    const tipeDidukung = ['shop-drawing', 'material-approval', 'metode-pekerjaan', 'checklist-tahapan'];
    if (!tipeDidukung.includes(activeTab)) return;
    const jumlahApproved = statusPerTipe[activeTab]?.APPROVED ?? 0;
    localStorage.setItem(`eprom-approved-read:${user.id}:${activeTab}`, String(jumlahApproved));
    setBadgeReadRevision((nilai) => nilai + 1);
  }, [activeTab, statusPerTipe, user, vendorSaya]);

  useEffect(() => {
    if (!user || !activeEngineerProjectId) {
      setEngineerRingkasan(null);
      return;
    }

    function muatRingkasanTab() {
      epromApi.engineer
        .ringkasan(Number(activeEngineerProjectId))
        .then(setEngineerRingkasan)
        .catch(() => setEngineerRingkasan(null));
    }

    muatRingkasanTab();
    window.addEventListener("eprom-engineer-updated", muatRingkasanTab);
    return () => window.removeEventListener("eprom-engineer-updated", muatRingkasanTab);
  }, [user, activeEngineerProjectId]);

  useEffect(() => {
    if (!user || !activeKonstruksiProjectId) {
      setKonstruksiRingkasan(null);
      return;
    }

    function muatRingkasanKonstruksi() {
      epromApi.konstruksi
        .ringkasan(Number(activeKonstruksiProjectId))
        .then(setKonstruksiRingkasan)
        .catch(() => setKonstruksiRingkasan(null));
    }

    muatRingkasanKonstruksi();
    window.addEventListener("eprom-konstruksi-updated", muatRingkasanKonstruksi);
    return () => window.removeEventListener("eprom-konstruksi-updated", muatRingkasanKonstruksi);
  }, [user, activeKonstruksiProjectId]);

  useEffect(() => {
    if (!user || !activeFinancialProjectId) {
      setFinancialRingkasanAktif(null);
      return;
    }

    function muatRingkasanFinancial() {
      epromApi.financial
        .ringkasan(Number(activeFinancialProjectId))
        .then((data) => setFinancialRingkasanAktif(data['opname-pekerjaan']))
        .catch(() => setFinancialRingkasanAktif(null));
    }

    muatRingkasanFinancial();
    window.addEventListener("eprom-financial-updated", muatRingkasanFinancial);
    return () => window.removeEventListener("eprom-financial-updated", muatRingkasanFinancial);
  }, [user, activeFinancialProjectId]);

  useEffect(() => {
    if (!user || !activeClosingProjectId) {
      setClosingRingkasan(null);
      return;
    }

    function muatRingkasanClosing() {
      epromApi.closing
        .ringkasan(Number(activeClosingProjectId))
        .then(setClosingRingkasan)
        .catch(() => setClosingRingkasan(null));
    }

    muatRingkasanClosing();
    window.addEventListener("eprom-closing-updated", muatRingkasanClosing);
    return () => window.removeEventListener("eprom-closing-updated", muatRingkasanClosing);
  }, [user, activeClosingProjectId]);

  useEffect(() => {
    const daftarNonaktif = vendorSaya ? menuNonaktifVendor : menuNonaktifInternal;
    if (daftarNonaktif === null || !activeTab) return;
    if (!daftarNonaktif.includes(activeTab)) return;

    const tujuan = pathname.includes('/engineer/') || activeTab === 'dokpro'
      ? '/civil/project/engineer'
      : pathname.includes('/konstruksi/') || activeTab === 'izin-kerja-khusus'
        ? '/civil/project/konstruksi'
        : pathname.includes('/meeting/')
          ? '/civil/project/meeting'
          : pathname.includes('/safety-meeting/')
            ? '/civil/project/safety-meeting'
            : pathname.includes('/dokumen/')
              ? '/civil/project/dokumen'
              : pathname.includes('/financial/')
                ? '/civil/project/financial'
                : pathname.includes('/closing/')
                  ? '/civil/project/closing'
                  : '/civil/project';

    router.replace(tujuan);
  }, [activeTab, menuNonaktifVendor, menuNonaktifInternal, pathname, router, vendorSaya]);

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [pathname]);

  if (!user) {
    return <main className={styles.loading}>Memuat modul Project...</main>;
  }

  function renderGroup(group: NavGroup) {
    const GroupIcon = group.icon;
    const itemsTerlihat = group.items.filter((item) => {
      if (!vendorSaya && menuNonaktifInternal === null) return true;
      const query = item.href.split('?')[1];
      const key = query ? new URLSearchParams(query).get('tab') : null;
      // Item daftar project tidak memiliki key dan tetap dipakai untuk memilih
      // project. Submenu project baru tampil setelah akses berhasil dimuat.
      if (!key) return true;
      if (!vendorSaya) return !(menuNonaktifInternal ?? []).includes(key);
      return menuNonaktifVendor !== null && !menuNonaktifVendor.includes(key);
    });
    if (itemsTerlihat.length === 0) return null;
    const tujuanUtama = itemsTerlihat[0]?.href;
    if (!tujuanUtama) return null;
    const basePath = tujuanUtama.split("?")[0];
    const isGroupActive = pathname === basePath || pathname.startsWith(`${basePath}/`);

    return (
      <div className={styles.menuGroup} key={group.id}>
        <Link
          href={tujuanUtama}
          className={`${styles.groupButton} ${isGroupActive ? styles.groupButtonActive : ""}`}
          title={sidebarCiut ? group.label : undefined}
        >
          <GroupIcon size={18} />
          <span>{group.label}</span>
          {group.statusBadges && (
            <span className={styles.statusBadgeGroup} aria-label="Ringkasan status approval">
              {!!group.statusBadges.PENDING && <span className={`${styles.statusBadge} ${styles.statusPending}`} title="Pending">{group.statusBadges.PENDING}</span>}
              {!!group.statusBadges.APPROVED && <span className={`${styles.statusBadge} ${styles.statusApproved}`} title="Approved">{group.statusBadges.APPROVED}</span>}
              {!!group.statusBadges.REJECTED && <span className={`${styles.statusBadge} ${styles.statusRejected}`} title="Rejected">{group.statusBadges.REJECTED}</span>}
            </span>
          )}
          {!group.statusBadges && !!group.badge && <span className={styles.navBadge}>{group.badge}</span>}
        </Link>
      </div>
    );
  }

  return (
    <div className={`${styles.shell} ${sidebarCiut ? styles.shellCiut : ""}`}>
      <aside
        className={`${styles.sidebar} ${mobileSidebarOpen ? styles.sidebarOpen : ""}`}
      >
        <div className={styles.sidebarHeader}>
          <Link href="/civil/project" className={styles.brand}>
            <span className={styles.brandLogo}>
              <Building size={22} />
            </span>
            <span className={styles.brandText}>e-ProM</span>
          </Link>

          <button
            type="button"
            className={styles.mobileClose}
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Tutup sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <nav className={styles.navigation}>
          <Link href="/civil" className={styles.backLink} title={sidebarCiut ? "Pilihan Civil" : undefined}>
            <ChevronLeft size={18} />
            <span>Pilihan Civil</span>
          </Link>

          {boleh && (
            <>
              <div className={styles.navLabel}>OWNER AREA</div>

              <Link
                href={dashboardItem.href}
                className={`${styles.navItem} ${pathname === dashboardItem.href ? styles.navItemActive : ""}`}
                title={sidebarCiut ? dashboardItem.label : undefined}
              >
                <Gauge size={18} />
                <span>{dashboardItem.label}</span>
              </Link>
            </>
          )}

          {boleh && (
            <Link
              href={dataVendorItem.href}
              className={`${styles.navItem} ${pathname === dataVendorItem.href ? styles.navItemActive : ""}`}
              title={sidebarCiut ? dataVendorItem.label : undefined}
            >
              <Users size={18} />
              <span>{dataVendorItem.label}</span>
            </Link>
          )}

          {boleh && (
            <Link
              href={performanceVendorItem.href}
              className={`${styles.navItem} ${pathname === performanceVendorItem.href ? styles.navItemActive : ""}`}
              title={sidebarCiut ? performanceVendorItem.label : undefined}
            >
              <TrendingUp size={18} />
              <span>{performanceVendorItem.label}</span>
            </Link>
          )}

          {boleh && (
            <Link
              href={performanceInternalItem.href}
              className={`${styles.navItem} ${pathname === performanceInternalItem.href ? styles.navItemActive : ""}`}
              title={sidebarCiut ? performanceInternalItem.label : undefined}
            >
              <TrendingUp size={18} />
              <span>{performanceInternalItem.label}</span>
            </Link>
          )}

          {(boleh || evaluatorTender) && navGroups.map(renderGroup)}

          {boleh && activeTender?.jenisTender !== "INTERNAL" && renderGroup(kontrakGroup)}

          {!evaluatorTender && <div className={styles.navLabel}>PROJECT AREA</div>}

          {!evaluatorTender && projectAreaGroups.map(renderGroup)}

          {!evaluatorTender && segeraHadirItems.map((item) => {
            const ItemIcon = item.icon;

            return (
              <span key={item.label} className={styles.navItemDisabled} title={sidebarCiut ? `${item.label} (segera hadir)` : undefined}>
                <ItemIcon size={18} />
                <span>{item.label}</span>
                <Lock size={13} className={styles.lockIcon} />
              </span>
            );
          })}
        </nav>

        <button
          type="button"
          className={styles.collapseButton}
          onClick={() => simpanSidebarCiut(!sidebarCiut)}
          aria-label={sidebarCiut ? "Lebarkan sidebar" : "Ciutkan sidebar"}
          title={sidebarCiut ? "Lebarkan sidebar" : "Ciutkan sidebar"}
        >
          {sidebarCiut ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
          <span>Ciutkan</span>
        </button>
      </aside>

      {mobileSidebarOpen && (
        <button
          type="button"
          className={styles.mobileOverlay}
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Tutup sidebar"
        />
      )}

      <section className={styles.contentArea}>
        <header className={styles.topHeader}>
          <div className={styles.topHeaderLeft}>
            <button
              type="button"
              className={styles.mobileMenuButton}
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Buka menu"
            >
              <Menu size={22} />
            </button>

            <div>
              <span>Selamat datang, {user.name}</span>
              <strong>e-ProM Civil Project</strong>
            </div>
          </div>

          <div className={styles.topHeaderRight}>
            <div className={styles.profileWrapper}>
            <button
              type="button"
              className={styles.profile}
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen((value) => !value)}
            >
              <span className={styles.profileAvatar}>
                <UsersRound size={20} />
              </span>
              <div>
                <strong>{user.name}</strong>
                <span>{formatRole(user.role)}</span>
              </div>
              <ChevronDown size={17} className={profileOpen ? styles.profileArrowOpen : styles.profileArrow} />
            </button>
            {profileOpen && (
              <div className={styles.profileDropdown} role="menu">
                <div className={styles.profileDropdownHeader}>
                  <span className={styles.profileMenuAvatar}><UsersRound size={22} /></span>
                  <span><strong>{user.name}</strong><small>{formatRole(user.role)}</small></span>
                </div>
                <div className={styles.profileDivider} />
                <Link href="/dashboard" onClick={() => setProfileOpen(false)}><UserCog size={18} /><span><strong>Akun Saya</strong><small>Edit nama dan username</small></span></Link>
                {(user.role === "ADMIN" || user.role === "SUPER_ADMIN" || user.role === "SECTION_HEAD") && <Link href="/admin/manajemen-akun" onClick={() => setProfileOpen(false)}><UsersRound size={18} /><span><strong>Manajemen Akun</strong><small>Atur role dan akses menu akun</small></span></Link>}
                {(user.role === "ADMIN" || user.role === "SUPER_ADMIN" || user.role === "SECTION_HEAD") && <Link href="/admin/audit-log" onClick={() => setProfileOpen(false)}><ScrollText size={18} /><span><strong>Audit Log</strong><small>Riwayat siapa mengubah apa</small></span></Link>}
                <Link href="/dashboard" onClick={() => setProfileOpen(false)}><KeyRound size={18} /><span><strong>Ubah Password</strong><small>Perbarui keamanan akun</small></span></Link>
                <div className={styles.profileDivider} />
                <button type="button" className={styles.logoutDropdown} onClick={() => { clearSession(); router.replace("/login"); }}><LogOut size={18} /><span><strong>Keluar</strong><small>Kembali ke halaman login</small></span></button>
              </div>
            )}
            </div>
          </div>
        </header>

        {contextItems.length > 0 && (
          <nav className={styles.contextNav} aria-label={`Menu ${contextGroup?.label ?? "project"}`}>
            {contextItems.map((item) => {
              const ItemIcon = item.icon;
              const [itemPath, itemQuery] = item.href.split("?");
              const itemTab = itemQuery
                ? new URLSearchParams(itemQuery).get("tab")
                : null;
              const isActive =
                pathname === itemPath && (!itemTab || activeTab === itemTab);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`${styles.contextNavItem} ${isActive ? styles.contextNavItemActive : ""}`}
                >
                  <ItemIcon size={17} />
                  <span>{item.label}</span>
                  {item.statusBadges ? (
                    <span className={styles.statusBadgeGroup} aria-label="Ringkasan status approval">
                      {!!item.statusBadges.PENDING && <span className={`${styles.statusBadge} ${styles.statusPending}`}>{item.statusBadges.PENDING}</span>}
                      {!!item.statusBadges.APPROVED && <span className={`${styles.statusBadge} ${styles.statusApproved}`}>{item.statusBadges.APPROVED}</span>}
                      {!!item.statusBadges.REJECTED && <span className={`${styles.statusBadge} ${styles.statusRejected}`}>{item.statusBadges.REJECTED}</span>}
                    </span>
                  ) : !!item.badge && <span className={styles.navBadge}>{item.badge}</span>}
                </Link>
              );
            })}
          </nav>
        )}

        <div className={styles.pageContent}>
          <PageTransition>{children}</PageTransition>
        </div>
      </section>

      <MobileBottomNav
        items={bottomNavItems}
        deptColor="#e0752a"
        deptSoft="#fff0e4"
        max={7}
        rows={2}
      />
    </div>
  );
}
