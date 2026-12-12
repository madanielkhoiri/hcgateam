"use client";

import {
 CheckCircle2,
 ClipboardList,
 Eye,
 FileText,
 Loader2,
 Plus,
 RefreshCw,
 Search,
 Send,
 Trash2,
 UploadCloud,
 WalletCards,
 XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { compressImage } from "@/lib/compress-image";
import { urlFileApi } from "@/lib/uploads-url";

import { formatTanggal as formatTanggalStandar } from "@/lib/format-tanggal";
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
 inisial,
 rentangPendek,
 tanggalPendek,
 type Nada,
 type Urutan,
} from "@/components/deklarasi-ui/admin-ui";
/* <--- halaman admin pengajuan STD/RAB dan approval FA ---> */

type RolePengguna =
 | "SUPER_ADMIN"
 | "ADMIN"
 | "SECTION_HEAD"
 | "GRUP_LEADER"
 | "KARYAWAN"
 | "VENDOR"
 | "TAMU"
 | "ADMIN_DEPT"
 | "HC"
 | "DOKTER"
 | "SHE"
 | "KLINIK"
 | "ADMIN_COMBEN"
 | "PJO"
 | "OWNER"
 | "DRIVER"
 | "ELEKTRIK"
 | "GUDANG"
 | "KORLAP"
 | "FA";

/* Semua role boleh diajukan STD/RAB di form ini, kecuali VENDOR (akun
 eksternal, bukan pegawai). Selama akunnya ada & aktif, otomatis muncul
 di dropdown ini. */
const ROLE_TIDAK_BOLEH_DIAJUKAN: RolePengguna[] = ["VENDOR"];

type DataPengguna = {
 id: number;
 nrp: string;
 nama: string;
 email: string | null;
 nomor_telepon: string | null;
 role: RolePengguna;
 aktif: boolean;
 kode_tiket?: string;
};

type StatusPengajuan =
 | "DIAJUKAN"
 | "DISETUJUI"
 | "DITOLAK"
 | "MENUNGGU_TRANSFER"
 | "SELESAI";

type JenisPengajuan = "PERJALANAN_DINAS" | "UANG_OPERASIONAL";

type DataPengajuan = {
 id: number;
 id_pengguna: number;
 nrp: string;
 nama_pengguna: string;
 jenis_pengajuan: JenisPengajuan;
 lokasi: string | null;
 keterangan: string | null;
 nomor_std: string | null;
 nomor_rab: string | null;
 nama_file_std: string;
 path_file_std: string;
 nama_file_rab: string;
 path_file_rab: string;
 nominal_transfer: string | number;
 nama_file_bukti_transfer: string | null;
 path_file_bukti_transfer: string | null;
 tanggal_transfer: string | null;
 tanggal_mulai: string | null;
 tanggal_selesai: string | null;
 id_saldo: number | null;
 status_pengajuan: StatusPengajuan;
 catatan_admin: string | null;
 tanggal_pengajuan: string;
 dibuat_pada: string;
 diperbarui_pada: string;
};

type DataStdOtomatis = {
 surat_tugas_id: number;
 nomor: string;
 tujuan_lokasi: string;
 tanggal_mulai: string;
 tanggal_selesai: string;
 nama_file_std: string;
 path_file_std: string;
};

type FormPengajuan = {
 id_pengguna: string;
 jenis_pengajuan: JenisPengajuan;
 tanggal_pengajuan: string;
 tanggal_mulai: string;
 tanggal_selesai: string;
 lokasi: string;
 keterangan: string;
 nomor_std: string;
 nomor_rab: string;
 file_std: File | null;
 file_rab: File | null;
};

type FormBuktiTransfer = {
 nominal_transfer: string;
 tanggal_transfer: string;
 keterangan: string;
 bukti_transfer: File | null;
};

const formAwal: FormPengajuan = {
 id_pengguna: "",
 jenis_pengajuan: "PERJALANAN_DINAS",
 tanggal_pengajuan: new Date().toISOString().slice(0, 10),
 tanggal_mulai: "",
 tanggal_selesai: "",
 lokasi: "",
 keterangan: "",
 nomor_std: "",
 nomor_rab: "",
 file_std: null,
 file_rab: null,
};

const NADA_STATUS: Record<StatusPengajuan, Nada> = {
 DIAJUKAN: "kuning",
 DISETUJUI: "biru",
 MENUNGGU_TRANSFER: "ungu",
 SELESAI: "hijau",
 DITOLAK: "merah",
};

const URUTAN_STATUS: Record<StatusPengajuan, number> = {
 DIAJUKAN: 0,
 MENUNGGU_TRANSFER: 1,
 DISETUJUI: 2,
 DITOLAK: 3,
 SELESAI: 4,
};

type KunciUrut = "nama" | "tanggal" | "periode" | "nominal" | "status";

const formBuktiTransferAwal: FormBuktiTransfer = {
 nominal_transfer: "",
 tanggal_transfer: new Date().toISOString().slice(0, 10),
 keterangan: "",
 bukti_transfer: null,
};

