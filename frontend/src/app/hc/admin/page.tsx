"use client";

import {
 ArrowUpRight,
 ArrowDownRight,
 BarChart3,
 CheckCircle2,
 ChevronRight,
 ClipboardCheck,
 Clock3,
 Eye,
 FileText,
 Pencil,
 Plus,
 RefreshCw,
 Save,
 Search,
 Send,
 Trash2,
 WalletCards,
 XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { AntreanPersetujuanDeklarasi } from "@/components/deklarasi-ui/antrean-persetujuan";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
 Badge,
 KartuKpi,
 KepalaHalaman,
 KepalaUrut,
 Laci,
 Medan,
 Paginasi,
 Panel,
 Pesan,
 adminStyles as s,
 WARNA_NADA,
 inisial,
 lamaSejak,
 tanggalPendek,
 type Nada,
 type Urutan,
} from "@/components/deklarasi-ui/admin-ui";

/* <--- beranda admin deklarasi dinas: ringkasan dana, antrian deklarasi
 (koreksi/edit/hapus), aktivitas terbaru, top penggunaan, pintasan ---> */

type DataPenggunaTersimpan = {
 id: number;
 nrp: string;
 nama: string;
 email: string;
 nomor_telepon: string;
 role: string;
 kode_tiket?: string;
};

type StatusDeklarasi = "DRAFT" | "DIAJUKAN" | "DIVERIFIKASI" | "MENUNGGU_GL" | "MENUNGGU_SH" | "MENUNGGU_PJO" | "MENUNGGU_FA" | "DISETUJUI" | "DITOLAK";

type DataDeklarasi = {
 id: number;
 kode_deklarasi: string;
 id_pengguna: number;
 id_saldo: number | null;
 nrp: string;
 nama_pengguna: string;
 jenis_deklarasi: "PERJALANAN_DINAS" | "UANG_OPERASIONAL";
 tanggal_kegiatan: string;
 lokasi: string;
 keterangan: string;
 total_nominal: string | number;
 status: StatusDeklarasi;
 dibuat_pada: string;
 diperbarui_pada: string;
};

type DataRingkasanAdmin = {
 total_deklarasi: number;
 total_draft: number;
 total_diajukan: number;
 total_diverifikasi: number;
 total_disetujui: number;
 total_ditolak: number;
 total_penggunaan: number;
 daftar_deklarasi: DataDeklarasi[];
};

type StatusPengajuan = "DIAJUKAN" | "DISETUJUI" | "DITOLAK" | "MENUNGGU_TRANSFER" | "SELESAI";

type DataPengajuan = {
 id: number;
 nrp: string;
 nama_pengguna: string;
 jenis_pengajuan: "PERJALANAN_DINAS" | "UANG_OPERASIONAL";
 nominal_transfer: string | number;
 tanggal_transfer: string | null;
 status_pengajuan: StatusPengajuan;
 diperbarui_pada: string;
};

type KunciUrut = "nama" | "kode" | "tanggal" | "nominal" | "menunggu" | "status";
type FilterStatus = "SEMUA" | StatusDeklarasi;

const BATAS_TELAT_JAM = 72;

const daftarBulan = [
 { value: "SEMUA", label: "Semua bulan" },
 ...["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"].map(
  (label, index) => ({ value: String(index), label }),
 ),
];

const STATUS_DEKLARASI: Record<StatusDeklarasi, { label: string; nada: Nada }> = {
 DRAFT: { label: "Draft", nada: "abu" },
 DIAJUKAN: { label: "Diajukan", nada: "kuning" },
 DIVERIFIKASI: { label: "Diverifikasi", nada: "biru" },
 MENUNGGU_GL: { label: "Menunggu GL R&D", nada: "biru" },
 MENUNGGU_SH: { label: "Menunggu SH", nada: "biru" },
 MENUNGGU_PJO: { label: "Menunggu PM", nada: "biru" },
 MENUNGGU_FA: { label: "Menunggu FA", nada: "ungu" },
 DISETUJUI: { label: "Disetujui", nada: "hijau" },
 DITOLAK: { label: "Ditolak", nada: "merah" },
};

const STATUS_PENGAJUAN: Record<StatusPengajuan, { label: string; nada: Nada }> = {
 DIAJUKAN: { label: "Pengajuan dikirim ke FA", nada: "kuning" },
 DISETUJUI: { label: "Pengajuan disetujui FA", nada: "hijau" },
 DITOLAK: { label: "Pengajuan ditolak FA", nada: "merah" },
 MENUNGGU_TRANSFER: { label: "Pengajuan menunggu transfer", nada: "ungu" },
 SELESAI: { label: "Transfer selesai, saldo masuk", nada: "hijau" },
};

