"use client";

import {
 CheckCircle2,
 ClipboardCheck,
 FilePen,
 FileText,
 RefreshCw,
 ShieldCheck,
 XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import AnimatedLineChart from "@/components/dashboard-charts/animated-line-chart";
import SimplePieChart from "@/components/dashboard-charts/simple-pie-chart";
import { KartuKpi, KepalaHalaman, Pesan, adminStyles as s } from "@/components/deklarasi-ui/admin-ui";

/* <--- dashboard grafik admin deklarasi dinas (terpisah dari Beranda) ---> */

type DataPenggunaTersimpan = {
 id: number;
 nrp: string;
 nama: string;
 role: "SUPER_ADMIN" | "ADMIN" | "SECTION_HEAD" | "FA" | "KARYAWAN";
};

type DataDeklarasi = {
 id: number;
 nrp: string;
 nama_pengguna: string;
 tanggal_kegiatan: string;
 total_nominal: string | number;
};

type DataRingkasanAdmin = {
 total_draft: number;
 total_diajukan: number;
 total_diverifikasi: number;
 total_disetujui: number;
 total_ditolak: number;
 daftar_deklarasi: DataDeklarasi[];
};

type StatusPengajuan =
 | "DIAJUKAN"
 | "DISETUJUI"
 | "DITOLAK"
 | "MENUNGGU_TRANSFER"
 | "SELESAI";

type DataPengajuan = {
 id: number;
 status_pengajuan: StatusPengajuan;
};

const apakahAdmin = (role: string) => {
 return (
 role === "SUPER_ADMIN" ||
 role === "ADMIN" ||
 role === "SECTION_HEAD" ||
 role === "FA"
 );
};

const ambilHeaderAuth = () => {
 if (typeof window === "undefined") return {};

 const token =
 localStorage.getItem("hcga_access_token") ||
 sessionStorage.getItem("hcga_access_token") ||
 localStorage.getItem("token") ||
 localStorage.getItem("access_token") ||
 "";

 if (!token) return {};

 return { Authorization: `Bearer ${token}` };
};

const normalisasiAngka = (nilai: unknown) => {
 if (typeof nilai === "number") {
 return Number.isFinite(nilai) ? nilai : 0;
 }

 if (typeof nilai === "string") {
 const angka = Number(nilai.replace(/[^0-9.-]/g, ""));
 return Number.isFinite(angka) ? angka : 0;
 }

 return 0;
};

const formatBulanPendek = (bulan: number) => {
 const tanggal = new Date(new Date().getFullYear(), bulan, 1);
 return new Intl.DateTimeFormat("id-ID", { month: "short" }).format(tanggal);
};

export default function DashboardAdminPage() {
 const router = useRouter();
 const apiUrl = process.env.NEXT_PUBLIC_DEKLARASI_API_URL || "http://localhost:3011";

 const [ringkasan, setRingkasan] = useState<DataRingkasanAdmin | null>(null);
 const [daftarPengajuan, setDaftarPengajuan] = useState<DataPengajuan[]>([]);
 const [sedangMemuat, setSedangMemuat] = useState(true);
 const [pesanError, setPesanError] = useState("");

 const ambilRingkasanAdmin = async () => {
 setPesanError("");

 try {
 const [responseRingkasan, responsePengajuan] = await Promise.all([
 fetch(`${apiUrl}/deklarasi/admin/ringkasan`, {
 headers: ambilHeaderAuth() as HeadersInit,
 }),
 fetch(`${apiUrl}/pengajuan`, {
 headers: ambilHeaderAuth() as HeadersInit,
 }),
 ]);

 if (!responseRingkasan.ok) {
 throw new Error("Gagal mengambil ringkasan admin.");
 }

 const dataRingkasan: DataRingkasanAdmin = await responseRingkasan.json();
 setRingkasan(dataRingkasan);

 if (responsePengajuan.ok) {
 const dataPengajuan = await responsePengajuan.json();
 setDaftarPengajuan(Array.isArray(dataPengajuan) ? dataPengajuan : []);
 } else {
 setDaftarPengajuan([]);
 }
 } catch (error) {
 setPesanError(
 error instanceof Error ? error.message : "Terjadi kesalahan mengambil data admin."
 );
 } finally {
 setSedangMemuat(false);
 }
 };

 useEffect(() => {
 const token =
 localStorage.getItem("hcga_access_token") ||
 sessionStorage.getItem("hcga_access_token") ||
 localStorage.getItem("token") ||
 localStorage.getItem("access_token");

 const dataPengguna =
 localStorage.getItem("hcga_user") || sessionStorage.getItem("hcga_user");

 if (!token || !dataPengguna) {
 router.replace("/");
 return;
 }

 let penggunaTersimpan: DataPenggunaTersimpan;

 try {
 penggunaTersimpan = JSON.parse(dataPengguna);
 } catch {
 router.replace("/");
 return;
 }

 if (!apakahAdmin(penggunaTersimpan.role)) {
 router.replace("/hc/deklarasi-dinas");
 return;
 }

 // FA tidak memakai Dashboard, cukup Beranda.
 if (penggunaTersimpan.role === "FA") {
 router.replace("/hc/admin");
 return;
 }

 ambilRingkasanAdmin();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [apiUrl, router]);

 const daftarDeklarasi = ringkasan?.daftar_deklarasi || [];

 const totalDeklarasiDraft = ringkasan?.total_draft || 0;
 const totalDeklarasiDiajukan = ringkasan?.total_diajukan || 0;
 const totalDeklarasiDiverifikasi = ringkasan?.total_diverifikasi || 0;
 const totalDeklarasiDisetujui = ringkasan?.total_disetujui || 0;
 const totalDeklarasiDitolak = ringkasan?.total_ditolak || 0;

 const totalPengajuan = daftarPengajuan.length;
 const totalPengajuanDiajukan = daftarPengajuan.filter(
 (item) => item.status_pengajuan === "DIAJUKAN"
 ).length;
 const totalMenungguTransfer = daftarPengajuan.filter(
 (item) => item.status_pengajuan === "MENUNGGU_TRANSFER"
 ).length;

 const analitik = useMemo(() => {
 const tahunSekarang = new Date().getFullYear();
 const bulanSekarang = new Date().getMonth();
 const bulanSebelumnya = bulanSekarang === 0 ? 11 : bulanSekarang - 1;
 const tahunBulanSebelumnya = bulanSekarang === 0 ? tahunSekarang - 1 : tahunSekarang;

 const perBulan = Array.from({ length: 12 }, (_, index) => ({
 label: formatBulanPendek(index),
 nominal: 0,
 }));

 let totalBulanIni = 0;
 let totalBulanLalu = 0;

 daftarDeklarasi.forEach((deklarasi) => {
 const nominal = normalisasiAngka(deklarasi.total_nominal);
 const tanggal = new Date(deklarasi.tanggal_kegiatan);

 if (Number.isNaN(tanggal.getTime())) return;

 const tahun = tanggal.getFullYear();
 const bulan = tanggal.getMonth();

 if (tahun === tahunSekarang) {
 perBulan[bulan].nominal += nominal;
 }

 if (tahun === tahunSekarang && bulan === bulanSekarang) {
 totalBulanIni += nominal;
 }

 if (tahun === tahunBulanSebelumnya && bulan === bulanSebelumnya) {
 totalBulanLalu += nominal;
 }
 });

 const selisihNominal = totalBulanIni - totalBulanLalu;
 const persenPerubahan =
 totalBulanLalu > 0
 ? (Math.abs(selisihNominal) / totalBulanLalu) * 100
 : totalBulanIni > 0
 ? 100
 : 0;

 return {
 perBulan,
 lebihBanyak: selisihNominal > 0,
 lebihSedikit: selisihNominal < 0,
 persenPerubahan,
 };
 }, [daftarDeklarasi]);

 const dataTrenBulanan = analitik.perBulan.map((item) => ({
 label: item.label,
 value: Math.round((item.nominal / 1_000_000) * 10) / 10,
 }));

 const teksTrenBulanan = analitik.lebihBanyak
 ? `Naik ${analitik.persenPerubahan.toFixed(0)}% dari bulan lalu`
 : analitik.lebihSedikit
 ? `Turun ${analitik.persenPerubahan.toFixed(0)}% dari bulan lalu`
 : "Stabil dibanding bulan lalu";

 const dataStatusDeklarasi = [
 { label: "Draft", value: totalDeklarasiDraft, color: "#8393ac" },
 { label: "Diajukan", value: totalDeklarasiDiajukan, color: "#c9a24a" },
 { label: "Diverifikasi", value: totalDeklarasiDiverifikasi, color: "#2457a8" },
 { label: "Disetujui", value: totalDeklarasiDisetujui, color: "#2f6b45" },
 { label: "Ditolak", value: totalDeklarasiDitolak, color: "#b4342a" },
 ];

 if (sedangMemuat) {
  return (
   <div className={s.halaman}>
    <div className={s.kosong}>
     <RefreshCw className={s.putar} aria-hidden="true" />
     Memuat dashboard...
    </div>
   </div>
  );
 }

 return (
  <div className={s.halaman}>
   <KepalaHalaman
    crumb="Deklarasi Dinas / Dashboard"
    judul="Dashboard"
    sub="Statistik & grafik deklarasi dinas serta pengajuan STD/RAB."
   />

   {pesanError && <Pesan jenis="galat">{pesanError}</Pesan>}

   <div className={s.barisKpi} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
    <KartuKpi label="Diajukan" nilai={totalDeklarasiDiajukan} ket="Perlu dikoreksi" ikon={<ClipboardCheck />} nada="kuning" tautan="Periksa" onClick={() => router.push("/hc/admin/deklarasi")} />
    <KartuKpi label="Draft" nilai={totalDeklarasiDraft} ket="Belum diajukan" ikon={<FilePen />} nada="abu" />
    <KartuKpi label="Diverifikasi" nilai={totalDeklarasiDiverifikasi} ket="Sudah dicek admin" ikon={<ShieldCheck />} nada="biru" />
    <KartuKpi label="Disetujui" nilai={totalDeklarasiDisetujui} ket="Deklarasi final" ikon={<CheckCircle2 />} nada="hijau" />
    <KartuKpi label="Ditolak" nilai={totalDeklarasiDitolak} ket="Perlu revisi" ikon={<XCircle />} nada="merah" />
    <KartuKpi
     label="Pengajuan STD/RAB"
     nilai={totalPengajuan}
     ket={`${totalPengajuanDiajukan} diajukan · ${totalMenungguTransfer} transfer`}
     ikon={<FileText />}
     nada="ungu"
     tautan="Lihat"
     onClick={() => router.push("/hc/admin/pengajuan")}
    />
   </div>

   <div className="dashboard-chart-grid">
    <AnimatedLineChart
     title="Statistik Penggunaan Bulanan"
     subtitle={`Dalam juta rupiah · ${teksTrenBulanan}`}
     data={dataTrenBulanan}
     accent="blue"
    />
    <SimplePieChart
     title="Breakdown Status Deklarasi"
     subtitle="Seluruh deklarasi"
     data={dataStatusDeklarasi}
     satuan="deklarasi"
    />
   </div>
  </div>
 );
}

/* <--- end ---> */