export default function HalamanPengajuanAdmin() {
 const router = useRouter();
 // Modul deklarasi sudah digabung ke backend utama; 3011 adalah port lama.
 const apiUrl = process.env.NEXT_PUBLIC_DEKLARASI_API_URL || "http://localhost:3001/api";

 const [roleLogin, setRoleLogin] = useState<RolePengguna | null>(null);
 const [namaLogin, setNamaLogin] = useState("");

 const [daftarPengguna, setDaftarPengguna] = useState<DataPengguna[]>([]);
 const [daftarPengajuan, setDaftarPengajuan] = useState<DataPengajuan[]>([]);

 const [formPengajuan, setFormPengajuan] =
 useState<FormPengajuan>(formAwal);
 const [cariKaryawan, setCariKaryawan] = useState("");
 const [dropdownKaryawanTerbuka, setDropdownKaryawanTerbuka] = useState(false);
 const [stdOtomatis, setStdOtomatis] = useState<DataStdOtomatis | null>(null);
 const [sedangCariStd, setSedangCariStd] = useState(false);

 const [formBuktiTransfer, setFormBuktiTransfer] =
 useState<FormBuktiTransfer>(formBuktiTransferAwal);

 const [pengajuanDipilih, setPengajuanDipilih] =
 useState<DataPengajuan | null>(null);

 const [pengajuanDitolak, setPengajuanDitolak] =
 useState<DataPengajuan | null>(null);

 const [sedangMemuat, setSedangMemuat] = useState(true);
 const [sedangRefresh, setSedangRefresh] = useState(false);
 const [sedangSimpan, setSedangSimpan] = useState(false);
 const [sedangUploadBukti, setSedangUploadBukti] = useState(false);
 const [sedangTolak, setSedangTolak] = useState(false);
 const [idProses, setIdProses] = useState<number | null>(null);
 const [alasanPenolakan, setAlasanPenolakan] = useState("");
 const [fileBuktiTransfer, setFileBuktiTransfer] = useState<File | null>(null);

 const [pesanError, setPesanError] = useState("");
 const [pesanSukses, setPesanSukses] = useState("");

 const [kataKunci, setKataKunci] = useState("");
 const [filterStatus, setFilterStatus] = useState<"SEMUA" | StatusPengajuan>(
 "SEMUA"
 );
 const [filterJenis, setFilterJenis] = useState<"SEMUA" | JenisPengajuan>(
 "SEMUA"
 );
 const [filterBulan, setFilterBulan] = useState("");
 const [filterTahun, setFilterTahun] = useState("");
 const [tampilkanForm, setTampilkanForm] = useState(false);
 const [pengajuanDetail, setPengajuanDetail] = useState<DataPengajuan | null>(null);
 const [urutan, setUrutan] = useState<Urutan<KunciUrut>>({ kunci: "tanggal", arah: "turun" });
 const [halaman, setHalaman] = useState(1);
 const [perHalaman, setPerHalaman] = useState(10);
 const tutupDetail = useCallback(() => setPengajuanDetail(null), []);

 // Tombol "Buat Pengajuan" di Beranda membuka halaman ini dengan ?buat=1.
 useEffect(() => {
  if (new URLSearchParams(window.location.search).get("buat") === "1") {
   setTampilkanForm(true);
   window.history.replaceState(null, "", window.location.pathname);
  }
 }, []);

 const apakahAdmin =
 roleLogin === "SUPER_ADMIN" ||
 roleLogin === "ADMIN" ||
 roleLogin === "SECTION_HEAD";
 const apakahFa = roleLogin === "FA";

 const ambilToken = () => {
 if (typeof window === "undefined") return "";

 return (
 (localStorage.getItem("hcga_access_token") || sessionStorage.getItem("hcga_access_token")) ||
 localStorage.getItem("token") ||
 localStorage.getItem("access_token") ||
 ""
 );
 };

 const headerJson = (): Record<string, string> => {
 const token = ambilToken();

 if (!token) {
 return {
 "Content-Type": "application/json",
 };
 }

 return {
 "Content-Type": "application/json",
 Authorization: `Bearer ${token}`,
 };
 };

 const headerAuth = (): Record<string, string> => {
 const token = ambilToken();

 if (!token) {
 return {};
 }

 return {
 Authorization: `Bearer ${token}`,
 };
 };

 const bacaJson = async <T,>(response: Response, namaEndpoint: string): Promise<T> => {
 const teks = await response.text();
 if (!teks.trim()) {
   if (response.ok) return [] as T;
   throw new Error(`Respons ${namaEndpoint} kosong (HTTP ${response.status}).`);
 }
 try {
   return JSON.parse(teks) as T;
 } catch {
   throw new Error(`Respons ${namaEndpoint} bukan JSON (HTTP ${response.status}).`);
 }
 };

 const normalisasiAngka = (nilai: unknown) => {
 if (typeof nilai === "number") {
 return Number.isFinite(nilai) ? nilai : 0;
 }

 if (typeof nilai === "string") {
 const teks = nilai.trim();

 if (!teks) return 0;

 const bersih = teks.replace(/[^0-9.,-]/g, "");

 if (bersih.includes(".") && bersih.includes(",")) {
 const angka = Number(bersih.replace(/\./g, "").replace(",", "."));
 return Number.isFinite(angka) ? angka : 0;
 }

 if (bersih.includes(".") && !bersih.includes(",")) {
 const bagian = bersih.split(".");
 const akhir = bagian[bagian.length - 1];

 if (akhir.length === 2) {
 const angkaDecimal = Number(bersih);
 return Number.isFinite(angkaDecimal) ? angkaDecimal : 0;
 }

 const angkaRibuan = Number(bersih.replace(/\./g, ""));
 return Number.isFinite(angkaRibuan) ? angkaRibuan : 0;
 }

 if (bersih.includes(",") && !bersih.includes(".")) {
 const angkaKoma = Number(bersih.replace(",", "."));
 return Number.isFinite(angkaKoma) ? angkaKoma : 0;
 }

 const angka = Number(bersih);
 return Number.isFinite(angka) ? angka : 0;
 }

 return 0;
 };

 const formatRupiah = (nilai: unknown) => {
 const angka = normalisasiAngka(nilai);

 return new Intl.NumberFormat("id-ID", {
 style: "currency",
 currency: "IDR",
 minimumFractionDigits: 0,
 }).format(angka);
 };

 const formatTanggal = (tanggal: string | null | undefined) => {
 if (!tanggal) return "-";

 const hasil = new Date(tanggal);

 if (Number.isNaN(hasil.getTime())) {
 return tanggal;
 }

 return formatTanggalStandar(hasil);
 };

 const formatJenis = (jenis: string) => {
 if (jenis === "PERJALANAN_DINAS") return "Perjalanan Dinas";
 if (jenis === "UANG_OPERASIONAL") return "Uang Operasional";
 return jenis;
 };

 const formatStatus = (status: string) => {
 if (status === "DIAJUKAN") return "Diajukan";
 if (status === "DISETUJUI") return "Disetujui";
 if (status === "DITOLAK") return "Ditolak";
 if (status === "MENUNGGU_TRANSFER") return "Menunggu Transfer";
 if (status === "SELESAI") return "Selesai";
 return status;
 };

 const ambilNamaFile = (pathFile: string | null | undefined) => {
 if (!pathFile) return "-";

 const pecah = pathFile.split("/");
 return pecah[pecah.length - 1] || pathFile;
 };

 const bukaFile = (pathFile: string | null | undefined) => {
 if (!pathFile) return;

 window.open(urlFileApi(apiUrl, pathFile), "_blank", "noopener,noreferrer");
 };

 const ambilData = async (mode: "awal" | "refresh" = "awal") => {
 try {
 setPesanError("");
 setPesanSukses("");

 if (mode === "awal") {
 setSedangMemuat(true);
 } else {
 setSedangRefresh(true);
 }

 const [resPengguna, resPengajuan] = await Promise.all([
 fetch(`${apiUrl}/pengguna`, {
 headers: headerAuth() as HeadersInit,
 }),
 fetch(`${apiUrl}/pengajuan`, {
 headers: headerAuth() as HeadersInit,
 }),
 ]);

 if (!resPengguna.ok) {
 throw new Error("Gagal mengambil data karyawan.");
 }

 if (!resPengajuan.ok) {
 throw new Error("Gagal mengambil data pengajuan.");
 }

 const dataPengguna = await bacaJson<DataPengguna[]>(resPengguna, "daftar karyawan");
 const dataPengajuan = await bacaJson<DataPengajuan[]>(resPengajuan, "daftar pengajuan");

 setDaftarPengguna(Array.isArray(dataPengguna) ? dataPengguna : []);
 setDaftarPengajuan(Array.isArray(dataPengajuan) ? dataPengajuan : []);
 } catch (error) {
 const pesan =
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat mengambil data.";

 setPesanError(pesan);
 } finally {
 setSedangMemuat(false);
 setSedangRefresh(false);
 }
 };

 useEffect(() => {
 if (typeof window !== "undefined") {
 const dataPengguna =
 (localStorage.getItem("hcga_user") || sessionStorage.getItem("hcga_user")) ||
 localStorage.getItem("pengguna") ||
 "";

 if (dataPengguna) {
 try {
 const parsed = ((p: any) => ({...p, nama: p.nama || p.name, nrp: p.nrp || p.username}))(JSON.parse(dataPengguna)) as DataPengguna;

 setRoleLogin(parsed.role);
 setNamaLogin(parsed.nama || "");
 } catch {
 setRoleLogin(null);
 setNamaLogin("");
 }
 }
 }

 ambilData("awal");
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 useEffect(() => {
 let dibatalkan = false;

 if (
 formPengajuan.jenis_pengajuan !== "PERJALANAN_DINAS" ||
 !formPengajuan.id_pengguna ||
 formPengajuan.file_std
 ) {
 setStdOtomatis(null);
 setSedangCariStd(false);
 return;
 }

 const cariStd = async () => {
 try {
 setSedangCariStd(true);

 const parameter = new URLSearchParams();
 if (formPengajuan.tanggal_mulai && formPengajuan.tanggal_selesai) {
 parameter.set("tanggalMulai", formPengajuan.tanggal_mulai);
 parameter.set("tanggalSelesai", formPengajuan.tanggal_selesai);
 }

 const query = parameter.toString();
 const response = await fetch(
 `${apiUrl}/pengajuan/std-otomatis/${formPengajuan.id_pengguna}${query ? `?${query}` : ""}`,
 { headers: headerAuth() as HeadersInit },
 );

 if (!response.ok) {
 const hasil = await response.json().catch(() => null);
 throw new Error(hasil?.message || "Gagal mencari STD otomatis.");
 }

 const data = (await response.json()) as DataStdOtomatis | null;
 if (dibatalkan) return;

 setStdOtomatis(data);
 setFormPengajuan((sebelumnya) => {
 if (
 sebelumnya.id_pengguna !== formPengajuan.id_pengguna ||
 sebelumnya.jenis_pengajuan !== "PERJALANAN_DINAS" ||
 sebelumnya.file_std
 ) {
 return sebelumnya;
 }

 if (!data) {
 return { ...sebelumnya, nomor_std: "" };
 }

 const tanggalBelumLengkap =
 !sebelumnya.tanggal_mulai || !sebelumnya.tanggal_selesai;

 return {
 ...sebelumnya,
 nomor_std: data.nomor,
 tanggal_mulai: tanggalBelumLengkap
 ? data.tanggal_mulai.slice(0, 10)
 : sebelumnya.tanggal_mulai,
 tanggal_selesai: tanggalBelumLengkap
 ? data.tanggal_selesai.slice(0, 10)
 : sebelumnya.tanggal_selesai,
 lokasi: sebelumnya.lokasi || data.tujuan_lokasi,
 };
 });
 } catch (error) {
 if (!dibatalkan) {
 setStdOtomatis(null);
 setPesanError(
 error instanceof Error ? error.message : "Gagal mencari STD otomatis.",
 );
 }
 } finally {
 if (!dibatalkan) setSedangCariStd(false);
 }
 };

 void cariStd();

 return () => {
 dibatalkan = true;
 };
 // headerAuth membaca token sesi terbaru saat pencarian dijalankan.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [
 apiUrl,
 formPengajuan.id_pengguna,
 formPengajuan.jenis_pengajuan,
 formPengajuan.tanggal_mulai,
 formPengajuan.tanggal_selesai,
 formPengajuan.file_std,
 ]);

 const daftarKaryawanAktif = useMemo(() => {
 return daftarPengguna
 .filter(
 (pengguna) =>
 pengguna.aktif && !ROLE_TIDAK_BOLEH_DIAJUKAN.includes(pengguna.role),
 )
 .sort((a, b) => a.nama.localeCompare(b.nama));
 }, [daftarPengguna]);

 const karyawanTerpilih = daftarKaryawanAktif.find(
 (pengguna) => String(pengguna.id) === formPengajuan.id_pengguna,
 );
 const hasilCariKaryawan = useMemo(() => {
 const keyword = cariKaryawan.trim().toLocaleLowerCase("id-ID");
 if (!keyword) return daftarKaryawanAktif.slice(0, 20);
 return daftarKaryawanAktif
 .filter((pengguna) =>
 `${pengguna.nama} ${pengguna.nrp}`.toLocaleLowerCase("id-ID").includes(keyword),
 )
 .slice(0, 20);
 }, [cariKaryawan, daftarKaryawanAktif]);

 const tahunTersedia = useMemo(() => {
 const tahunSekarang = new Date().getFullYear();
 return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
 }, []);

 const daftarPengajuanTersaring = useMemo(() => {
 const keyword = kataKunci.trim().toLowerCase();

 return daftarPengajuan.filter((pengajuan) => {
 const cocokKeyword =
 !keyword ||
 pengajuan.nama_pengguna.toLowerCase().includes(keyword) ||
 pengajuan.nrp.toLowerCase().includes(keyword) ||
 String(pengajuan.id).includes(keyword) ||
 (pengajuan.lokasi || "").toLowerCase().includes(keyword) ||
 (pengajuan.keterangan || "").toLowerCase().includes(keyword);

 const cocokStatus =
 filterStatus === "SEMUA" ||
 pengajuan.status_pengajuan === filterStatus;

 const cocokJenis =
 filterJenis === "SEMUA" || pengajuan.jenis_pengajuan === filterJenis;

 const tanggal = new Date(pengajuan.tanggal_pengajuan);

 const cocokBulan =
 !filterBulan || tanggal.getMonth() + 1 === Number(filterBulan);

 const cocokTahun =
 !filterTahun || tanggal.getFullYear() === Number(filterTahun);

 return (
 cocokKeyword && cocokStatus && cocokJenis && cocokBulan && cocokTahun
 );
 });
 }, [
 daftarPengajuan,
 kataKunci,
 filterStatus,
 filterJenis,
 filterBulan,
 filterTahun,
 ]);

 const totalPengajuan = daftarPengajuan.length;
 const totalDiajukan = daftarPengajuan.filter(
 (item) => item.status_pengajuan === "DIAJUKAN"
 ).length;
 const totalMenungguTransfer = daftarPengajuan.filter(
 (item) => item.status_pengajuan === "MENUNGGU_TRANSFER"
 ).length;
 const totalSelesai = daftarPengajuan.filter(
 (item) => item.status_pengajuan === "SELESAI"
 ).length;

 const ubahForm = (
 field: keyof Omit<FormPengajuan, "file_std" | "file_rab">,
 value: string
 ) => {
 setFormPengajuan((sebelumnya) => {
 if (field === "jenis_pengajuan") {
 setStdOtomatis(null);
 const inputStd = document.getElementById(
 "file_std"
 ) as HTMLInputElement | null;
 const inputRab = document.getElementById(
 "file_rab"
 ) as HTMLInputElement | null;

 if (inputStd) inputStd.value = "";
 if (inputRab) inputRab.value = "";

 return {
 ...sebelumnya,
 jenis_pengajuan: value as JenisPengajuan,
 nomor_std: "",
 nomor_rab: "",
 file_std: null,
 file_rab: null,
 };
 }

 return {
 ...sebelumnya,
 [field]: value,
 };
 });
 };

 const ubahFile = async (
 event: ChangeEvent<HTMLInputElement>,
 field: "file_std" | "file_rab"
 ) => {
 const fileDipilih = event.target.files?.[0] || null;

 if (!fileDipilih) {
 setFormPengajuan((sebelumnya) => ({
 ...sebelumnya,
 [field]: null,
 }));
 return;
 }

 if (field === "file_std") {
 setStdOtomatis(null);
 }

 const file = fileDipilih.type.startsWith("image/")
 ? await compressImage(fileDipilih).catch(() => fileDipilih)
 : fileDipilih;

 if (
 field === "file_std" &&
 formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS"
 ) {
 const hasilNomorStd = window.prompt(
 "Masukkan Nomor STD:",
 formPengajuan.nomor_std || ""
 );

 if (!hasilNomorStd || !hasilNomorStd.trim()) {
 event.target.value = "";

 setFormPengajuan((sebelumnya) => ({
 ...sebelumnya,
 file_std: null,
 nomor_std: "",
 }));

 setPesanError("Nomor STD wajib diisi untuk Perjalanan Dinas.");
 return;
 }

 setFormPengajuan((sebelumnya) => ({
 ...sebelumnya,
 file_std: file,
 nomor_std: hasilNomorStd.trim(),
 }));

 setPesanError("");
 return;
 }

 if (
 field === "file_rab" &&
 formPengajuan.jenis_pengajuan === "UANG_OPERASIONAL"
 ) {
 const hasilNomorRab = window.prompt(
 "Masukkan Nomor RAB:",
 formPengajuan.nomor_rab || ""
 );

 if (!hasilNomorRab || !hasilNomorRab.trim()) {
 event.target.value = "";

 setFormPengajuan((sebelumnya) => ({
 ...sebelumnya,
 file_rab: null,
 nomor_rab: "",
 }));

 setPesanError("Nomor RAB wajib diisi untuk Uang Operasional.");
 return;
 }

 setFormPengajuan((sebelumnya) => ({
 ...sebelumnya,
 file_rab: file,
 nomor_rab: hasilNomorRab.trim(),
 }));

 setPesanError("");
 return;
 }

 setFormPengajuan((sebelumnya) => ({
 ...sebelumnya,
 [field]: file,
 }));
 };

 const resetForm = () => {
 setFormPengajuan({
 ...formAwal,
 tanggal_pengajuan: new Date().toISOString().slice(0, 10),
 });
 setCariKaryawan("");
 setDropdownKaryawanTerbuka(false);
 setStdOtomatis(null);

 const inputStd = document.getElementById(
 "file_std"
 ) as HTMLInputElement | null;
 const inputRab = document.getElementById(
 "file_rab"
 ) as HTMLInputElement | null;

 if (inputStd) inputStd.value = "";
 if (inputRab) inputRab.value = "";
 };

 const simpanPengajuan = async (event: FormEvent<HTMLFormElement>) => {
 event.preventDefault();

 try {
 setPesanError("");
 setPesanSukses("");

 if (!apakahAdmin) {
 setPesanError("Hanya Admin yang dapat membuat pengajuan.");
 return;
 }

 if (!formPengajuan.id_pengguna) {
 setPesanError("Karyawan wajib dipilih.");
 return;
 }

 if (formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS") {
 if (!formPengajuan.tanggal_mulai || !formPengajuan.tanggal_selesai) {
 setPesanError("Tanggal mulai dan selesai perjalanan wajib diisi.");
 return;
 }
 if (formPengajuan.tanggal_selesai < formPengajuan.tanggal_mulai) {
 setPesanError("Tanggal selesai tidak boleh sebelum tanggal mulai.");
 return;
 }
 }

 if (
 formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS" &&
 !formPengajuan.file_std &&
 !stdOtomatis
 ) {
 setPesanError(
 "STD otomatis tidak ditemukan. Pilih karyawan/tanggal yang sesuai dengan Surat Tugas Dinas yang sudah disetujui, atau upload file STD secara manual.",
 );
 return;
 }

 if (!formPengajuan.file_rab) {
 setPesanError("File RAB wajib diupload.");
 return;
 }

 if (
 formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS" &&
 !formPengajuan.nomor_std.trim() &&
 !stdOtomatis
 ) {
 const hasilNomorStd = window.prompt("Masukkan Nomor STD:", "");

 if (!hasilNomorStd || !hasilNomorStd.trim()) {
 setPesanError("Nomor STD wajib diisi untuk Perjalanan Dinas.");
 return;
 }

 formPengajuan.nomor_std = hasilNomorStd.trim();
 }

 if (
 formPengajuan.jenis_pengajuan === "UANG_OPERASIONAL" &&
 !formPengajuan.nomor_rab.trim()
 ) {
 const hasilNomorRab = window.prompt("Masukkan Nomor RAB:", "");

 if (!hasilNomorRab || !hasilNomorRab.trim()) {
 setPesanError("Nomor RAB wajib diisi untuk Uang Operasional.");
 return;
 }

 formPengajuan.nomor_rab = hasilNomorRab.trim();
 }

 setSedangSimpan(true);

 const karyawanDipilih = daftarKaryawanAktif.find(
 (item) => String(item.id) === formPengajuan.id_pengguna
 );

 const formData = new FormData();

 formData.append("id_pengguna", formPengajuan.id_pengguna);
 formData.append("jenis_pengajuan", formPengajuan.jenis_pengajuan);
 formData.append("tanggal_pengajuan", formPengajuan.tanggal_pengajuan);
 if (formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS") {
 formData.append("tanggal_mulai", formPengajuan.tanggal_mulai);
 formData.append("tanggal_selesai", formPengajuan.tanggal_selesai);
 }
 formData.append("lokasi", formPengajuan.lokasi.trim());
 formData.append("keterangan", formPengajuan.keterangan.trim());

 if (formPengajuan.nomor_std.trim()) {
 formData.append("nomor_std", formPengajuan.nomor_std.trim());
 }

 if (formPengajuan.nomor_rab.trim()) {
 formData.append("nomor_rab", formPengajuan.nomor_rab.trim());
 }

 if (karyawanDipilih) {
 formData.append("nrp", karyawanDipilih.nrp || "");
 formData.append("nama_pengguna", karyawanDipilih.nama || "");
 }

 if (formPengajuan.file_std) {
 formData.append("file_std", formPengajuan.file_std);
 }

 formData.append("file_rab", formPengajuan.file_rab);

 const response = await fetch(`${apiUrl}/pengajuan`, {
 method: "POST",
 headers: headerAuth() as HeadersInit,
 body: formData,
 });

 const hasil = await response.json().catch(() => null);

 if (!response.ok) {
 throw new Error(
 hasil?.message ||
 "Pengajuan gagal disimpan. Periksa kembali data dan file."
 );
 }

 setPesanSukses(
 formPengajuan.jenis_pengajuan === "UANG_OPERASIONAL"
 ? "Pengajuan RAB Uang Operasional berhasil dibuat. Nomor RAB tersimpan."
 : `Pengajuan STD dan RAB berhasil dibuat${stdOtomatis ? " menggunakan STD otomatis" : ""}. Notifikasi WA dikirim ke FA jika token dan nomor WA sudah tersedia.`
 );

 resetForm();
 setTampilkanForm(false);
 await ambilData("refresh");
 } catch (error) {
 const pesan =
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat menyimpan pengajuan.";

 setPesanError(pesan);
 } finally {
 setSedangSimpan(false);
 }
 };

 const setujuiPengajuanFa = async (idPengajuan: number) => {
 const yakin = window.confirm(
 "Setujui pengajuan ini dan ubah status menjadi Menunggu Transfer?"
 );

 if (!yakin) return;

 try {
 setPesanError("");
 setPesanSukses("");
 setIdProses(idPengajuan);

 const response = await fetch(
 `${apiUrl}/pengajuan/${idPengajuan}/status`,
 {
 method: "PATCH",
 headers: headerJson(),
 body: JSON.stringify({
 status_pengajuan: "MENUNGGU_TRANSFER",
 catatan_admin:
 "Pengajuan disetujui oleh FA dan menunggu proses transfer.",
 }),
 }
 );

 const hasil = await response.json().catch(() => null);

 if (!response.ok) {
 throw new Error(hasil?.message || "Pengajuan gagal disetujui.");
 }

 setPesanSukses("Pengajuan disetujui. Status menjadi Menunggu Transfer.");
 await ambilData("refresh");
 } catch (error) {
 const pesan =
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat menyetujui pengajuan.";

 setPesanError(pesan);
 } finally {
 setIdProses(null);
 }
 };

 const bukaModalTolak = (pengajuan: DataPengajuan) => {
 setPesanError("");
 setPesanSukses("");
 setPengajuanDitolak(pengajuan);
 setAlasanPenolakan("");
 };

 const tutupModalTolak = () => {
 if (sedangTolak) return;

 setPengajuanDitolak(null);
 setAlasanPenolakan("");
 };

 const tolakPengajuanFa = async (event: FormEvent<HTMLFormElement>) => {
 event.preventDefault();

 if (!pengajuanDitolak) {
 setPesanError("Data pengajuan tidak ditemukan.");
 return;
 }

 if (!alasanPenolakan.trim()) {
 setPesanError("Alasan penolakan wajib diisi.");
 return;
 }

 try {
 setPesanError("");
 setPesanSukses("");
 setSedangTolak(true);

 const response = await fetch(
 `${apiUrl}/pengajuan/${pengajuanDitolak.id}/status`,
 {
 method: "PATCH",
 headers: headerJson(),
 body: JSON.stringify({
 status_pengajuan: "DITOLAK",
 catatan_admin: alasanPenolakan.trim(),
 }),
 }
 );

 const hasil = await response.json().catch(() => null);

 if (!response.ok) {
 throw new Error(hasil?.message || "Pengajuan gagal ditolak.");
 }

 setPesanSukses("Pengajuan berhasil ditolak.");
 setPengajuanDitolak(null);
 setAlasanPenolakan("");
 await ambilData("refresh");
 } catch (error) {
 const pesan =
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat menolak pengajuan.";

 setPesanError(pesan);
 } finally {
 setSedangTolak(false);
 }
 };

 const hapusPengajuan = async (idPengajuan: number) => {
 const yakin = window.confirm(
 "Yakin ingin menghapus pengajuan ini? File STD dan RAB juga akan dihapus."
 );

 if (!yakin) return;

 try {
 setPesanError("");
 setPesanSukses("");
 setIdProses(idPengajuan);

 const response = await fetch(`${apiUrl}/pengajuan/${idPengajuan}`, {
 method: "DELETE",
 headers: headerAuth() as HeadersInit,
 });

 const hasil = await response.json().catch(() => null);

 if (!response.ok) {
 throw new Error(hasil?.message || "Pengajuan gagal dihapus.");
 }

 setPesanSukses("Pengajuan berhasil dihapus.");
 await ambilData("refresh");
 } catch (error) {
 const pesan =
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat menghapus pengajuan.";

 setPesanError(pesan);
 } finally {
 setIdProses(null);
 }
 };

 const bukaModalBuktiTransfer = (pengajuan: DataPengajuan) => {
 setPesanError("");
 setPesanSukses("");
 setPengajuanDipilih(pengajuan);
 setFormBuktiTransfer({
 nominal_transfer: "",
 tanggal_transfer: new Date().toISOString().slice(0, 10),
 keterangan: pengajuan.keterangan || `Transfer pengajuan #${pengajuan.id}`,
 bukti_transfer: null,
 });

 setTimeout(() => {
 const inputBukti = document.getElementById(
 "bukti_transfer"
 ) as HTMLInputElement | null;

 if (inputBukti) inputBukti.value = "";
 }, 0);
 };

 const tutupModalBuktiTransfer = () => {
 if (sedangUploadBukti) return;

 setPengajuanDipilih(null);
 setFormBuktiTransfer(formBuktiTransferAwal);
 };

 const ubahFileBuktiTransfer = async (event: ChangeEvent<HTMLInputElement>) => {
 const fileDipilih = event.target.files?.[0] || null;

 const file =
 fileDipilih && fileDipilih.type.startsWith("image/")
 ? await compressImage(fileDipilih).catch(() => fileDipilih)
 : fileDipilih;

 setFormBuktiTransfer((sebelumnya) => ({
 ...sebelumnya,
 bukti_transfer: file,
 }));
 };

 const uploadBuktiTransfer = async (event: FormEvent<HTMLFormElement>) => {
 event.preventDefault();

 if (!pengajuanDipilih) {
 setPesanError("Data pengajuan tidak ditemukan.");
 return;
 }

 try {
 setPesanError("");
 setPesanSukses("");

 if (!apakahFa) {
 setPesanError("Hanya FA yang dapat upload bukti transfer.");
 return;
 }

 if (!formBuktiTransfer.nominal_transfer.trim()) {
 setPesanError("Nominal transfer wajib diisi.");
 return;
 }

 const nominal = normalisasiAngka(formBuktiTransfer.nominal_transfer);

 if (nominal <= 0) {
 setPesanError("Nominal transfer wajib lebih dari 0.");
 return;
 }

 if (!formBuktiTransfer.tanggal_transfer) {
 setPesanError("Tanggal transfer wajib diisi.");
 return;
 }

 if (!formBuktiTransfer.bukti_transfer) {
 setPesanError("Bukti transfer wajib diupload.");
 return;
 }

 setSedangUploadBukti(true);

 const formData = new FormData();

 formData.append("nominal_transfer", String(nominal));
 formData.append("tanggal_transfer", formBuktiTransfer.tanggal_transfer);
 formData.append("keterangan", formBuktiTransfer.keterangan.trim());
 formData.append("bukti_transfer", formBuktiTransfer.bukti_transfer);

 const response = await fetch(
 `${apiUrl}/pengajuan/${pengajuanDipilih.id}/upload-bukti-transfer`,
 {
 method: "POST",
 headers: headerAuth() as HeadersInit,
 body: formData,
 }
 );

 const hasil = await response.json().catch(() => null);

 if (!response.ok) {
 throw new Error(
 hasil?.message ||
 "Upload bukti transfer gagal. Periksa kembali data."
 );
 }

 setPesanSukses(
 "Bukti transfer berhasil diupload. Saldo otomatis masuk ke akun karyawan."
 );

 setPengajuanDipilih(null);
 setFormBuktiTransfer(formBuktiTransferAwal);
 await ambilData("refresh");
 } catch (error) {
 const pesan =
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat upload bukti transfer.";

 setPesanError(pesan);
 } finally {
 setSedangUploadBukti(false);
 }
 };

 const pengajuanDiurutkan = useMemo(() => {
  const arah = urutan.arah === "naik" ? 1 : -1;
  const nilai = (p: DataPengajuan): number | string => {
   if (urutan.kunci === "nama") return p.nama_pengguna.toLocaleLowerCase("id-ID");
   if (urutan.kunci === "nominal") return normalisasiAngka(p.nominal_transfer);
   if (urutan.kunci === "status") return URUTAN_STATUS[p.status_pengajuan] ?? 9;
   if (urutan.kunci === "periode") return new Date(p.tanggal_mulai || p.tanggal_pengajuan).getTime() || 0;
   return new Date(p.tanggal_pengajuan).getTime() || 0;
  };
  return [...daftarPengajuanTersaring].sort((a, b) => {
   const x = nilai(a);
   const y = nilai(b);
   return (x < y ? -1 : x > y ? 1 : 0) * arah || b.id - a.id;
  });
 }, [daftarPengajuanTersaring, urutan]);

 const halamanAktif = Math.min(halaman, Math.max(1, Math.ceil(pengajuanDiurutkan.length / perHalaman)));
 const pengajuanHalamanIni = pengajuanDiurutkan.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);

 const jumlahPerStatus = useMemo(() => {
  const hasil: Record<string, number> = { SEMUA: daftarPengajuan.length };
  daftarPengajuan.forEach((p) => {
   hasil[p.status_pengajuan] = (hasil[p.status_pengajuan] || 0) + 1;
  });
  return hasil;
 }, [daftarPengajuan]);

 const keteranganStatus = (p: DataPengajuan) => {
  switch (p.status_pengajuan) {
   case "DIAJUKAN":
    return apakahFa ? "Perlu direview" : "Menunggu review FA";
   case "DISETUJUI":
    return "Diteruskan ke FA";
   case "MENUNGGU_TRANSFER":
    return apakahFa ? "Upload bukti transfer" : "FA belum upload bukti";
   case "SELESAI":
    return `Ditransfer ${tanggalPendek(p.tanggal_transfer)}`;
   case "DITOLAK":
    return p.catatan_admin ? `Alasan: ${p.catatan_admin}` : "Ditolak FA";
   default:
    return "";
  }
 };

 const formatPeriode = (p: DataPengajuan) => {
  if (p.tanggal_mulai && p.tanggal_selesai) return rentangPendek(p.tanggal_mulai, p.tanggal_selesai);
  return tanggalPendek(p.tanggal_pengajuan);
 };

 const pilihStatus = (status: "SEMUA" | StatusPengajuan) => {
  setFilterStatus(status);
  setHalaman(1);
 };

 const tutupFormPengajuan = () => {
  if (sedangSimpan) return;
  setTampilkanForm(false);
 };

 const pesanDiLaci = tampilkanForm || pengajuanDipilih || pengajuanDitolak || pengajuanDetail;

 return (
  <div className={s.halaman}>
   <KepalaHalaman
    crumb={`Deklarasi Dinas / Pengajuan${namaLogin ? ` · ${namaLogin}` : ""}`}
    judul={apakahFa ? "Review Pengajuan & Transfer" : "Pengajuan STD & RAB"}
    sub={
     apakahFa
      ? "Review STD/RAB, setujui atau tolak, lalu upload bukti transfer jika disetujui."
      : "Buat pengajuan dana untuk karyawan. Notifikasi otomatis dikirim ke FA."
    }
    aksi={
     <>
      <button
       type="button"
       className={s.tombolSekunder}
       onClick={() => ambilData("refresh")}
       disabled={sedangRefresh}
       aria-label="Muat ulang data"
       title="Muat ulang"
      >
       <RefreshCw className={sedangRefresh ? s.putar : undefined} aria-hidden="true" />
      </button>
      {apakahAdmin && (
       <button
        type="button"
        className={s.tombol}
        onClick={() => {
         setPesanError("");
         setTampilkanForm(true);
        }}
       >
        <Plus aria-hidden="true" />
        Buat Pengajuan
       </button>
      )}
     </>
    }
   />

   {pesanError && !pesanDiLaci && (
    <Pesan jenis="galat" onTutup={() => setPesanError("")}>
     {pesanError}
    </Pesan>
   )}
   {pesanSukses && (
    <Pesan jenis="sukses" onTutup={() => setPesanSukses("")}>
     {pesanSukses}
    </Pesan>
   )}

   <div className={s.barisKpi}>
    <KartuKpi label="Total pengajuan" nilai={totalPengajuan} ket="Semua periode" ikon={<ClipboardList />} nada="abu" />
    <KartuKpi
     label={apakahFa ? "Perlu direview" : "Menunggu review FA"}
     nilai={totalDiajukan}
     ket="Status diajukan"
     ikon={<Send />}
     nada="kuning"
     tautan="Lihat"
     onClick={() => pilihStatus("DIAJUKAN")}
    />
    <KartuKpi
     label="Menunggu transfer"
     nilai={totalMenungguTransfer}
     ket={apakahFa ? "Upload bukti transfer" : "Menunggu FA"}
     ikon={<WalletCards />}
     nada="ungu"
     tautan="Lihat"
     onClick={() => pilihStatus("MENUNGGU_TRANSFER")}
    />
    <KartuKpi
     label="Selesai"
     nilai={totalSelesai}
     ket="Saldo masuk ke karyawan"
     ikon={<CheckCircle2 />}
     nada="hijau"
     tautan="Lihat"
     onClick={() => pilihStatus("SELESAI")}
    />
   </div>

   <div className={s.tabs} role="tablist" aria-label="Status pengajuan">
    {(["SEMUA", "DIAJUKAN", "DISETUJUI", "MENUNGGU_TRANSFER", "SELESAI", "DITOLAK"] as const).map((status) => (
     <button
      key={status}
      type="button"
      role="tab"
      aria-selected={filterStatus === status}
      className={filterStatus === status ? s.tabAktif : s.tab}
      onClick={() => pilihStatus(status)}
     >
      {status === "SEMUA" ? "Semua" : formatStatus(status)}
      <span className={s.tabJumlah}>{jumlahPerStatus[status] || 0}</span>
     </button>
    ))}
   </div>

   <div className={s.barisFilter}>
    <label className={s.cari}>
     <Search aria-hidden="true" />
     <span className="sr-only">Cari pengajuan</span>
     <input
      type="search"
      value={kataKunci}
      onChange={(event) => { setKataKunci(event.target.value); setHalaman(1); }}
      placeholder="Cari nama, NRP, lokasi, atau keterangan"
     />
    </label>
    <label>
     <span className="sr-only">Jenis</span>
     <select
      className={s.pilih}
      value={filterJenis}
      onChange={(event) => { setFilterJenis(event.target.value as "SEMUA" | JenisPengajuan); setHalaman(1); }}
     >
      <option value="SEMUA">Semua jenis</option>
      <option value="PERJALANAN_DINAS">Perjalanan Dinas</option>
      <option value="UANG_OPERASIONAL">Uang Operasional</option>
     </select>
    </label>
    <label>
     <span className="sr-only">Bulan</span>
     <select className={s.pilih} value={filterBulan} onChange={(event) => { setFilterBulan(event.target.value); setHalaman(1); }}>
      <option value="">Semua bulan</option>
      {Array.from({ length: 12 }, (_, index) => (
       <option key={index + 1} value={index + 1}>
        {new Intl.DateTimeFormat("id-ID", { month: "long" }).format(new Date(2026, index, 1))}
       </option>
      ))}
     </select>
    </label>
    <label>
     <span className="sr-only">Tahun</span>
     <select className={s.pilih} value={filterTahun} onChange={(event) => { setFilterTahun(event.target.value); setHalaman(1); }}>
      <option value="">Semua tahun</option>
      {tahunTersedia.map((tahun) => (
       <option key={tahun} value={tahun}>
        {tahun}
       </option>
      ))}
     </select>
    </label>
   </div>

   <Panel>
    {sedangMemuat ? (
     <div className={s.kosong}>
      <Loader2 className={s.putar} aria-hidden="true" />
      Memuat data pengajuan...
     </div>
    ) : pengajuanDiurutkan.length === 0 ? (
     <div className={s.kosong}>
      <FileText aria-hidden="true" />
      {daftarPengajuan.length === 0 ? "Belum ada data pengajuan." : "Tidak ada pengajuan yang cocok dengan filter."}
     </div>
    ) : (
     <>
      <div className={s.tabelBungkus}>
       <table className={`${s.tabel} ${s.tabelKartu}`}>
        <thead>
         <tr>
          <KepalaUrut label="Karyawan" kunci="nama" urutan={urutan} onUrut={setUrutan} />
          <th>Pengajuan</th>
          <KepalaUrut label="Periode / tanggal" kunci="periode" urutan={urutan} onUrut={setUrutan} />
          <th>Dokumen</th>
          <KepalaUrut label="Nominal" kunci="nominal" urutan={urutan} onUrut={setUrutan} />
          <KepalaUrut label="Status" kunci="status" urutan={urutan} onUrut={setUrutan} />
          <th className={s.kananSel}>Aksi</th>
         </tr>
        </thead>
        <tbody>
         {pengajuanHalamanIni.map((pengajuan) => {
          const sibuk = idProses === pengajuan.id;
          return (
           <tr key={pengajuan.id}>
            <td className={s.selPenuh}>
             <div className={s.identitas}>
              <span className={s.avatar}>{inisial(pengajuan.nama_pengguna)}</span>
              <div className={s.duaBaris}>
               <strong>{pengajuan.nama_pengguna}</strong>
               <span className={s.kecil}>NRP {pengajuan.nrp || "-"}</span>
              </div>
             </div>
            </td>
            <td data-label="Pengajuan">
             <div className={s.duaBaris}>
              <strong>{formatJenis(pengajuan.jenis_pengajuan)}</strong>
              <span className={s.kecil}>
               {[pengajuan.lokasi, pengajuan.nomor_std || pengajuan.nomor_rab].filter(Boolean).join(" · ") || "-"}
              </span>
             </div>
            </td>
            <td data-label="Periode" className={s.tidakPutus}>
             {formatPeriode(pengajuan)}
            </td>
            <td data-label="Dokumen">
             <div className={s.aksiSel} style={{ justifyContent: "flex-start" }}>
              {pengajuan.path_file_std && (
               <button type="button" className={s.chipFile} onClick={() => bukaFile(pengajuan.path_file_std)} title={ambilNamaFile(pengajuan.path_file_std)}>
                <FileText aria-hidden="true" />
                STD
               </button>
              )}
              {pengajuan.path_file_rab && (
               <button type="button" className={s.chipFile} onClick={() => bukaFile(pengajuan.path_file_rab)} title={ambilNamaFile(pengajuan.path_file_rab)}>
                <FileText aria-hidden="true" />
                RAB
               </button>
              )}
              {pengajuan.path_file_bukti_transfer && (
               <button
                type="button"
                className={s.chipFile}
                onClick={() => bukaFile(pengajuan.path_file_bukti_transfer)}
                title={ambilNamaFile(pengajuan.path_file_bukti_transfer)}
               >
                <WalletCards aria-hidden="true" />
                Bukti
               </button>
              )}
             </div>
            </td>
            <td data-label="Nominal" className={s.tidakPutus}>
             {normalisasiAngka(pengajuan.nominal_transfer) > 0 ? (
              <strong>{formatRupiah(pengajuan.nominal_transfer)}</strong>
             ) : (
              <span className={s.kecil}>Diisi FA saat transfer</span>
             )}
            </td>
            <td data-label="Status">
             <div className={s.duaBaris} style={{ alignItems: "flex-start", maxWidth: 220 }}>
              <Badge nada={NADA_STATUS[pengajuan.status_pengajuan] || "abu"}>{formatStatus(pengajuan.status_pengajuan)}</Badge>
              <span className={s.kecil}>{keteranganStatus(pengajuan)}</span>
             </div>
            </td>
            <td className={s.selPenuh}>
             <div className={s.aksiSel}>
              {apakahFa && pengajuan.status_pengajuan === "DIAJUKAN" && (
               <>
                <button
                 type="button"
                 className={`${s.tombol} ${s.tombolKecil}`}
                 style={{ background: "#2f6b45" }}
                 disabled={sibuk}
                 onClick={() => setujuiPengajuanFa(pengajuan.id)}
                >
                 {sibuk ? <Loader2 className={s.putar} aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
                 Setuju
                </button>
                <button
                 type="button"
                 className={`${s.tombolBahaya} ${s.tombolKecil}`}
                 disabled={sibuk}
                 onClick={() => bukaModalTolak(pengajuan)}
                >
                 <XCircle aria-hidden="true" />
                 Tolak
                </button>
               </>
              )}
              {apakahFa && pengajuan.status_pengajuan === "MENUNGGU_TRANSFER" && (
               <button
                type="button"
                className={`${s.tombol} ${s.tombolKecil}`}
                style={{ background: "#4b2a86" }}
                onClick={() => bukaModalBuktiTransfer(pengajuan)}
               >
                <UploadCloud aria-hidden="true" />
                Upload bukti
               </button>
              )}
              <button
               type="button"
               className={s.tombolIkon}
               onClick={() => setPengajuanDetail(pengajuan)}
               aria-label={`Detail pengajuan ${pengajuan.nama_pengguna}`}
               title="Detail"
              >
               <Eye aria-hidden="true" />
              </button>
              {apakahAdmin &&
               pengajuan.status_pengajuan !== "MENUNGGU_TRANSFER" &&
               pengajuan.status_pengajuan !== "SELESAI" && (
                <button
                 type="button"
                 className={s.tombolIkonBahaya}
                 disabled={sibuk}
                 onClick={() => hapusPengajuan(pengajuan.id)}
                 aria-label={`Hapus pengajuan ${pengajuan.nama_pengguna}`}
                 title="Hapus"
                >
                 {sibuk ? <Loader2 className={s.putar} aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                </button>
               )}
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
       total={pengajuanDiurutkan.length}
       perHalaman={perHalaman}
       satuan="pengajuan"
       onHalaman={setHalaman}
       onPerHalaman={setPerHalaman}
      />
     </>
    )}
   </Panel>

   {/* ---------- Laci: buat pengajuan ---------- */}
   <Laci
    terbuka={apakahAdmin && tampilkanForm}
    judul="Buat pengajuan"
    sub={
     <>
      Kolom bertanda <span className={s.wajib}>*</span> wajib diisi
     </>
    }
    onTutup={tutupFormPengajuan}
    kunci={sedangSimpan}
    kaki={
     <>
      <button type="button" className={s.tombolSekunder} onClick={tutupFormPengajuan} disabled={sedangSimpan}>
       Batal
      </button>
      <button type="submit" form="form-pengajuan" className={s.tombol} disabled={sedangSimpan} style={{ flex: 2 }}>
       {sedangSimpan ? <Loader2 className={s.putar} aria-hidden="true" /> : <Send aria-hidden="true" />}
       Simpan &amp; kirim ke FA
      </button>
     </>
    }
   >
    <form id="form-pengajuan" onSubmit={simpanPengajuan} style={{ display: "contents" }}>
     {pesanError && <Pesan jenis="galat">{pesanError}</Pesan>}

     <span className={s.medanLabel} style={{ color: "#4b5b72", letterSpacing: 0.6 }}>1 · DATA DINAS</span>

     <Medan
      label="Karyawan"
      wajib
      htmlFor="cari-karyawan-pengajuan"
      bantuan={karyawanTerpilih && !dropdownKaryawanTerbuka ? `Terpilih: ${karyawanTerpilih.nama} / NRP ${karyawanTerpilih.nrp || "-"}` : undefined}
     >
      <div style={{ position: "relative" }}>
       <label className={s.cari} style={{ width: "100%" }}>
        <Search aria-hidden="true" />
        <input
         id="cari-karyawan-pengajuan"
         type="search"
         value={cariKaryawan}
         onFocus={() => setDropdownKaryawanTerbuka(true)}
         onChange={(event) => {
          setCariKaryawan(event.target.value);
          setDropdownKaryawanTerbuka(true);
          setFormPengajuan((sebelumnya) => ({ ...sebelumnya, id_pengguna: "" }));
         }}
         placeholder="Ketik nama atau NRP karyawan"
         autoComplete="off"
         aria-expanded={dropdownKaryawanTerbuka}
         aria-controls="hasil-cari-karyawan-pengajuan"
        />
       </label>
       {dropdownKaryawanTerbuka && (
        <div id="hasil-cari-karyawan-pengajuan" className={s.dropdownCari}>
         {hasilCariKaryawan.length ? (
          hasilCariKaryawan.map((pengguna) => (
           <button
            key={pengguna.id}
            type="button"
            className={s.dropdownItem}
            onClick={() => {
             ubahForm("id_pengguna", String(pengguna.id));
             setCariKaryawan(`${pengguna.nama} / ${pengguna.nrp}`);
             setDropdownKaryawanTerbuka(false);
            }}
           >
            <strong>{pengguna.nama}</strong>
            <span className={s.kecil}>NRP {pengguna.nrp || "-"}</span>
           </button>
          ))
         ) : (
          <p className={s.kecil} style={{ padding: "10px 12px", margin: 0 }}>
           Karyawan dengan nama atau NRP tersebut tidak ditemukan.
          </p>
         )}
        </div>
       )}
      </div>
     </Medan>

     <div className={s.duaKolom}>
      <Medan label="Jenis" wajib htmlFor="jenis-pengajuan">
       <select
        id="jenis-pengajuan"
        className={s.masukan}
        value={formPengajuan.jenis_pengajuan}
        onChange={(event) => ubahForm("jenis_pengajuan", event.target.value as JenisPengajuan)}
       >
        <option value="PERJALANAN_DINAS">Perjalanan Dinas</option>
        <option value="UANG_OPERASIONAL">Uang Operasional</option>
       </select>
      </Medan>
      <Medan label="Tanggal pengajuan" htmlFor="tanggal-pengajuan">
       <input
        id="tanggal-pengajuan"
        type="date"
        className={s.masukan}
        value={formPengajuan.tanggal_pengajuan}
        onChange={(event) => ubahForm("tanggal_pengajuan", event.target.value)}
       />
      </Medan>
     </div>

     {formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS" && (
      <div className={s.duaKolom}>
       <Medan label="Mulai dinas" wajib htmlFor="tanggal-mulai">
        <input
         id="tanggal-mulai"
         type="date"
         required
         className={s.masukan}
         value={formPengajuan.tanggal_mulai}
         onChange={(event) => ubahForm("tanggal_mulai", event.target.value)}
        />
       </Medan>
       <Medan label="Selesai dinas" wajib htmlFor="tanggal-selesai">
        <input
         id="tanggal-selesai"
         type="date"
         required
         min={formPengajuan.tanggal_mulai || undefined}
         className={s.masukan}
         value={formPengajuan.tanggal_selesai}
         onChange={(event) => ubahForm("tanggal_selesai", event.target.value)}
        />
       </Medan>
      </div>
     )}

     <Medan label="Lokasi" htmlFor="lokasi-pengajuan">
      <input
       id="lokasi-pengajuan"
       className={s.masukan}
       value={formPengajuan.lokasi}
       onChange={(event) => ubahForm("lokasi", event.target.value)}
       placeholder="Contoh: Site Adaro"
      />
     </Medan>
     <Medan label="Keterangan" htmlFor="keterangan-pengajuan">
      <input
       id="keterangan-pengajuan"
       className={s.masukan}
       value={formPengajuan.keterangan}
       onChange={(event) => ubahForm("keterangan", event.target.value)}
       placeholder="Contoh: Perjalanan dinas audit site"
      />
     </Medan>

     <span className={s.medanLabel} style={{ color: "#4b5b72", letterSpacing: 0.6, marginTop: 6 }}>2 · DOKUMEN</span>

     <Medan
      label="File STD"
      wajib={formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS" && !stdOtomatis}
      bantuan={
       sedangCariStd
        ? "Mencari STD yang sesuai..."
        : formPengajuan.file_std
         ? `Dipilih: ${formPengajuan.file_std.name}`
         : stdOtomatis
          ? "Unggah manual hanya jika ingin mengganti STD otomatis."
          : formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS"
           ? formPengajuan.id_pengguna
             ? "Belum ada STD disetujui untuk karyawan & tanggal ini. Silakan unggah manual."
             : "Pilih karyawan & tanggal agar STD dicari otomatis."
           : "Tidak wajib untuk Uang Operasional."
      }
     >
      {stdOtomatis && !formPengajuan.file_std && (
       <div className={s.kotakInfo} style={{ background: "#d3e6da", color: "#1d5e3a" }}>
        <CheckCircle2 aria-hidden="true" />
        <span style={{ flex: 1 }}>
         STD otomatis dari Surat Tugas yang disetujui
         <br />
         <span style={{ fontWeight: 600 }}>
          {stdOtomatis.nomor} · {stdOtomatis.nama_file_std}
         </span>
        </span>
        <button type="button" className={s.chipFile} onClick={() => bukaFile(stdOtomatis.path_file_std)}>
         Lihat
        </button>
       </div>
      )}
      <label className={s.unggah}>
       <UploadCloud aria-hidden="true" />
       {formPengajuan.file_std ? formPengajuan.file_std.name : stdOtomatis ? "Ganti file STD (opsional)" : "Pilih file STD"}
       <input
        id="file_std"
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.doc,.docx,.xls,.xlsx"
        onChange={(event) => ubahFile(event, "file_std")}
       />
      </label>
     </Medan>

     {formPengajuan.jenis_pengajuan === "PERJALANAN_DINAS" && !stdOtomatis && (
      <Medan label="Nomor STD" wajib htmlFor="nomor-std">
       <input
        id="nomor-std"
        className={s.masukan}
        value={formPengajuan.nomor_std}
        onChange={(event) => ubahForm("nomor_std", event.target.value)}
        placeholder="Nomor Surat Tugas Dinas"
       />
      </Medan>
     )}

     <Medan
      label="File RAB"
      wajib
      bantuan={formPengajuan.file_rab ? `Dipilih: ${formPengajuan.file_rab.name}` : "PDF, gambar, Word, atau Excel."}
     >
      <label className={s.unggah}>
       <UploadCloud aria-hidden="true" />
       {formPengajuan.file_rab ? formPengajuan.file_rab.name : "Pilih file RAB"}
       <input
        id="file_rab"
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.doc,.docx,.xls,.xlsx"
        onChange={(event) => ubahFile(event, "file_rab")}
       />
      </label>
     </Medan>

     {formPengajuan.jenis_pengajuan === "UANG_OPERASIONAL" && (
      <Medan label="Nomor RAB" wajib htmlFor="nomor-rab">
       <input
        id="nomor-rab"
        className={s.masukan}
        value={formPengajuan.nomor_rab}
        onChange={(event) => ubahForm("nomor_rab", event.target.value)}
        placeholder="Nomor RAB"
       />
      </Medan>
     )}

     <button type="button" className={`${s.tombolSekunder} ${s.tombolKecil}`} onClick={resetForm} disabled={sedangSimpan} style={{ alignSelf: "flex-start" }}>
      Kosongkan form
     </button>
    </form>
   </Laci>

   {/* ---------- Laci: detail pengajuan ---------- */}
   <Laci
    terbuka={Boolean(pengajuanDetail)}
    judul="Detail pengajuan"
    sub={pengajuanDetail ? `#${pengajuanDetail.id} · ${pengajuanDetail.nama_pengguna} / NRP ${pengajuanDetail.nrp || "-"}` : undefined}
    onTutup={tutupDetail}
    kaki={
     <button type="button" className={s.tombolSekunder} onClick={tutupDetail}>
      Tutup
     </button>
    }
   >
    {pengajuanDetail && (
     <>
      <div>
       <Badge nada={NADA_STATUS[pengajuanDetail.status_pengajuan] || "abu"}>{formatStatus(pengajuanDetail.status_pengajuan)}</Badge>
      </div>
      {[
       ["Jenis", formatJenis(pengajuanDetail.jenis_pengajuan)],
       ["Tanggal pengajuan", formatTanggal(pengajuanDetail.tanggal_pengajuan)],
       ["Periode dinas", pengajuanDetail.tanggal_mulai ? formatPeriode(pengajuanDetail) : "-"],
       ["Lokasi", pengajuanDetail.lokasi || "-"],
       ["Keterangan", pengajuanDetail.keterangan || "-"],
       ["Nomor STD", pengajuanDetail.nomor_std || "-"],
       ["Nomor RAB", pengajuanDetail.nomor_rab || "-"],
       ...(pengajuanDetail.status_pengajuan === "SELESAI"
        ? [
           ["Nominal transfer", formatRupiah(pengajuanDetail.nominal_transfer)],
           ["Tanggal transfer", formatTanggal(pengajuanDetail.tanggal_transfer)],
          ]
        : []),
      ].map(([label, nilai]) => (
       <div key={label} className={s.duaBaris}>
        <span className={s.kecil}>{label}</span>
        <strong style={{ fontSize: 14 }}>{nilai}</strong>
       </div>
      ))}
      {pengajuanDetail.status_pengajuan === "DITOLAK" && (
       <div className={s.kotakInfo} style={{ background: "#f1dcd9", color: "#7a1d16" }}>
        <XCircle aria-hidden="true" />
        <span>Alasan ditolak: {pengajuanDetail.catatan_admin || "-"}</span>
       </div>
      )}
      <div className={s.aksiSel} style={{ justifyContent: "flex-start" }}>
       {pengajuanDetail.path_file_std && (
        <button type="button" className={s.tombolSekunder} onClick={() => bukaFile(pengajuanDetail.path_file_std)}>
         <FileText aria-hidden="true" />
         File STD
        </button>
       )}
       {pengajuanDetail.path_file_rab && (
        <button type="button" className={s.tombolSekunder} onClick={() => bukaFile(pengajuanDetail.path_file_rab)}>
         <FileText aria-hidden="true" />
         File RAB
        </button>
       )}
       {pengajuanDetail.path_file_bukti_transfer && (
        <button type="button" className={s.tombolSekunder} onClick={() => bukaFile(pengajuanDetail.path_file_bukti_transfer)}>
         <WalletCards aria-hidden="true" />
         Bukti transfer
        </button>
       )}
      </div>
     </>
    )}
   </Laci>

   {/* ---------- Laci: upload bukti transfer (FA) ---------- */}
   <Laci
    terbuka={Boolean(pengajuanDipilih)}
    judul="Upload bukti transfer"
    sub={pengajuanDipilih ? `#${pengajuanDipilih.id} · ${pengajuanDipilih.nama_pengguna} / NRP ${pengajuanDipilih.nrp || "-"}` : undefined}
    onTutup={tutupModalBuktiTransfer}
    kunci={sedangUploadBukti}
    kaki={
     <>
      <button type="button" className={s.tombolSekunder} onClick={tutupModalBuktiTransfer} disabled={sedangUploadBukti}>
       Batal
      </button>
      <button type="submit" form="form-bukti-transfer" className={s.tombol} disabled={sedangUploadBukti} style={{ flex: 2 }}>
       {sedangUploadBukti ? <Loader2 className={s.putar} aria-hidden="true" /> : <UploadCloud aria-hidden="true" />}
       Simpan bukti transfer
      </button>
     </>
    }
   >
    <form id="form-bukti-transfer" onSubmit={uploadBuktiTransfer} style={{ display: "contents" }}>
     {pesanError && <Pesan jenis="galat">{pesanError}</Pesan>}
     <Medan label="Nominal transfer" wajib htmlFor="nominal-transfer" bantuan={`Terbaca: ${formatRupiah(formBuktiTransfer.nominal_transfer)}`}>
      <input
       id="nominal-transfer"
       inputMode="numeric"
       className={s.masukan}
       value={formBuktiTransfer.nominal_transfer}
       onChange={(event) => setFormBuktiTransfer((sebelumnya) => ({ ...sebelumnya, nominal_transfer: event.target.value }))}
       placeholder="Contoh: 3000000"
      />
     </Medan>
     <Medan label="Tanggal transfer" wajib htmlFor="tanggal-transfer">
      <input
       id="tanggal-transfer"
       type="date"
       className={s.masukan}
       value={formBuktiTransfer.tanggal_transfer}
       onChange={(event) => setFormBuktiTransfer((sebelumnya) => ({ ...sebelumnya, tanggal_transfer: event.target.value }))}
      />
     </Medan>
     <Medan label="Keterangan transfer" htmlFor="keterangan-transfer">
      <input
       id="keterangan-transfer"
       className={s.masukan}
       value={formBuktiTransfer.keterangan}
       onChange={(event) => setFormBuktiTransfer((sebelumnya) => ({ ...sebelumnya, keterangan: event.target.value }))}
       placeholder="Contoh: Transfer saldo perjalanan dinas"
      />
     </Medan>
     <Medan label="File bukti transfer" wajib>
      <label className={s.unggah}>
       <UploadCloud aria-hidden="true" />
       {formBuktiTransfer.bukti_transfer ? formBuktiTransfer.bukti_transfer.name : "Pilih file bukti transfer"}
       <input id="bukti_transfer" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.doc,.docx,.xls,.xlsx" onChange={ubahFileBuktiTransfer} />
      </label>
     </Medan>
    </form>
   </Laci>

   {/* ---------- Laci: tolak pengajuan (FA) ---------- */}
   <Laci
    terbuka={Boolean(pengajuanDitolak)}
    judul="Tolak pengajuan"
    sub={pengajuanDitolak ? `#${pengajuanDitolak.id} · ${pengajuanDitolak.nama_pengguna} / NRP ${pengajuanDitolak.nrp || "-"}` : undefined}
    onTutup={tutupModalTolak}
    kunci={sedangTolak}
    kaki={
     <>
      <button type="button" className={s.tombolSekunder} onClick={tutupModalTolak} disabled={sedangTolak}>
       Batal
      </button>
      <button type="submit" form="form-tolak-pengajuan" className={s.tombolBahaya} disabled={sedangTolak} style={{ flex: 2 }}>
       {sedangTolak ? <Loader2 className={s.putar} aria-hidden="true" /> : <XCircle aria-hidden="true" />}
       Tolak pengajuan
      </button>
     </>
    }
   >
    <form id="form-tolak-pengajuan" onSubmit={tolakPengajuanFa} style={{ display: "contents" }}>
     {pesanError && <Pesan jenis="galat">{pesanError}</Pesan>}
     <Medan label="Alasan penolakan" wajib htmlFor="alasan-tolak" bantuan="Alasan ini terlihat oleh Admin HC.">
      <textarea
       id="alasan-tolak"
       rows={5}
       className={s.masukan}
       value={alasanPenolakan}
       onChange={(event) => setAlasanPenolakan(event.target.value)}
       placeholder="Contoh: File RAB belum sesuai nominal atau dokumen STD belum lengkap."
      />
     </Medan>
    </form>
   </Laci>
  </div>
 );
}

/* <--- end ---> */