const URUTAN_STATUS: Record<StatusDeklarasi, number> = { DIAJUKAN: 0, MENUNGGU_GL: 1, MENUNGGU_SH: 1, MENUNGGU_PJO: 1, MENUNGGU_FA: 1, DITOLAK: 2, DIVERIFIKASI: 3, DRAFT: 4, DISETUJUI: 5 };

const normalisasiAngka = (nilai: unknown) => {
 if (typeof nilai === "number") return Number.isFinite(nilai) ? nilai : 0;
 if (typeof nilai !== "string") return 0;
 const teks = nilai.trim().replace(/[^0-9.,-]/g, "");
 if (!teks) return 0;
 if (teks.includes(".") && teks.includes(",")) {
  const angka = Number(teks.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(angka) ? angka : 0;
 }
 if (teks.includes(".")) {
  const bagian = teks.split(".");
  const angka = bagian[bagian.length - 1].length === 2 ? Number(teks) : Number(teks.replace(/\./g, ""));
  return Number.isFinite(angka) ? angka : 0;
 }
 const angka = Number(teks.replace(",", "."));
 return Number.isFinite(angka) ? angka : 0;
};

const formatRupiah = (nilai: unknown) =>
 new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(
  normalisasiAngka(nilai),
 );

const formatWaktuRelatif = (tanggal: string) => {
 const lama = lamaSejak(tanggal);
 if (lama.teks === "-") return "-";
 if (lama.teks === "baru saja") return "Baru saja";
 if (lama.jam < 48 && lama.jam >= 24) return "Kemarin";
 return `${lama.teks} lalu`;
};

const formatJenis = (jenis: string) =>
 jenis === "PERJALANAN_DINAS" ? "Perjalanan Dinas" : jenis === "UANG_OPERASIONAL" ? "Uang Operasional" : jenis;

const salamWaktu = () => {
 const jam = new Date().getHours();
 if (jam < 11) return "Selamat pagi";
 if (jam < 15) return "Selamat siang";
 if (jam < 18) return "Selamat sore";
 return "Selamat malam";
};

const formatRole = (role: string | undefined) => {
 if (role === "SUPER_ADMIN") return "Admin HC";
 if (role === "ADMIN") return "Admin";
 if (role === "SECTION_HEAD") return "Section Head";
 if (role === "FA") return "Admin FA";
 return role || "Admin";
};

const ROLE_ADMIN = ["SUPER_ADMIN", "ADMIN", "SECTION_HEAD", "FA"];

export default function HalamanAdmin() {
 const router = useRouter();
 const apiUrl = process.env.NEXT_PUBLIC_DEKLARASI_API_URL || "http://localhost:3011";

 const [pengguna, setPengguna] = useState<DataPenggunaTersimpan | null>(null);
 const [ringkasan, setRingkasan] = useState<DataRingkasanAdmin | null>(null);
 const [daftarPengajuan, setDaftarPengajuan] = useState<DataPengajuan[]>([]);
 const [sedangMemuat, setSedangMemuat] = useState(true);
 const [sedangRefresh, setSedangRefresh] = useState(false);
 const [pesanError, setPesanError] = useState("");
 const [pesanSukses, setPesanSukses] = useState("");
 const [deklarasiDiedit, setDeklarasiDiedit] = useState<DataDeklarasi | null>(null);
 const [formEdit, setFormEdit] = useState({ tanggal_kegiatan: "", lokasi: "", keterangan: "" });
 const [sedangMenyimpan, setSedangMenyimpan] = useState(false);
 const [sedangMenghapus, setSedangMenghapus] = useState<number | null>(null);

 const [filterBulan, setFilterBulan] = useState(String(new Date().getMonth()));
 const [filterTahun, setFilterTahun] = useState(String(new Date().getFullYear()));
 const [filterStatus, setFilterStatus] = useState<FilterStatus>("SEMUA");
 const [filterJenis, setFilterJenis] = useState("SEMUA");
 const [kataKunci, setKataKunci] = useState("");
 const [urutan, setUrutan] = useState<Urutan<KunciUrut>>({ kunci: "menunggu", arah: "turun" });
 const [halaman, setHalaman] = useState(1);
 const [perHalaman, setPerHalaman] = useState(10);
 const [sekarang, setSekarang] = useState(() => Date.now());

 const ambilHeaderAuth = (): Record<string, string> => {
  const token =
   localStorage.getItem("hcga_access_token") ||
   sessionStorage.getItem("hcga_access_token") ||
   localStorage.getItem("token") ||
   localStorage.getItem("access_token") ||
   "";
  return token ? { Authorization: `Bearer ${token}` } : {};
 };

 const ambilRingkasanAdmin = async () => {
  setPesanError("");
  try {
   const [responseRingkasan, responsePengajuan] = await Promise.all([
    fetch(`${apiUrl}/deklarasi/admin/ringkasan`, { headers: ambilHeaderAuth() }),
    fetch(`${apiUrl}/pengajuan`, { headers: ambilHeaderAuth() }),
   ]);
   if (!responseRingkasan.ok) throw new Error("Gagal mengambil ringkasan admin.");
   setRingkasan(await responseRingkasan.json());
   setSekarang(Date.now());
   if (responsePengajuan.ok) {
    const dataPengajuan = await responsePengajuan.json();
    setDaftarPengajuan(Array.isArray(dataPengajuan) ? dataPengajuan : []);
   } else {
    setDaftarPengajuan([]);
   }
  } catch (error) {
   setPesanError(error instanceof Error ? error.message : "Terjadi kesalahan mengambil data admin.");
  } finally {
   setSedangMemuat(false);
   setSedangRefresh(false);
  }
 };

 const bukaEditDeklarasi = (deklarasi: DataDeklarasi) => {
  setDeklarasiDiedit(deklarasi);
  setFormEdit({
   tanggal_kegiatan: deklarasi.tanggal_kegiatan.slice(0, 10),
   lokasi: deklarasi.lokasi || "",
   keterangan: deklarasi.keterangan || "",
  });
  setPesanError("");
 };

 const tutupEdit = useCallback(() => setDeklarasiDiedit(null), []);

 const simpanEditDeklarasi = async () => {
  if (!deklarasiDiedit) return;
  setSedangMenyimpan(true);
  setPesanError("");
  setPesanSukses("");
  try {
   const response = await fetch(`${apiUrl}/deklarasi/${deklarasiDiedit.id}/edit`, {
    method: "PATCH",
    headers: { ...ambilHeaderAuth(), "Content-Type": "application/json" },
    body: JSON.stringify(formEdit),
   });
   const hasil = await response.json().catch(() => null);
   if (!response.ok) throw new Error(hasil?.message || "Deklarasi gagal diperbarui.");
   setDeklarasiDiedit(null);
   setPesanSukses("Deklarasi berhasil diperbarui.");
   await ambilRingkasanAdmin();
  } catch (error) {
   setPesanError(error instanceof Error ? error.message : "Deklarasi gagal diperbarui.");
  } finally {
   setSedangMenyimpan(false);
  }
 };

 const hapusDeklarasi = async (deklarasi: DataDeklarasi) => {
  if (
   !window.confirm(
    `Hapus deklarasi ${deklarasi.kode_deklarasi}? Nota dan settlement ikut dihapus, lalu saldo karyawan menjadi Rp0.`,
   )
  )
   return;
  setSedangMenghapus(deklarasi.id);
  setPesanError("");
  setPesanSukses("");
  try {
   const response = await fetch(`${apiUrl}/deklarasi/${deklarasi.id}`, {
    method: "DELETE",
    headers: ambilHeaderAuth(),
   });
   const hasil = await response.json().catch(() => null);
   if (!response.ok) throw new Error(hasil?.message || "Deklarasi gagal dihapus.");
   setPesanSukses("Deklarasi berhasil dihapus dan saldo karyawan menjadi Rp0.");
   await ambilRingkasanAdmin();
  } catch (error) {
   setPesanError(error instanceof Error ? error.message : "Deklarasi gagal dihapus.");
  } finally {
   setSedangMenghapus(null);
  }
 };

 useEffect(() => {
  const token =
   localStorage.getItem("hcga_access_token") ||
   sessionStorage.getItem("hcga_access_token") ||
   localStorage.getItem("token") ||
   localStorage.getItem("access_token");
  const dataPengguna = localStorage.getItem("hcga_user") || sessionStorage.getItem("hcga_user");

  if (!token || !dataPengguna) {
   router.replace("/");
   return;
  }

  let penggunaTersimpan: DataPenggunaTersimpan;
  try {
   const p = JSON.parse(dataPengguna);
   penggunaTersimpan = { ...p, nama: p.nama || p.name, nrp: p.nrp || p.username };
  } catch {
   localStorage.removeItem("hcga_access_token");
   localStorage.removeItem("hcga_user");
   router.replace("/");
   return;
  }

  if (!ROLE_ADMIN.includes(penggunaTersimpan.role)) {
   router.replace("/hc/deklarasi-dinas");
   return;
  }

  setPengguna(penggunaTersimpan);
  void ambilRingkasanAdmin();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [apiUrl, router]);

 const daftarDeklarasi = useMemo(() => ringkasan?.daftar_deklarasi || [], [ringkasan]);
 const apakahFa = pengguna?.role === "FA";

 /* ---------- periode & penggunaan dana ---------- */
 const daftarTahun = useMemo(() => {
  const tahun = new Set<number>([new Date().getFullYear()]);
  daftarDeklarasi.forEach((d) => {
   const t = new Date(d.tanggal_kegiatan);
   if (!Number.isNaN(t.getTime())) tahun.add(t.getFullYear());
  });
  return Array.from(tahun).sort((a, b) => b - a);
 }, [daftarDeklarasi]);

 const dalamPeriode = useCallback(
  (tanggal: string | null | undefined, geser = 0) => {
   if (!tanggal) return false;
   const t = new Date(tanggal);
   if (Number.isNaN(t.getTime())) return false;
   const tahun = Number(filterTahun);
   if (filterBulan === "SEMUA") return t.getFullYear() === tahun - geser;
   const acuan = new Date(tahun, Number(filterBulan) - geser, 1);
   return t.getFullYear() === acuan.getFullYear() && t.getMonth() === acuan.getMonth();
  },
  [filterBulan, filterTahun],
 );

 const statistikPeriode = useMemo(() => {
  let total = 0;
  let jumlah = 0;
  let totalLalu = 0;
  daftarDeklarasi.forEach((d) => {
   if (dalamPeriode(d.tanggal_kegiatan)) {
    total += normalisasiAngka(d.total_nominal);
    jumlah += 1;
   } else if (dalamPeriode(d.tanggal_kegiatan, 1)) {
    totalLalu += normalisasiAngka(d.total_nominal);
   }
  });
  const ditransfer = daftarPengajuan
   .filter((p) => p.status_pengajuan === "SELESAI" && dalamPeriode(p.tanggal_transfer))
   .reduce((sum, p) => sum + normalisasiAngka(p.nominal_transfer), 0);
  const perubahan = totalLalu > 0 ? Math.round(((total - totalLalu) / totalLalu) * 100) : null;
  return { total, jumlah, perubahan, ditransfer };
 }, [daftarDeklarasi, daftarPengajuan, dalamPeriode]);

 const labelPeriode =
  filterBulan === "SEMUA"
   ? `Tahun ${filterTahun}`
   : `${daftarBulan.find((b) => b.value === filterBulan)?.label} ${filterTahun}`;
 const labelPembanding = filterBulan === "SEMUA" ? "tahun lalu" : "bulan lalu";

 /* ---------- antrian ---------- */
 const jumlahPerStatus = useMemo(() => {
  const hasil: Record<FilterStatus, number> = { SEMUA: daftarDeklarasi.length, DRAFT: 0, DIAJUKAN: 0, DIVERIFIKASI: 0, MENUNGGU_GL: 0, MENUNGGU_SH: 0, MENUNGGU_PJO: 0, MENUNGGU_FA: 0, DISETUJUI: 0, DITOLAK: 0 };
  daftarDeklarasi.forEach((d) => {
   hasil[d.status] = (hasil[d.status] || 0) + 1;
  });
  return hasil;
 }, [daftarDeklarasi]);

 const jumlahTelat = useMemo(
  () =>
   daftarDeklarasi.filter((d) => d.status === "DIAJUKAN" && lamaSejak(d.diperbarui_pada, sekarang).jam >= BATAS_TELAT_JAM)
    .length,
  [daftarDeklarasi, sekarang],
 );

 const deklarasiTersaring = useMemo(() => {
  const kunci = kataKunci.trim().toLocaleLowerCase("id-ID");
  const hasil = daftarDeklarasi.filter(
   (d) =>
    (filterStatus === "SEMUA" || d.status === filterStatus) &&
    (filterJenis === "SEMUA" || d.jenis_deklarasi === filterJenis) &&
    (!kunci || `${d.nama_pengguna} ${d.nrp} ${d.kode_deklarasi} ${d.lokasi}`.toLocaleLowerCase("id-ID").includes(kunci)),
  );
  const arah = urutan.arah === "naik" ? 1 : -1;
  const nilai = (d: DataDeklarasi): number | string => {
   switch (urutan.kunci) {
    case "nama":
     return d.nama_pengguna.toLocaleLowerCase("id-ID");
    case "kode":
     return d.kode_deklarasi;
    case "tanggal":
     return new Date(d.tanggal_kegiatan).getTime() || 0;
    case "nominal":
     return normalisasiAngka(d.total_nominal);
    case "status":
     return URUTAN_STATUS[d.status] ?? 9;
    default:
     // Yang menunggu verifikasi paling lama di atas, sisanya terbaru dulu.
     return d.status === "DIAJUKAN"
      ? 1e12 + lamaSejak(d.diperbarui_pada, sekarang).jam
      : new Date(d.diperbarui_pada).getTime() / 1e6;
   }
  };
  return [...hasil].sort((a, b) => {
   const x = nilai(a);
   const y = nilai(b);
   return (x < y ? -1 : x > y ? 1 : 0) * arah;
  });
 }, [daftarDeklarasi, filterStatus, filterJenis, kataKunci, urutan, sekarang]);

 const halamanAktif = Math.min(halaman, Math.max(1, Math.ceil(deklarasiTersaring.length / perHalaman)));
 const deklarasiHalamanIni = deklarasiTersaring.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);

 /* ---------- aktivitas & top ---------- */
 const aktivitasTerbaru = useMemo(() => {
  const dariDeklarasi = daftarDeklarasi.map((d) => ({
   kunci: `d-${d.id}`,
   waktu: d.diperbarui_pada,
   teks: `${d.nama_pengguna}: deklarasi ${d.kode_deklarasi} ${STATUS_DEKLARASI[d.status]?.label.toLowerCase() || d.status}`,
   nada: STATUS_DEKLARASI[d.status]?.nada || ("abu" as Nada),
  }));
  const dariPengajuan = daftarPengajuan.map((p) => ({
   kunci: `p-${p.id}`,
   waktu: p.diperbarui_pada,
   teks: `${p.nama_pengguna}: ${STATUS_PENGAJUAN[p.status_pengajuan]?.label.toLowerCase() || p.status_pengajuan}`,
   nada: STATUS_PENGAJUAN[p.status_pengajuan]?.nada || ("abu" as Nada),
  }));
  return [...dariDeklarasi, ...dariPengajuan]
   .filter((a) => !Number.isNaN(new Date(a.waktu).getTime()))
   .sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime())
   .slice(0, 5);
 }, [daftarDeklarasi, daftarPengajuan]);

 const topPenggunaan = useMemo(() => {
  const peta = new Map<string, { nama: string; nrp: string; nominal: number }>();
  daftarDeklarasi.forEach((d) => {
   if (!dalamPeriode(d.tanggal_kegiatan)) return;
   const kunci = `${d.nrp}-${d.nama_pengguna}`;
   const lama = peta.get(kunci);
   if (lama) lama.nominal += normalisasiAngka(d.total_nominal);
   else peta.set(kunci, { nama: d.nama_pengguna, nrp: d.nrp, nominal: normalisasiAngka(d.total_nominal) });
  });
  return Array.from(peta.values())
   .sort((a, b) => b.nominal - a.nominal)
   .slice(0, 5);
 }, [daftarDeklarasi, dalamPeriode]);

 const pengajuanMenungguTransfer = daftarPengajuan.filter((p) => p.status_pengajuan === "MENUNGGU_TRANSFER").length;
 const pengajuanDiajukan = daftarPengajuan.filter((p) => p.status_pengajuan === "DIAJUKAN").length;

 const pilihStatus = (status: FilterStatus) => {
  setFilterStatus(status);
  setHalaman(1);
  document.getElementById("antrian-deklarasi")?.scrollIntoView({ behavior: "smooth", block: "start" });
 };

 if (sedangMemuat) {
  return (
   <div className={s.halaman}>
    <div className={s.kosong}>
     <RefreshCw className={s.putar} aria-hidden="true" />
     Memuat beranda admin...
    </div>
   </div>
  );
 }

 const totalDiajukan = jumlahPerStatus.DIAJUKAN;

 return (
  <div className={s.halaman}>
   <KepalaHalaman
    crumb={`Deklarasi Dinas / Beranda · ${formatRole(pengguna?.role)}`}
    judul={`${salamWaktu()}, ${pengguna?.nama?.split(" ")[0] || "Admin"}`}
    sub={
     totalDiajukan > 0 ? (
      <>
       Ada <strong>{totalDiajukan} deklarasi</strong> menunggu verifikasi
       {jumlahTelat > 0 ? `, ${jumlahTelat} di antaranya sudah lebih dari 3 hari.` : "."}
      </>
     ) : (
      "Tidak ada deklarasi yang menunggu verifikasi. Semua beres."
     )
    }
    aksi={
     <>
      <label>
       <span className="sr-only">Bulan</span>
       <select className={s.pilih} value={filterBulan} onChange={(e) => setFilterBulan(e.target.value)}>
        {daftarBulan.map((b) => (
         <option key={b.value} value={b.value}>
          {b.label}
         </option>
        ))}
       </select>
      </label>
      <label>
       <span className="sr-only">Tahun</span>
       <select className={s.pilih} value={filterTahun} onChange={(e) => setFilterTahun(e.target.value)}>
        {daftarTahun.map((t) => (
         <option key={t} value={t}>
          {t}
         </option>
        ))}
       </select>
      </label>
      <button
       type="button"
       className={s.tombolSekunder}
       onClick={() => {
        setSedangRefresh(true);
        void ambilRingkasanAdmin();
       }}
       disabled={sedangRefresh}
       aria-label="Muat ulang data"
       title="Muat ulang"
      >
       <RefreshCw className={sedangRefresh ? s.putar : undefined} aria-hidden="true" />
      </button>
      {!apakahFa && (
       <button type="button" className={s.tombol} onClick={() => router.push("/hc/admin/pengajuan?buat=1")}>
        <Plus aria-hidden="true" />
        Buat Pengajuan
       </button>
      )}
     </>
    }
   />

   {pesanError && (
    <Pesan jenis="galat" onTutup={() => setPesanError("")}>
     {pesanError}
    </Pesan>
   )}
   {pesanSukses && (
    <Pesan jenis="sukses" onTutup={() => setPesanSukses("")}>
     {pesanSukses}
    </Pesan>
   )}

   <AntreanPersetujuanDeklarasi role={pengguna?.role} />

   <div className={s.barisKpi}>
    <div className={s.kartuUtama}>
     <span className={s.kartuUtamaLabel}>Penggunaan dana · {labelPeriode}</span>
     <strong className={s.kartuUtamaNilai}>{formatRupiah(statistikPeriode.total)}</strong>
     <div className={s.kartuUtamaKet}>
      {statistikPeriode.perubahan !== null && (
       <span className={s.tren}>
        {statistikPeriode.perubahan >= 0 ? <ArrowUpRight aria-hidden="true" /> : <ArrowDownRight aria-hidden="true" />}
        {Math.abs(statistikPeriode.perubahan)}%
       </span>
      )}
      <span>
       {statistikPeriode.perubahan !== null ? `dari ${labelPembanding} · ` : ""}
       {statistikPeriode.jumlah} deklarasi
      </span>
     </div>
     {statistikPeriode.ditransfer > 0 && (
      <>
       <div className={s.bar}>
        <div
         className={s.barIsi}
         style={{ width: `${Math.min(100, Math.round((statistikPeriode.total / statistikPeriode.ditransfer) * 100))}%` }}
        />
       </div>
       <span className={s.kartuUtamaLabel} style={{ fontWeight: 600, fontSize: 11.5 }}>
        {Math.round((statistikPeriode.total / statistikPeriode.ditransfer) * 100)}% dari {formatRupiah(statistikPeriode.ditransfer)} dana yang
        ditransfer
       </span>
      </>
     )}
    </div>
    <KartuKpi
     label="Perlu diverifikasi"
     nilai={totalDiajukan}
     ket={jumlahTelat > 0 ? <span className={s.telat}>{jumlahTelat} lewat 3 hari</span> : "Diajukan karyawan"}
     ikon={<ClipboardCheck />}
     nada="kuning"
     tautan="Periksa"
     onClick={() => pilihStatus("DIAJUKAN")}
    />
    <KartuKpi
     label={apakahFa ? "Perlu direview" : "Menunggu transfer"}
     nilai={apakahFa ? pengajuanDiajukan : pengajuanMenungguTransfer}
     ket={apakahFa ? "Pengajuan STD & RAB" : "Menunggu FA"}
     ikon={<WalletCards />}
     nada="ungu"
     tautan="Lihat"
     onClick={() => router.push("/hc/admin/pengajuan")}
    />
    <KartuKpi
     label="Ditolak"
     nilai={jumlahPerStatus.DITOLAK}
     ket="Perlu revisi karyawan"
     ikon={<XCircle />}
     nada="merah"
     tautan="Lihat"
     onClick={() => pilihStatus("DITOLAK")}
    />
   </div>

   <Panel
    judul="Antrian deklarasi"
    sub="Klik baris atau Koreksi untuk memeriksa nota per gambar."
    aksi={
     <div className={s.chips} role="group" aria-label="Filter status">
      {(["SEMUA", "DIAJUKAN", "MENUNGGU_GL", "MENUNGGU_SH", "MENUNGGU_PJO", "MENUNGGU_FA", "DITOLAK", "DISETUJUI", "DRAFT"] as FilterStatus[]).map((status) => (
       <button
        key={status}
        type="button"
        className={filterStatus === status ? s.chipAktif : s.chip}
        onClick={() => {
         setFilterStatus(status);
         setHalaman(1);
        }}
        aria-pressed={filterStatus === status}
       >
        {status === "SEMUA" ? "Semua" : STATUS_DEKLARASI[status].label} {jumlahPerStatus[status]}
       </button>
      ))}
     </div>
    }
   >
    <div id="antrian-deklarasi" className={s.barisFilter} style={{ padding: "0 18px 14px", scrollMarginTop: 90 }}>
     <label className={s.cari}>
      <Search aria-hidden="true" />
      <span className="sr-only">Cari deklarasi</span>
      <input
       type="search"
       value={kataKunci}
       onChange={(e) => {
        setKataKunci(e.target.value);
        setHalaman(1);
       }}
       placeholder="Cari nama, NRP, kode, atau lokasi"
      />
     </label>
     <label>
      <span className="sr-only">Jenis</span>
      <select className={s.pilih} value={filterJenis} onChange={(e) => {
        setFilterJenis(e.target.value);
        setHalaman(1);
       }}>
       <option value="SEMUA">Semua jenis</option>
       <option value="PERJALANAN_DINAS">Perjalanan Dinas</option>
       <option value="UANG_OPERASIONAL">Uang Operasional</option>
      </select>
     </label>
    </div>

    {deklarasiTersaring.length === 0 ? (
     <div className={s.kosong}>
      <FileText aria-hidden="true" />
      {daftarDeklarasi.length === 0 ? "Belum ada deklarasi." : "Tidak ada deklarasi yang cocok dengan filter."}
     </div>
    ) : (
     <>
      <div className={s.tabelBungkus}>
       <table className={`${s.tabel} ${s.tabelKartu}`}>
        <thead>
         <tr>
          <KepalaUrut label="Karyawan" kunci="nama" urutan={urutan} onUrut={setUrutan} />
          <KepalaUrut label="Deklarasi" kunci="kode" urutan={urutan} onUrut={setUrutan} />
          <KepalaUrut label="Tgl kegiatan" kunci="tanggal" urutan={urutan} onUrut={setUrutan} />
          <KepalaUrut label="Nominal" kunci="nominal" urutan={urutan} onUrut={setUrutan} />
          <KepalaUrut label="Menunggu" kunci="menunggu" urutan={urutan} onUrut={setUrutan} />
          <KepalaUrut label="Status" kunci="status" urutan={urutan} onUrut={setUrutan} />
          <th className={s.kananSel}>Aksi</th>
         </tr>
        </thead>
        <tbody>
         {deklarasiHalamanIni.map((d) => {
          const lama = lamaSejak(d.diperbarui_pada, sekarang);
          const menunggu = d.status === "DIAJUKAN";
          const status = STATUS_DEKLARASI[d.status] || { label: d.status, nada: "abu" as Nada };
          const buka = () => router.push(`/hc/deklarasi/detail/${d.id}`);
          return (
           <tr key={d.id} className={s.barisKlik} onClick={buka}>
            <td className={s.selPenuh}>
             <div className={s.identitas}>
              <span className={s.avatar}>{inisial(d.nama_pengguna)}</span>
              <div className={s.duaBaris}>
               <strong>{d.nama_pengguna}</strong>
               <span className={s.kecil}>NRP {d.nrp || "-"}</span>
              </div>
             </div>
            </td>
            <td data-label="Deklarasi">
             <div className={s.duaBaris}>
              <strong>{d.kode_deklarasi}</strong>
              <span className={s.kecil}>{formatJenis(d.jenis_deklarasi)}</span>
             </div>
            </td>
            <td data-label="Tgl kegiatan" className={s.tidakPutus}>
             {tanggalPendek(d.tanggal_kegiatan)}
            </td>
            <td data-label="Nominal" className={s.tidakPutus}>
             <strong>{formatRupiah(d.total_nominal)}</strong>
            </td>
            <td data-label="Menunggu">
             {menunggu ? (
              <span className={`${s.ikonTeks} ${lama.jam >= BATAS_TELAT_JAM ? s.telat : ""}`}>
               <Clock3 aria-hidden="true" />
               {lama.teks}
              </span>
             ) : (
              <span className={s.kecil}>diperbarui {formatWaktuRelatif(d.diperbarui_pada).toLowerCase()}</span>
             )}
            </td>
            <td data-label="Status">
             <Badge nada={status.nada}>{status.label}</Badge>
            </td>
            <td className={s.selPenuh} onClick={(e) => e.stopPropagation()}>
             <div className={s.aksiSel}>
              <button type="button" className={`${s.tombol} ${s.tombolKecil}`} onClick={buka}>
               <Eye aria-hidden="true" />
               Koreksi
              </button>
              <button
               type="button"
               className={s.tombolIkon}
               onClick={() => bukaEditDeklarasi(d)}
               aria-label={`Edit ${d.kode_deklarasi}`}
               title="Edit"
              >
               <Pencil aria-hidden="true" />
              </button>
              <button
               type="button"
               className={s.tombolIkonBahaya}
               disabled={sedangMenghapus === d.id}
               onClick={() => void hapusDeklarasi(d)}
               aria-label={`Hapus ${d.kode_deklarasi}`}
               title="Hapus"
              >
               {sedangMenghapus === d.id ? <RefreshCw className={s.putar} aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
              </button>
             </div>
            </td>
           </tr>
          );
         })}
        </tbody>
       </table>
      </div>
      <Paginasi
       halaman={halamanAktif}
       total={deklarasiTersaring.length}
       perHalaman={perHalaman}
       satuan="deklarasi"
       onHalaman={setHalaman}
       onPerHalaman={setPerHalaman}
      />
     </>
    )}
   </Panel>

   <div className={s.grid3}>
    <Panel
     judul="Aktivitas terbaru"
     aksi={
      <button type="button" className={`${s.tombolSekunder} ${s.tombolKecil}`} onClick={() => router.push("/hc/admin/deklarasi")}>
       Semua
      </button>
     }
    >
     <div className={s.panelIsi}>
      {aktivitasTerbaru.length === 0 ? (
       <span className={s.kecil}>Belum ada aktivitas.</span>
      ) : (
       aktivitasTerbaru.map((a) => (
        <div key={a.kunci} className={s.aktivitas}>
         <span className={s.aktivitasIkon} style={{ background: WARNA_NADA[a.nada].latar, color: WARNA_NADA[a.nada].teks }}>
          {a.nada === "merah" ? <XCircle aria-hidden="true" /> : a.nada === "kuning" ? <Send aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
         </span>
         <div className={s.duaBaris}>
          <span style={{ fontSize: 13 }}>{a.teks}</span>
          <span className={s.kecil}>{formatWaktuRelatif(a.waktu)}</span>
         </div>
        </div>
       ))
      )}
     </div>
    </Panel>

    <Panel judul="Top penggunaan" sub={labelPeriode}>
     <div className={s.panelIsi}>
      {topPenggunaan.length === 0 ? (
       <span className={s.kecil}>Belum ada penggunaan pada periode ini.</span>
      ) : (
       topPenggunaan.map((t) => (
        <div key={`${t.nrp}-${t.nama}`} className={s.duaBaris} style={{ gap: 6 }}>
         <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13 }}>
          <strong>{t.nama}</strong>
          <span className={s.tidakPutus}>{formatRupiah(t.nominal)}</span>
         </div>
         <div className={s.bar}>
          <div className={s.barIsi} style={{ width: `${Math.max(4, Math.round((t.nominal / topPenggunaan[0].nominal) * 100))}%` }} />
         </div>
        </div>
       ))
      )}
     </div>
    </Panel>

    <Panel judul="Pintasan">
     <div className={s.panelIsi} style={{ gap: 8 }}>
      {[
       {
        judul: apakahFa ? "Review & transfer" : "Pengajuan STD & RAB",
        ket: apakahFa ? `${pengajuanDiajukan} perlu direview` : `${pengajuanDiajukan} menunggu review FA`,
        ikon: <FileText />,
        href: "/hc/admin/pengajuan",
       },
       { judul: "Laporan & export", ket: "Rekap data deklarasi", ikon: <BarChart3 />, href: "/hc/admin/laporan" },
      ].map((p) => (
       <button key={p.href} type="button" className={s.pintasan} onClick={() => router.push(p.href)}>
        <span className={s.pintasanIkon}>{p.ikon}</span>
        <span className={s.duaBaris} style={{ flex: 1 }}>
         <strong style={{ fontSize: 13.5 }}>{p.judul}</strong>
         <span className={s.kecil}>{p.ket}</span>
        </span>
        <ChevronRight aria-hidden="true" width={16} height={16} />
       </button>
      ))}
     </div>
    </Panel>
   </div>

   <Laci
    terbuka={Boolean(deklarasiDiedit)}
    judul="Edit deklarasi"
    sub={deklarasiDiedit ? `${deklarasiDiedit.kode_deklarasi} · ${deklarasiDiedit.nama_pengguna}` : undefined}
    onTutup={tutupEdit}
    kunci={sedangMenyimpan}
    kaki={
     <>
      <button type="button" className={s.tombolSekunder} onClick={tutupEdit} disabled={sedangMenyimpan}>
       Batal
      </button>
      <button type="button" className={s.tombol} disabled={sedangMenyimpan} onClick={() => void simpanEditDeklarasi()}>
       {sedangMenyimpan ? <RefreshCw className={s.putar} aria-hidden="true" /> : <Save aria-hidden="true" />}
       Simpan
      </button>
     </>
    }
   >
    {pesanError && <Pesan jenis="galat">{pesanError}</Pesan>}
    <Medan label="Tanggal kegiatan" wajib htmlFor="edit-tanggal">
     <input
      id="edit-tanggal"
      type="date"
      className={s.masukan}
      value={formEdit.tanggal_kegiatan}
      onChange={(e) => setFormEdit((lama) => ({ ...lama, tanggal_kegiatan: e.target.value }))}
     />
    </Medan>
    <Medan label="Lokasi" htmlFor="edit-lokasi">
     <input
      id="edit-lokasi"
      className={s.masukan}
      value={formEdit.lokasi}
      onChange={(e) => setFormEdit((lama) => ({ ...lama, lokasi: e.target.value }))}
     />
    </Medan>
    <Medan label="Keterangan" htmlFor="edit-keterangan">
     <textarea
      id="edit-keterangan"
      rows={4}
      className={s.masukan}
      value={formEdit.keterangan}
      onChange={(e) => setFormEdit((lama) => ({ ...lama, keterangan: e.target.value }))}
     />
    </Medan>
   </Laci>
  </div>
 );
}

/* <--- end ---> */
