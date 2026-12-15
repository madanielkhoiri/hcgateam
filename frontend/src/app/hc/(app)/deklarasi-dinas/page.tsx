"use client";
import {
 ArrowRight,
 Camera,
 CheckCircle2,
 ChevronRight,
 Download,
 FileText,
 History,
 LogOut,
 ReceiptText,
 RefreshCw,
 RotateCcw,
 Send,
 ShieldCheck,
 UploadCloud,
 Video,
 Wallet,
 X,
 Image as IkonGaleri,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { compressImage } from "@/lib/compress-image";
import { siapkanFoto } from "@/lib/heic-upload";
import { AntreanPersetujuanDeklarasi } from "@/components/deklarasi-ui/antrean-persetujuan";
import { JendelaWebcam, PemilihFotoNota } from "@/components/deklarasi-ui/pemilih-foto-nota";
import { urlFileApi } from "@/lib/uploads-url";
import { formatTanggal as formatTanggalStandar } from "@/lib/format-tanggal";
import { Badge, KartuKpi, Panel, WARNA_NADA, rentangPendek, tanggalPendek, type Nada } from "@/components/deklarasi-ui/admin-ui";
/* <--- dashboard karyawan upload nota + revisi nota + bukti pengembalian saldo ---> */
type DataPenggunaTersimpan = {
 id: number;
 nrp: string;
 nama: string;
 email: string | null;
 nomor_telepon: string | null;
 jabatan?: string | null;
 role: "SUPER_ADMIN" | "ADMIN" | "SECTION_HEAD" | "FA" | "KARYAWAN";
 aktif?: boolean;
 kode_tiket?: string | null;
};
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
 status: "DRAFT" | "DIAJUKAN" | "DIVERIFIKASI" | "MENUNGGU_GL" | "MENUNGGU_SH" | "MENUNGGU_PJO" | "MENUNGGU_FA" | "DISETUJUI" | "DITOLAK";
 dibuat_pada: string;
 diperbarui_pada: string;
};
type StatusSaldo =
 | "AKTIF"
 | "PAS"
 | "ADA_SISA"
 | "MELEBIHI_NOMINAL"
 | "MENUNGGU_PENGEMBALIAN"
 | "SELESAI";
type StatusBuktiPengembalian =
 | "BELUM_UPLOAD"
 | "DIAJUKAN"
 | "DISETUJUI"
 | "DITOLAK";
type KategoriNota =
 | "MAKAN"
 | "AKOMODASI"
 | "TRANSPORTASI"
 | "LAUNDRY"
 | "DANA_OPERASIONAL_W1"
 | "DANA_OPERASIONAL_W2"
 | "DANA_OPERASIONAL_BOD"
 | "DANA_OPERASIONAL_BYD"
 | "DANA_OPERASIONAL_KHUSUS";
type DataSaldo = {
 id: number;
 id_pengguna: number;
 nrp: string;
 nama_pengguna: string;
 lokasi: string | null;
 jenis_saldo: "PERJALANAN_DINAS" | "UANG_OPERASIONAL";
 nominal_transfer: string | number;
 total_penggunaan: string | number;
 sisa_saldo: string | number;
 nominal_pengembalian?: string | number | null;
 tanggal_transfer: string;
 tanggal_mulai?: string | null;
 tanggal_selesai?: string | null;
 keterangan: string | null;
 status_saldo: StatusSaldo;
 nama_file_bukti_pengembalian?: string | null;
 path_file_bukti_pengembalian?: string | null;
 status_bukti_pengembalian?: StatusBuktiPengembalian;
 alasan_bukti_pengembalian_ditolak?: string | null;
 tanggal_upload_bukti_pengembalian?: string | null;
 tanggal_verifikasi_pengembalian?: string | null;
 id_deklarasi_aktif?: number;
 kode_deklarasi_aktif?: string;
 status_deklarasi_aktif?:
 | "DRAFT"
 | "DIAJUKAN"
 | "DIVERIFIKASI"
 | "MENUNGGU_GL"
 | "MENUNGGU_SH"
 | "MENUNGGU_PJO"
 | "MENUNGGU_FA"
 | "DISETUJUI"
 | "DITOLAK";
 rincian_saldo?: {
  makan: string | number;
  transportasi: string | number;
  laundry: string | number;
  frekuensi_makan: number;
  rute_transportasi: string | null;
  durasi_hari: number;
  laundry_berlaku: boolean;
 };
};
type DataNota = {
 id: number;
 id_deklarasi: number;
 kategori_nota: KategoriNota | null;
 nama_file: string;
 path_file: string;
 hasil_ocr_text: string | null;
 nominal_ocr: string | number;
 nominal_final: string | number;
 apakah_dikoreksi: boolean;
 alasan_koreksi: string | null;
 barang_jasa?: string | null;
 pic_settlement?: string | null;
 keterangan_settlement?: string | null;
 status_verifikasi: "BELUM_OCR" | "OCR_SELESAI" | "DIVERIFIKASI" | "DITOLAK";
 dibuat_pada: string;
 diperbarui_pada: string;
};
type PilihanKategoriNota = {
 value: KategoriNota;
 label: string;
 deskripsi: string;
};
const daftarKategoriPerjalananDinas: PilihanKategoriNota[] = [
 {
 value: "MAKAN",
 label: "Makan",
 deskripsi: "Kategori biaya makan perjalanan dinas.",
 },
 {
 value: "TRANSPORTASI",
 label: "Transport",
 deskripsi: "Tiket, BBM, taksi, ojek, parkir, dan perjalanan.",
 },
 {
 value: "LAUNDRY",
 label: "Laundry",
 deskripsi: "Cuci pakaian selama perjalanan dinas.",
 },
];
const daftarKategoriDanaOperasional: PilihanKategoriNota[] = [
 {
 value: "DANA_OPERASIONAL_W1",
 label: "Dana Operasional W1",
 deskripsi: "Kategori dana operasional W1.",
 },
 {
 value: "DANA_OPERASIONAL_W2",
 label: "Dana Operasional W2",
 deskripsi: "Kategori dana operasional W2.",
 },
 {
 value: "DANA_OPERASIONAL_BOD",
 label: "Dana Operasional BOD",
 deskripsi: "Kategori dana operasional BOD.",
 },
 {
 value: "DANA_OPERASIONAL_BYD",
 label: "Dana Operasional BYD",
 deskripsi: "Kategori dana operasional BYD.",
 },
 {
 value: "DANA_OPERASIONAL_KHUSUS",
 label: "Dana Operasional Khusus",
 deskripsi: "Kategori dana operasional khusus.",
 },
];


function statusNotaNormal(nota: any) {
 return String(
 nota?.status_verifikasi ||
 nota?.status_ocr ||
 nota?.status ||
 ""
 ).toUpperCase();
}

function notaBenarBenarDitolak(nota: any) {
 return statusNotaNormal(nota) === "DITOLAK";
}

function notaBelumOcr(nota: any) {
 const status = statusNotaNormal(nota);

 return (
 status === "BELUM_OCR" ||
 status === "GAGAL_OCR" ||
 status === "OCR_GAGAL" ||
 Number(nota?.nominal_final || nota?.nominal_ocr || nota?.nominal || 0) <= 0
 );
}

function daftarNotaPerluRevisiAtauOcr(saldo: any, daftarNotaPerDeklarasi: Record<number, any[]>) {
 const daftar =
 saldo?.nota ||
 daftarNotaPerDeklarasi?.[Number(saldo?.id_deklarasi_aktif)] ||
 [];

 return daftar.filter((nota: any) => notaBenarBenarDitolak(nota) || notaBelumOcr(nota));
}

function jumlahNotaDitolakAsli(daftarSaldo: any[], daftarNotaPerDeklarasi: Record<number, any[]>) {
 return daftarSaldo.reduce((total, saldo) => {
 const daftar =
 saldo?.nota ||
 daftarNotaPerDeklarasi?.[Number(saldo?.id_deklarasi_aktif)] ||
 [];

 return total + daftar.filter((nota: any) => notaBenarBenarDitolak(nota)).length;
 }, 0);
}

function jumlahNotaBelumOcrAsli(daftarSaldo: any[], daftarNotaPerDeklarasi: Record<number, any[]>) {
 return daftarSaldo.reduce((total, saldo) => {
 const daftar =
 saldo?.nota ||
 daftarNotaPerDeklarasi?.[Number(saldo?.id_deklarasi_aktif)] ||
 [];

 return total + daftar.filter((nota: any) => notaBelumOcr(nota)).length;
 }, 0);
}


















function teksAmanSettlement(nilai: unknown) {
  return String(nilai ?? "")
    .replace(/"/g, "")
    .replace(/'/g, "")
    .replace(/\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function statusNotaRevisiFinal(nota: DataNota | any) {
 return String(nota?.status_verifikasi || "").toUpperCase();
}

function notaDitolakFinal(nota: DataNota | any) {
 return statusNotaRevisiFinal(nota) === "DITOLAK";
}


export default function HalamanDashboard() {
 const router = useRouter();
 const pathname = usePathname();
 const halamanUploadNota = pathname === "/hc/upload-nota";
 







const apiUrl = process.env.NEXT_PUBLIC_DEKLARASI_API_URL || "http://localhost:3011";

function ambilToken() {
 if (typeof window === "undefined") return "";

 return (
 localStorage.getItem("hcga_access_token") ||
 sessionStorage.getItem("hcga_access_token") ||
 ""
 );
}

function headerAuth(): Record<string, string> {
 return { Authorization: `Bearer ${ambilToken()}` };
}




 const [pengguna, setPengguna] = useState<DataPenggunaTersimpan | null>(null);
 const [daftarDeklarasi, setDaftarDeklarasi] = useState<DataDeklarasi[]>([]);
 const [daftarSaldoAktif, setDaftarSaldoAktif] = useState<DataSaldo[]>([]);
 const [daftarNotaPerDeklarasi, setDaftarNotaPerDeklarasi] = useState<
 Record<number, DataNota[]>
 >({});
 const [sedangMemuat, setSedangMemuat] = useState(true);
 const [sedangRefresh, setSedangRefresh] = useState(false);
 const [sedangUpload, setSedangUpload] = useState(false);
 const [sedangUploadBukti, setSedangUploadBukti] = useState(false);
 const [sedangSelesai, setSedangSelesai] = useState<number | null>(null);
 const [nominalOcrManualDashboard, setNominalOcrManualDashboard] = useState<
 Record<number, string>
 >({});
 const [
 sedangSimpanOcrManualDashboard,
 setSedangSimpanOcrManualDashboard,
 ] = useState<number | null>(null);
 const [sedangProsesNotaId, setSedangProsesNotaId] = useState<number | null>(
 null
 );
 const [pesanError, setPesanError] = useState("");
 const [pesanSukses, setPesanSukses] = useState("");
 const [pemberitahuanDeklarasi, setPemberitahuanDeklarasi] =
 useState<DataSaldo | null>(null);
 const [detikPemberitahuanDeklarasi, setDetikPemberitahuanDeklarasi] =
 useState(5);
 const [saldoDipilih, setSaldoDipilih] = useState<DataSaldo | null>(null);
 const [rincianSaldoTerbuka, setRincianSaldoTerbuka] = useState(false);
 const [kategoriDipilih, setKategoriDipilih] = useState<KategoriNota | "">("");
const [fileNota, setFileNota] = useState<File | null>(null);
 // Langkah "Periksa nota" setelah upload: nominal hasil OCR bisa dikoreksi,
 // lalu lanjut foto nota berikutnya tanpa menutup jendela.
 const [hasilUploadNota, setHasilUploadNota] = useState<{ id: number; nominal: number } | null>(null);
 const [nominalKoreksiUpload, setNominalKoreksiUpload] = useState("");
 const [sedangKoreksiUpload, setSedangKoreksiUpload] = useState(false);
 const [kunciPemilihFoto, setKunciPemilihFoto] = useState(0);
 // Foto yang dipilih langsung dari halaman (kamera/galeri/tarik-lepas/webcam).
 const [fileAwalNota, setFileAwalNota] = useState<File | null>(null);
 const inputKameraHalaman = useRef<HTMLInputElement>(null);
 const inputGaleriHalaman = useRef<HTMLInputElement>(null);
 const saldoTargetFoto = useRef<DataSaldo | null>(null);
 const [saldoWebcam, setSaldoWebcam] = useState<DataSaldo | null>(null);
 const [saldoDiatasDrop, setSaldoDiatasDrop] = useState<number | null>(null);
 const bisaWebcam = useSyncExternalStore(
  () => () => {},
  () => !!navigator.mediaDevices?.getUserMedia,
  () => false
 );
 const [barangJasaNota, setBarangJasaNota] = useState("");
 const [jumlahItemSettlementNota, setJumlahItemSettlementNota] = useState("1");
 const [picSettlementNota, setPicSettlementNota] = useState("");
 const [keteranganSettlementNota, setKeteranganSettlementNota] = useState("");
 const [waktuMakanNota, setWaktuMakanNota] = useState("");
 const [ruteTransportNota, setRuteTransportNota] = useState("");
 const [notaRevisiDipilih, setNotaRevisiDipilih] = useState("");
 const [fileRevisiBatch, setFileRevisiBatch] = useState<
 Record<number, File | null>
 >({});
 
 const [barangJasaRevisiBatch, setBarangJasaRevisiBatch] = useState<Record<string, string>>({});
 const [jumlahItemSettlementRevisiBatch, setJumlahItemSettlementRevisiBatch] = useState<Record<string, string>>({});
 const [picSettlementRevisiBatch, setPicSettlementRevisiBatch] = useState<Record<string, string>>({});
 const [keteranganSettlementRevisiBatch, setKeteranganSettlementRevisiBatch] = useState<Record<string, string>>({});
const [kategoriRevisiBatch, setKategoriRevisiBatch] = useState<
 Record<number, KategoriNota | "">
 >({});
 const [fileNotaRevisiPerNota, setFileNotaRevisiPerNota] = useState<
 Record<number, File | null>
 >({});
 const [saldoBuktiDipilih, setSaldoBuktiDipilih] =
 useState<DataSaldo | null>(null);
 const [fileBuktiPengembalian, setFileBuktiPengembalian] =
 useState<File | null>(null);
 const [nominalPengembalianManual, setNominalPengembalianManual] =
 useState("");
 const apakahAdmin = (role: string) => {
 return (
 role === "SUPER_ADMIN" ||
 role === "ADMIN" ||
 role === "FA"
 );
 };
 const statusDeklarasiBolehUpload = (status?: string) => {
 return !status || status === "DRAFT" || status === "DITOLAK";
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
 const formatRupiah = (nilai: string | number | unknown) => {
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
 const tanggalBatasDeklarasi = (tanggalMulai: string | null | undefined) => {
 if (!tanggalMulai) return null;
 const batas = new Date(`${tanggalMulai.slice(0, 10)}T00:00:00`);
 if (Number.isNaN(batas.getTime())) return null;
 batas.setDate(batas.getDate() + 7);
 return batas;
 };

 const durasiPerjalanan = (saldo: DataSaldo) => {
 if (!saldo.tanggal_mulai || !saldo.tanggal_selesai) return null;
 const mulai = new Date(`${saldo.tanggal_mulai.slice(0, 10)}T00:00:00`);
 const selesai = new Date(`${saldo.tanggal_selesai.slice(0, 10)}T00:00:00`);
 const hari = Math.floor((selesai.getTime() - mulai.getTime()) / 86400000) + 1;
 return hari > 0 ? hari : null;
 };
 const formatJam = (tanggal: string | null | undefined) => {
 if (!tanggal) return "-";
 const hasil = new Date(tanggal);
 if (Number.isNaN(hasil.getTime())) {
 return "-";
 }
 return new Intl.DateTimeFormat("id-ID", {
 hour: "2-digit",
 minute: "2-digit",
 hour12: false,
 }).format(hasil);
 };
 const formatJenis = (jenis: string) => {
 if (jenis === "PERJALANAN_DINAS") return "Perjalanan Dinas";
 if (jenis === "UANG_OPERASIONAL") return "Uang Operasional";
 return jenis;
 };
 const formatKategori = (kategori: KategoriNota | string | null) => {
 if (kategori === "MAKAN") return "Makan";
 if (kategori === "AKOMODASI") return "Akomodasi";
 if (kategori === "TRANSPORTASI") return "Transportasi";
 if (kategori === "LAUNDRY") return "Laundry";
 if (kategori === "DANA_OPERASIONAL_W1") return "Dana Operasional W1";
 if (kategori === "DANA_OPERASIONAL_W2") return "Dana Operasional W2";
 if (kategori === "DANA_OPERASIONAL_BOD") return "Dana Operasional BOD";
 if (kategori === "DANA_OPERASIONAL_BYD") return "Dana Operasional BYD";
 if (kategori === "DANA_OPERASIONAL_KHUSUS")
 return "Dana Operasional Khusus";
 return "Tanpa Kategori";
 };
 const formatStatusBuktiPengembalian = (
 status: StatusBuktiPengembalian | undefined
 ) => {
 if (status === "BELUM_UPLOAD") return "Belum Upload";
 if (status === "DIAJUKAN") return "Menunggu Koreksi";
 if (status === "DISETUJUI") return "Disetujui";
 if (status === "DITOLAK") return "Ditolak";
 return "Belum Upload";
 };
 const warnaStatusDeklarasi = (status: string) => {
 if (status === "DRAFT") return "bg-[#d6dfea] text-[#2a3a52]";
 if (status === "DIAJUKAN") return "bg-[#dbe6f5] text-[#2457a8]";
 if (status === "DIVERIFIKASI") return "bg-[#ecdfbf] text-[#6e4a00]";
 if (status === "MENUNGGU_GL" || status === "MENUNGGU_SH" || status === "MENUNGGU_PJO") return "bg-[#dbe6f5] text-[#2457a8]";
 if (status === "MENUNGGU_FA") return "bg-[#e3dcf1] text-[#4b2a86]";
 if (status === "DISETUJUI") return "bg-[#d3e6da] text-[#1d5e3a]";
 if (status === "DITOLAK") return "bg-[#f1dcd9] text-[#7a1d16]";
 return "bg-[#d6dfea] text-[#2a3a52]";
 };
 const warnaStatusSaldo = (status: string) => {
 if (status === "AKTIF") return "bg-[#d3e6da] text-[#1d5e3a]";
 if (status === "ADA_SISA") return "bg-[#dbe6f5] text-[#2457a8]";
 if (status === "PAS") return "bg-[#ecdfbf] text-[#6e4a00]";
 if (status === "MELEBIHI_NOMINAL") return "bg-[#f1dcd9] text-[#7a1d16]";
 if (status === "MENUNGGU_PENGEMBALIAN")
 return "bg-[#e3dcf1] text-[#4b2a86]";
 if (status === "SELESAI") return "bg-[#d6dfea] text-[#2a3a52]";
 return "bg-[#d6dfea] text-[#2a3a52]";
 };
 const statusTampilNota = (nota: DataNota) => {
 if (nota.status_verifikasi === "DITOLAK") return { teks: "Ditolak", kelas: "bg-[#f1dcd9] text-[#7a1d16]" };
 if (nota.status_verifikasi === "DIVERIFIKASI") return { teks: "Diverifikasi", kelas: "bg-[#dbe6f5] text-[#2457a8]" };
 if (nota.status_verifikasi === "BELUM_OCR" || normalisasiAngka(nota.nominal_final || nota.nominal_ocr) <= 0) {
 return { teks: "Cek nominal", kelas: "bg-[#ecdfbf] text-[#6e4a00]" };
 }
 return { teks: "Terbaca", kelas: "bg-[#d3e6da] text-[#1d5e3a]" };
 };
 const keteranganNota = (nota: DataNota) =>
 [nota.barang_jasa || nota.keterangan_settlement, `${tanggalPendek(nota.dibuat_pada)} · ${formatJam(nota.dibuat_pada)}`]
 .filter(Boolean)
 .join(" · ");
 const warnaStatusNota = (status: string) => {
 if (status === "OCR_SELESAI") return "bg-[#d3e6da] text-[#1d5e3a]";
 if (status === "BELUM_OCR") return "bg-[#ecdfbf] text-[#6e4a00]";
 if (status === "DIVERIFIKASI") return "bg-[#dbe6f5] text-[#2457a8]";
 if (status === "DITOLAK") return "bg-[#f1dcd9] text-[#7a1d16]";
 return "bg-[#d6dfea] text-[#2a3a52]";
 };
 const warnaStatusBuktiPengembalian = (
 status: StatusBuktiPengembalian | undefined
 ) => {
 if (status === "DIAJUKAN") return "bg-[#dbe6f5] text-[#2457a8]";
 if (status === "DISETUJUI") return "bg-[#d3e6da] text-[#1d5e3a]";
 if (status === "DITOLAK") return "bg-[#f1dcd9] text-[#7a1d16]";
 return "bg-[#d6dfea] text-[#2a3a52]";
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
 const unduhNota = async (nota: DataNota, nomorNota: number) => {
  if (!nota.path_file) return;
  try {
   const response = await fetch(urlFileApi(apiUrl, nota.path_file));
   if (!response.ok) throw new Error("File nota tidak dapat diunduh.");
   const blob = await response.blob();
   const url = URL.createObjectURL(blob);
   const link = document.createElement("a");
   link.href = url;
   link.download = ambilNamaFile(nota.path_file) || `nota-${nomorNota}`;
   document.body.appendChild(link);
   link.click();
   link.remove();
   window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
   setPesanError(error instanceof Error ? error.message : "Gagal mengunduh foto nota.");
  }
 };
 const ambilDataDashboard = async (
 idPengguna: number,
 bersihkanPesan = true
 ) => {
 if (bersihkanPesan) {
 setPesanError("");
 setPesanSukses("");
 }
 setSedangRefresh(true);
 try {
 const [responseDeklarasi, responseSaldo] = await Promise.all([
 fetch(`${apiUrl}/deklarasi/pengguna/${idPengguna}`, { headers: headerAuth() }),
 fetch(`${apiUrl}/saldo/pengguna/${idPengguna}/aktif`, { headers: headerAuth() }),
 ]);
 if (!responseDeklarasi.ok) {
 throw new Error("Gagal mengambil data deklarasi.");
 }
 if (!responseSaldo.ok) {
 throw new Error("Gagal mengambil data saldo aktif.");
 }
 const dataDeklarasi: DataDeklarasi[] = await responseDeklarasi.json();
 const dataSaldo: DataSaldo[] = await responseSaldo.json();
 setDaftarDeklarasi(Array.isArray(dataDeklarasi) ? dataDeklarasi : []);
 setDaftarSaldoAktif(Array.isArray(dataSaldo) ? dataSaldo : []);
 const saldoBelumAjukan = (Array.isArray(dataSaldo) ? dataSaldo : []).find(
 (saldo) =>
 saldo.jenis_saldo === "PERJALANAN_DINAS" &&
 saldo.status_saldo !== "SELESAI" &&
 !!saldo.tanggal_mulai &&
 (!saldo.status_deklarasi_aktif ||
 saldo.status_deklarasi_aktif === "DRAFT" ||
 saldo.status_deklarasi_aktif === "DITOLAK")
 );
 const sekarang = new Date();
 const tanggalHariIni = `${sekarang.getFullYear()}-${String(
 sekarang.getMonth() + 1
 ).padStart(2, "0")}-${String(sekarang.getDate()).padStart(2, "0")}`;
 const kunciPemberitahuan = `hcga_deklarasi_peringatan_terakhir_${idPengguna}`;
 const sudahDitampilkanHariIni =
 window.localStorage.getItem(kunciPemberitahuan) === tanggalHariIni;
 if (saldoBelumAjukan && !sudahDitampilkanHariIni) {
 window.localStorage.setItem(kunciPemberitahuan, tanggalHariIni);
 setPemberitahuanDeklarasi(saldoBelumAjukan);
 } else {
 setPemberitahuanDeklarasi(null);
 }
 const mapNota: Record<number, DataNota[]> = {};
 await Promise.all(
 (Array.isArray(dataSaldo) ? dataSaldo : [])
 .filter((saldo) => saldo.id_deklarasi_aktif)
 .map(async (saldo) => {
 const idDeklarasi = Number(saldo.id_deklarasi_aktif);
 try {
 const responseNota = await fetch(
 `${apiUrl}/nota/deklarasi/${idDeklarasi}`,
 { headers: headerAuth() }
 );
 if (responseNota.ok) {
 const dataNota: DataNota[] = await responseNota.json();
 mapNota[idDeklarasi] = Array.isArray(dataNota)
 ? [...dataNota].sort((a, b) => {
 return (
 new Date(a.dibuat_pada).getTime() -
 new Date(b.dibuat_pada).getTime()
 );
 })
 : [];
 } else {
 mapNota[idDeklarasi] = [];
 }
 } catch {
 mapNota[idDeklarasi] = [];
 }
 })
 );
 setDaftarNotaPerDeklarasi(mapNota);
 setNominalOcrManualDashboard((nilaiLama) => {
 const nilaiBaru: Record<number, string> = {};
 Object.values(mapNota).forEach((daftarNota) => {
 daftarNota.forEach((nota) => {
 if (nilaiLama[nota.id] !== undefined) {
 nilaiBaru[nota.id] = nilaiLama[nota.id];
 return;
 }
 const nominalAwal = Math.round(
 normalisasiAngka(nota.nominal_final || nota.nominal_ocr)
 );
 nilaiBaru[nota.id] = nominalAwal > 0 ? String(nominalAwal) : "";
 });
 });
 return nilaiBaru;
 });
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan mengambil data dashboard."
 );
 } finally {
 setSedangMemuat(false);
 setSedangRefresh(false);
 }
 };
 useEffect(() => {
 const token = (localStorage.getItem("hcga_access_token") || sessionStorage.getItem("hcga_access_token"));
 const dataPengguna = (localStorage.getItem("hcga_user") || sessionStorage.getItem("hcga_user"));
 if (!token || !dataPengguna) {
 router.replace("/");
 return;
 }
 let penggunaTersimpan: DataPenggunaTersimpan;
 try {
 penggunaTersimpan = ((p: any) => ({...p, nama: p.nama || p.name, nrp: p.nrp || p.username, jabatan: p.jabatan || p.position || null}))(JSON.parse(dataPengguna));
 } catch {
 localStorage.removeItem("hcga_access_token");
 localStorage.removeItem("hcga_user");
 router.replace("/");
 return;
 }
 if (apakahAdmin(penggunaTersimpan.role)) {
 router.replace("/hc/admin");
 return;
 }
 setPengguna(penggunaTersimpan);
 ambilDataDashboard(penggunaTersimpan.id);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [apiUrl, router]);
 useEffect(() => {
 if (!pemberitahuanDeklarasi) return;
 setDetikPemberitahuanDeklarasi(5);
 const timer = window.setInterval(() => {
 setDetikPemberitahuanDeklarasi((nilai) => {
 if (nilai <= 1) {
 window.clearInterval(timer);
 return 0;
 }
 return nilai - 1;
 });
 }, 1000);
 return () => window.clearInterval(timer);
 }, [pemberitahuanDeklarasi]);
 const totalSisaSaldoAktif = useMemo(() => {
 return daftarSaldoAktif.reduce((total, saldo) => {
 const sisa = normalisasiAngka(saldo.sisa_saldo);
 const statusDihitung =
 saldo.status_saldo === "AKTIF" || saldo.status_saldo === "ADA_SISA";
 const belumDisetujui =
 !saldo.status_deklarasi_aktif ||
 saldo.status_deklarasi_aktif === "DRAFT" ||
 saldo.status_deklarasi_aktif === "DIAJUKAN" ||
 saldo.status_deklarasi_aktif === "DIVERIFIKASI" ||
 saldo.status_deklarasi_aktif === "MENUNGGU_GL" ||
 saldo.status_deklarasi_aktif === "MENUNGGU_SH" ||
 saldo.status_deklarasi_aktif === "MENUNGGU_PJO" ||
 saldo.status_deklarasi_aktif === "DITOLAK";
 if (!statusDihitung || !belumDisetujui) {
 return total;
 }
 if (sisa <= 0) {
 return total;
 }
 return total + sisa;
 }, 0);
 }, [daftarSaldoAktif]);
 const rincianSaldoAktif = useMemo(() => {
  return daftarSaldoAktif.reduce(
   (total, saldo) => ({
    makan: total.makan + normalisasiAngka(saldo.rincian_saldo?.makan),
    transportasi:
     total.transportasi + normalisasiAngka(saldo.rincian_saldo?.transportasi),
    laundry:
     total.laundry +
     (saldo.rincian_saldo?.laundry_berlaku
      ? normalisasiAngka(saldo.rincian_saldo?.laundry)
      : 0),
   }),
   { makan: 0, transportasi: 0, laundry: 0 },
  );
 }, [daftarSaldoAktif]);
 const totalMinusSaldo = useMemo(() => {
 return daftarSaldoAktif.reduce((total, saldo) => {
 const sisa = normalisasiAngka(saldo.sisa_saldo);
 if (saldo.status_saldo !== "MELEBIHI_NOMINAL") {
 return total;
 }
 if (sisa >= 0) {
 return total;
 }
 return total + Math.abs(sisa);
 }, 0);
 }, [daftarSaldoAktif]);
 const totalMenungguPengembalian = useMemo(() => {
 return daftarSaldoAktif.reduce((total, saldo) => {
 const sisa = normalisasiAngka(saldo.sisa_saldo);
 const sudahDisetujuiDanAdaSisa =
 saldo.status_deklarasi_aktif === "DISETUJUI" && sisa > 0;
 const menungguPengembalian =
 saldo.status_saldo === "MENUNGGU_PENGEMBALIAN" && sisa > 0;
 if (!sudahDisetujuiDanAdaSisa && !menungguPengembalian) {
 return total;
 }
 return total + sisa;
 }, 0);
 }, [daftarSaldoAktif]);
 const totalNotaAktif = useMemo(() => {
 return Object.values(daftarNotaPerDeklarasi).reduce((total, daftarNota) => {
 return total + daftarNota.length;
 }, 0);
 }, [daftarNotaPerDeklarasi]);
 const totalNotaDitolak = useMemo(() => {
 return Object.values(daftarNotaPerDeklarasi).reduce((total, daftarNota) => {
 return total + daftarNota.filter((nota) => nota.status_verifikasi === "DITOLAK").length;
 }, 0);
 }, [daftarNotaPerDeklarasi]);
 const totalBuktiDitolak = useMemo(() => {
 return daftarSaldoAktif.filter((saldo) => {
 return (
 saldo.status_saldo === "MENUNGGU_PENGEMBALIAN" &&
 saldo.status_bukti_pengembalian === "DITOLAK"
 );
 }).length;
 }, [daftarSaldoAktif]);
 const riwayatDeklarasiUrut = useMemo(() => {
 return [...daftarDeklarasi].sort(
 (a, b) =>
 new Date(b.diperbarui_pada).getTime() -
 new Date(a.diperbarui_pada).getTime()
 );
 }, [daftarDeklarasi]);
 const totalPerluRevisi = useMemo(() => {
 return daftarDeklarasi.filter(
 (deklarasi) => deklarasi.status === "DITOLAK"
 ).length;
 }, [daftarDeklarasi]);
 const saldoUploadAktif = useMemo(() => {
 return daftarSaldoAktif.find((saldo) => {
 return (
 saldo.status_saldo !== "SELESAI" &&
 saldo.status_saldo !== "MENUNGGU_PENGEMBALIAN" &&
 Number(saldo.id_deklarasi_aktif || 0) > 0 &&
 statusDeklarasiBolehUpload(saldo.status_deklarasi_aktif)
 );
 });
 }, [daftarSaldoAktif]);
 const inisialNama =
 pengguna?.nama
 ?.split(" ")
 .map((item) => item[0])
 .join("")
 .slice(0, 2)
 .toUpperCase() || "U";
 const handleRefresh = () => {
 if (!pengguna) return;
 ambilDataDashboard(pengguna.id);
 };
 const handleKeluar = () => {
 localStorage.removeItem("hcga_access_token");
 localStorage.removeItem("hcga_user");
 router.replace("/");
 };

 const NADA_DEKLARASI: Record<string, Nada> = { DRAFT: "abu", DIAJUKAN: "kuning", DIVERIFIKASI: "biru", DISETUJUI: "hijau", DITOLAK: "merah" };
 const LABEL_DEKLARASI: Record<string, string> = { DRAFT: "Draft", DIAJUKAN: "Diajukan", DIVERIFIKASI: "Diverifikasi", DISETUJUI: "Disetujui", DITOLAK: "Ditolak" };
 const infoSaldo = (saldo: DataSaldo) => {
  const idDeklarasi = Number(saldo.id_deklarasi_aktif || 0);
  const daftarNota = daftarNotaPerDeklarasi[idDeklarasi] || [];
  const jumlahDitolak = daftarNota.filter((nota) => nota.status_verifikasi === "DITOLAK").length;
  const nominal = normalisasiAngka(saldo.nominal_transfer);
  const terpakai = normalisasiAngka(saldo.total_penggunaan);
  const sisaMentah = normalisasiAngka(saldo.sisa_saldo);
  const minus = saldo.status_saldo === "MELEBIHI_NOMINAL" ? Math.max(0, terpakai - nominal, -sisaMentah) : 0;
  const menungguPengembalian =
   saldo.status_saldo === "MENUNGGU_PENGEMBALIAN" || (saldo.status_deklarasi_aktif === "DISETUJUI" && sisaMentah > 0);
  const bolehLanjut =
   saldo.status_saldo !== "SELESAI" && !menungguPengembalian && saldo.status_deklarasi_aktif !== "DISETUJUI" && idDeklarasi > 0;
  const bisaUpload = bolehLanjut && statusDeklarasiBolehUpload(saldo.status_deklarasi_aktif);
  const bisaAjukan =
   bolehLanjut && daftarNota.length > 0 && (!saldo.status_deklarasi_aktif || ["DRAFT", "DITOLAK"].includes(saldo.status_deklarasi_aktif));
  const bisaBukti = menungguPengembalian && sisaMentah > 0 && saldo.status_bukti_pengembalian !== "DIAJUKAN";
  let label = "Aktif";
  let nada: Nada = "biru";
  if (saldo.status_saldo === "SELESAI") { label = "Selesai"; nada = "abu"; }
  else if (menungguPengembalian) { label = saldo.status_bukti_pengembalian === "DIAJUKAN" ? "Bukti dicek FA" : "Kembalikan sisa"; nada = "ungu"; }
  else if (saldo.status_deklarasi_aktif && saldo.status_deklarasi_aktif !== "DRAFT") {
   label = LABEL_DEKLARASI[saldo.status_deklarasi_aktif] || saldo.status_deklarasi_aktif;
   nada = NADA_DEKLARASI[saldo.status_deklarasi_aktif] || "abu";
  } else if (minus > 0) { label = "Melebihi nominal"; nada = "merah"; }
  return {
   daftarNota,
   jumlahNota: daftarNota.length,
   jumlahDitolak,
   nominal,
   terpakai,
   sisa: Math.max(0, sisaMentah),
   minus,
   persen: nominal > 0 ? Math.min(100, Math.round((terpakai / nominal) * 100)) : 0,
   bisaUpload,
   bisaAjukan,
   bisaBukti,
   label,
   nada,
  };
 };
 const ringkasDompet = (() => {
  const berjalan = daftarSaldoAktif.filter((saldo) => saldo.status_saldo !== "SELESAI");
  const ditransfer = berjalan.reduce((t, saldo) => t + normalisasiAngka(saldo.nominal_transfer), 0);
  const terpakai = berjalan.reduce((t, saldo) => t + normalisasiAngka(saldo.total_penggunaan), 0);
  return {
   berjalan: berjalan.length,
   ditransfer,
   terpakai,
   persen: ditransfer > 0 ? Math.min(100, Math.round((terpakai / ditransfer) * 100)) : 0,
  };
 })();
 const daftarTindakan: { id: string; judul: string; isi: string; nada: Nada; aksi: () => void }[] = [];
 daftarSaldoAktif.forEach((saldo) => {
  const info = infoSaldo(saldo);
  const kode = saldo.kode_deklarasi_aktif || `Saldo #${saldo.id}`;
  if (info.jumlahDitolak > 0 || saldo.status_deklarasi_aktif === "DITOLAK") {
   daftarTindakan.push({ id: `tolak-${saldo.id}`, judul: "Revisi nota ditolak", isi: `${kode} · ${info.jumlahDitolak} nota ditolak`, nada: "merah", aksi: () => router.push("/hc/upload-nota") });
  }
  if (saldo.status_bukti_pengembalian === "DITOLAK" && info.bisaBukti) {
   daftarTindakan.push({ id: `bukti-${saldo.id}`, judul: "Upload ulang bukti pengembalian", isi: saldo.alasan_bukti_pengembalian_ditolak || kode, nada: "merah", aksi: () => bukaModalBuktiPengembalian(saldo) });
  } else if (info.bisaBukti) {
   daftarTindakan.push({ id: `kembali-${saldo.id}`, judul: "Kembalikan sisa saldo", isi: `${kode} · ${formatRupiah(info.sisa)}`, nada: "ungu", aksi: () => bukaModalBuktiPengembalian(saldo) });
  }
  if (info.bisaAjukan && saldo.status_deklarasi_aktif !== "DITOLAK") {
   daftarTindakan.push({ id: `ajukan-${saldo.id}`, judul: "Ajukan deklarasi", isi: `${kode} · ${info.jumlahNota} nota siap diajukan`, nada: "hijau", aksi: () => void ajukanDeklarasi(saldo) });
  } else if (info.bisaUpload && info.jumlahNota === 0) {
   daftarTindakan.push({ id: `upload-${saldo.id}`, judul: "Upload nota pertama", isi: `${kode} · belum ada nota`, nada: "kuning", aksi: () => bukaModalUploadNota(saldo) });
  }
 });
 const handleInputOcrManualDashboard = (idNota: number, value: string) => {
 const angkaSaja = value.replace(/[^\d]/g, "");
 setNominalOcrManualDashboard((nilaiLama) => ({
 ...nilaiLama,
 [idNota]: angkaSaja,
 }));
 };
 const handleSimpanOcrManualDashboard = async (
 nota: DataNota,
 nomorNota: number
 ) => {
 const nominal = Number(nominalOcrManualDashboard[nota.id] || 0);
 if (!Number.isFinite(nominal) || nominal <= 0) {
 setPesanError(`Nominal OCR manual Nota ${nomorNota} wajib lebih dari 0.`);
 return;
 }
 const yakin = window.confirm(
 `Simpan koreksi OCR manual Nota ${nomorNota} menjadi ${formatRupiah(
 nominal
 )}?`
 );
 if (!yakin) return;
 try {
 setPesanError("");
 setPesanSukses("");
 setSedangSimpanOcrManualDashboard(nota.id);
 const response = await fetch(`${apiUrl}/nota/ocr-sementara/${nota.id}`, {
 method: "POST",
 headers: {
 "Content-Type": "application/json",
 ...headerAuth(),
 },
 body: JSON.stringify({
 nominal,
 }),
 });
 const teksResponse = await response.text();
 let hasil: any = null;
 try {
 hasil = teksResponse ? JSON.parse(teksResponse) : null;
 } catch {
 hasil = null;
 }
 if (!response.ok) {
 throw new Error(
 hasil?.message || teksResponse || "Gagal menyimpan koreksi OCR manual."
 );
 }
 if (pengguna) {
 await ambilDataDashboard(pengguna.id, false);
 }
 setPesanSukses(`Koreksi OCR manual Nota ${nomorNota} berhasil disimpan.`);
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat menyimpan koreksi OCR manual."
 );
 } finally {
 setSedangSimpanOcrManualDashboard(null);
 }
 };
 const handleGantiFotoNota = async (
 nota: DataNota,
 nomorNota: number,
 fileDipilih: File | undefined
 ) => {
 if (!fileDipilih) return;
 const siap = await siapkanFoto(fileDipilih);
 if ("galat" in siap) {
 setPesanError(siap.galat);
 return;
 }
 const fileBaru = siap.file;
 const yakin = window.confirm(
 `Ganti foto Nota ${nomorNota}? Foto lama akan diganti dan nominal dibaca ulang otomatis lewat OCR.`
 );
 if (!yakin) return;
 try {
 setPesanError("");
 setPesanSukses("");
 setSedangProsesNotaId(nota.id);
 const formData = new FormData();
 formData.append("file_nota", fileBaru);
 const response = await fetch(`${apiUrl}/nota/${nota.id}`, {
 method: "PATCH",
 headers: headerAuth(),
 body: formData,
 });
 const teksResponse = await response.text();
 let hasil: any = null;
 try {
 hasil = teksResponse ? JSON.parse(teksResponse) : null;
 } catch {
 hasil = null;
 }
 if (!response.ok) {
 throw new Error(
 (Array.isArray(hasil?.message) ? hasil.message[0] : hasil?.message) ||
 teksResponse ||
 "Gagal mengganti foto nota."
 );
 }
 if (pengguna) {
 await ambilDataDashboard(pengguna.id, false);
 }
 setPesanSukses(
 Number(hasil?.nominal_ocr || 0) > 0
 ? `Foto Nota ${nomorNota} berhasil diganti. OCR membaca nominal ${formatRupiah(
 hasil.nominal_ocr
 )}, silakan periksa.`
 : `Foto Nota ${nomorNota} berhasil diganti, tetapi OCR belum menemukan nominal. Isi nominal manual.`
 );
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat mengganti foto nota."
 );
 } finally {
 setSedangProsesNotaId(null);
 }
 };
 const handleHapusNotaKaryawan = async (
 nota: DataNota,
 nomorNota: number
 ) => {
 const yakin = window.confirm(
 `Yakin ingin menghapus Nota ${nomorNota}? Data yang dihapus tidak bisa dikembalikan.`
 );
 if (!yakin) return;
 try {
 setPesanError("");
 setPesanSukses("");
 setSedangProsesNotaId(nota.id);
 const response = await fetch(`${apiUrl}/nota/${nota.id}`, {
 method: "DELETE",
 headers: headerAuth(),
 });
 const teksResponse = await response.text();
 let hasil: any = null;
 try {
 hasil = teksResponse ? JSON.parse(teksResponse) : null;
 } catch {
 hasil = null;
 }
 if (!response.ok) {
 throw new Error(
 (Array.isArray(hasil?.message) ? hasil.message[0] : hasil?.message) ||
 teksResponse ||
 "Gagal menghapus nota."
 );
 }
 if (pengguna) {
 await ambilDataDashboard(pengguna.id, false);
 }
 setPesanSukses(`Nota ${nomorNota} berhasil dihapus.`);
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat menghapus nota."
 );
 } finally {
 setSedangProsesNotaId(null);
 }
 };
 const daftarKategoriBerdasarkanSaldo = (saldo: DataSaldo | null) => {
 if (!saldo) return daftarKategoriPerjalananDinas;
 if (saldo.jenis_saldo === "UANG_OPERASIONAL") {
 return daftarKategoriDanaOperasional;
 }
 return daftarKategoriPerjalananDinas;
 };
 const bukaModalUploadNota = (saldo: DataSaldo) => {
 setPesanError("");
 setPesanSukses("");
 if (saldo.status_saldo === "SELESAI") {
 setPesanError("Saldo sudah selesai. Nota tidak dapat ditambahkan.");
 return;
 }
 if (saldo.status_saldo === "MENUNGGU_PENGEMBALIAN") {
 setPesanError(
 "Saldo sedang menunggu pengembalian. Upload bukti pengembalian terlebih dahulu."
 );
 return;
 }
 if (saldo.status_deklarasi_aktif === "DISETUJUI") {
 setPesanError(
 "Deklarasi sudah disetujui. Jika masih ada sisa saldo, upload bukti pengembalian."
 );
 return;
 }
 if (!saldo.id_deklarasi_aktif) {
 setPesanError("Deklarasi aktif untuk saldo ini belum tersedia.");
 return;
 }
 if (!statusDeklarasiBolehUpload(saldo.status_deklarasi_aktif)) {
 setPesanError(
 "Deklarasi sudah diajukan. Nota tidak dapat ditambahkan lagi kecuali status ditolak."
 );
 return;
 }
 setSaldoDipilih(saldo);
 setHasilUploadNota(null);
 setFileAwalNota(null);
 setKunciPemilihFoto((n) => n + 1);
 setKategoriDipilih("");
 setBarangJasaNota("");
 setPicSettlementNota("");
 setKeteranganSettlementNota("");
 setWaktuMakanNota("");
 setRuteTransportNota("");
 setFileNota(null);
 setTimeout(() => {
 const inputNota = document.getElementById(
 "file_nota_dashboard"
 ) as HTMLInputElement | null;
 if (inputNota) inputNota.value = "";
 }, 0);
 };
 const bukaUploadDenganFile = async (saldo: DataSaldo, fileDipilih: File) => {
 const siap = await siapkanFoto(fileDipilih);
 if ("galat" in siap) {
 setPesanError(siap.galat);
 return;
 }
 const file = siap.file;
 bukaModalUploadNota(saldo);
 setFileAwalNota(file);
 setFileNota(file);
 };
 const tutupModalUploadNota = () => {
 if (sedangUpload) return;
 setHasilUploadNota(null);
 setSaldoDipilih(null);
 setKategoriDipilih("");
 setFileNota(null);
 };
 const ubahFileNota = (event: ChangeEvent<HTMLInputElement>) => {
 const file = event.target.files?.[0] || null;
 setFileNota(file);
 };

 const ubahFileNotaRevisiPerNota = (
 idNota: number,
 event: ChangeEvent<HTMLInputElement>
 ) => {
 const file = event.target.files?.[0] || null;

 setFileNotaRevisiPerNota((nilaiLama) => ({
 ...nilaiLama,
 [idNota]: file,
 }));
 };

 const uploadNotaRevisiPerNota = async (
 nota: DataNota,
 nomorNota: number
 ) => {
 if (!saldoDipilih) {
 setPesanError("Saldo aktif tidak ditemukan.");
 return;
 }

 if (!saldoDipilih.id_deklarasi_aktif) {
 setPesanError("Deklarasi aktif tidak ditemukan.");
 return;
 }

 if (nota.status_verifikasi !== "DITOLAK") {
 setPesanError("Hanya nota yang ditolak yang dapat direvisi.");
 return;
 }

 if (!nota.kategori_nota) {
 setPesanError("Kategori nota revisi tidak ditemukan.");
 return;
 }

 const fileRevisi = fileNotaRevisiPerNota[nota.id];

 if (!fileRevisi) {
 setPesanError(`File revisi Nota ${nomorNota} wajib dipilih.`);
 return;
 }

 const yakin = window.confirm(
 `Upload revisi untuk Nota ${nomorNota}? File ini akan mengganti nota yang ditolak, bukan menambah nota baru.`
 );

 if (!yakin) return;

 try {
 setPesanError("");
 setPesanSukses("");
 setSedangUpload(true);

 const formData = new FormData();
 formData.append("kategori_nota", nota.kategori_nota);
 formData.append("id_nota_revisi", String(nota.id));
 formData.append("file_nota", fileRevisi);

 const response = await fetch(
 `${apiUrl}/nota/upload/${saldoDipilih.id_deklarasi_aktif}`,
 {
 method: "POST",
 headers: headerAuth(),
 body: formData,
 }
 );

 const teksResponse = await response.text();

 let hasil: any = null;

 try {
 hasil = teksResponse ? JSON.parse(teksResponse) : null;
 } catch {
 hasil = null;
 }

 if (!response.ok) {
 const pesanBackend =
 hasil?.message ||
 teksResponse ||
 `Upload revisi Nota ${nomorNota} gagal.`;

 throw new Error(
 Array.isArray(pesanBackend) ? pesanBackend.join(", ") : pesanBackend
 );
 }

 const inputRevisi = document.getElementById(
 `file_nota_revisi_${nota.id}`
 ) as HTMLInputElement | null;

 if (inputRevisi) {
 inputRevisi.value = "";
 }

 setFileNotaRevisiPerNota((nilaiLama) => ({
 ...nilaiLama,
 [nota.id]: null,
 }));

 if (pengguna) {
 await ambilDataDashboard(pengguna.id, false);
 }

 setPesanSukses(
 `Revisi Nota ${nomorNota} berhasil diupload. Nota lama yang ditolak sudah diganti.`
 );
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : `Terjadi kesalahan saat upload revisi Nota ${nomorNota}.`
 );
 } finally {
 setSedangUpload(false);
 }
 };


 const ubahFileRevisiBatch = async (
 idNota: number,
 event: ChangeEvent<HTMLInputElement>
 ) => {
 const fileDipilih = event.target.files?.[0] || null;
 let file: File | null = null;
 if (fileDipilih) {
 const siap = await siapkanFoto(fileDipilih);
 if ("galat" in siap) {
 setPesanError(siap.galat);
 event.target.value = "";
 return;
 }
 file = siap.file;
 }

 setFileRevisiBatch((nilaiLama) => ({
 ...nilaiLama,
 [idNota]: file,
 }));
 };

 const ubahKategoriRevisiBatch = (idNota: number, kategori: KategoriNota) => {
 setKategoriRevisiBatch((nilaiLama) => ({
 ...nilaiLama,
 [idNota]: kategori,
 }));
 };

 const tungguSebentarUntukOcr = (durasiMs: number) => {
 return new Promise((resolve) => {
 setTimeout(resolve, durasiMs);
 });
 };

 const uploadSemuaNotaRevisiBatch = async () => {
 if (!saldoDipilih) {
 setPesanError("Saldo aktif tidak ditemukan.");
 return;
 }

 if (!saldoDipilih.id_deklarasi_aktif) {
 setPesanError("Deklarasi aktif tidak ditemukan.");
 return;
 }

 const daftarDitolak =
 daftarNotaPerDeklarasi[Number(saldoDipilih.id_deklarasi_aktif)]?.filter(
 (nota) => nota.status_verifikasi === "DITOLAK"
 ) || [];

 if (daftarDitolak.length === 0) {
 setPesanError("Tidak ada nota ditolak yang perlu direvisi.");
 return;
 }

 const belumAdaFile = daftarDitolak.filter((nota) => {
 return !fileRevisiBatch[nota.id];
 });

 if (belumAdaFile.length > 0) {
 setPesanError(
 `Masih ada ${belumAdaFile.length} nota ditolak yang belum dipilih file revisinya.`
 );
 return;
 }

 const yakin = window.confirm(
 `Upload semua revisi untuk ${daftarDitolak.length} nota ditolak? Semua file akan diproses OCR satu per satu.`
 );

 if (!yakin) return;

 try {
 setPesanError("");
 setPesanSukses("");
 setSedangUpload(true);

 for (const nota of daftarDitolak) {
 const fileRevisiAsli = fileRevisiBatch[nota.id];

 if (!fileRevisiAsli) {
 throw new Error(`File revisi untuk Nota #${nota.id} belum dipilih.`);
 }

 const kategoriRevisiAktif = kategoriRevisiBatch[nota.id] || nota.kategori_nota;
 if (saldoDipilih.jenis_saldo === "UANG_OPERASIONAL") {
 if (!(barangJasaRevisiBatch[String(nota.id)] || "").trim()) {
 throw new Error(`Nama Barang / Jasa revisi Nota #${nota.id} wajib diisi.`);
 }

 if (!(picSettlementRevisiBatch[String(nota.id)] || "").trim()) {
 throw new Error(`PIC revisi Nota #${nota.id} wajib diisi.`);
 }

 if (!(keteranganSettlementRevisiBatch[String(nota.id)] || "").trim()) {
 throw new Error(`Keterangan revisi Nota #${nota.id} wajib diisi.`);
 }
 } else if ((kategoriRevisiAktif === "MAKAN" || kategoriRevisiAktif === "TRANSPORTASI") && !(keteranganSettlementRevisiBatch[String(nota.id)] || "").trim()) {
 throw new Error(kategoriRevisiAktif === "MAKAN" ? `Waktu makan revisi Nota #${nota.id} wajib diisi.` : `Tujuan/rute transportasi revisi Nota #${nota.id} wajib diisi.`);
 }

 const formData = new FormData();
 formData.append(
 "kategori_nota",
 kategoriRevisiBatch[nota.id] || nota.kategori_nota || ""
 );
 formData.append("id_nota_revisi", String(nota.id));

 if (saldoDipilih.jenis_saldo === "UANG_OPERASIONAL") {
 formData.append("barang_jasa", (barangJasaRevisiBatch[String(nota.id)] || "").trim());
 formData.append("jumlah_item_settlement", String(Math.max(1, Math.floor(Number(jumlahItemSettlementRevisiBatch[String(nota.id)] || 1)))));
 formData.append("pic_settlement", (picSettlementRevisiBatch[String(nota.id)] || "").trim());
 formData.append("keterangan_settlement", (keteranganSettlementRevisiBatch[String(nota.id)] || "").trim());
 } else if (kategoriRevisiAktif === "MAKAN") {
 formData.append("keterangan_settlement", `Waktu makan: ${(keteranganSettlementRevisiBatch[String(nota.id)] || "").trim()}`);
 } else if (kategoriRevisiAktif === "TRANSPORTASI") {
 formData.append("keterangan_settlement", `Tujuan/rute: ${(keteranganSettlementRevisiBatch[String(nota.id)] || "").trim()}`);
 }

 formData.append("file_nota", fileRevisiAsli);

 const response = await fetch(
 `${apiUrl}/nota/upload/${saldoDipilih.id_deklarasi_aktif}`,
 {
 method: "POST",
 headers: headerAuth(),
 body: formData,
 }
 );

 const teksResponse = await response.text();

 let hasil: any = null;

 try {
 hasil = teksResponse ? JSON.parse(teksResponse) : null;
 } catch {
 hasil = null;
 }

 if (!response.ok) {
 const pesanBackend =
 hasil?.message ||
 teksResponse ||
 `Upload revisi nota #${nota.id} gagal.`;

 throw new Error(
 Array.isArray(pesanBackend) ? pesanBackend.join(", ") : pesanBackend
 );
 }

 await tungguSebentarUntukOcr(1800);
 }

 setFileRevisiBatch({});
 setKategoriRevisiBatch({});
 setNotaRevisiDipilih("");
 setFileNota(null);

 if (pengguna) {
 await ambilDataDashboard(pengguna.id, false);
 }

 setSaldoDipilih(null);
 setPesanSukses(
 `Semua revisi nota berhasil diupload dan akan diproses OCR.`
 );
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat upload semua revisi nota."
 );
 } finally {
 setSedangUpload(false);
 }
 };

 const uploadNota = async (event: FormEvent<HTMLFormElement>) => {
 event.preventDefault();
 if (!saldoDipilih) {
 setPesanError("Saldo aktif tidak ditemukan.");
 return;
 }
 if (!saldoDipilih.id_deklarasi_aktif) {
 setPesanError("Deklarasi aktif untuk saldo ini belum tersedia.");
 return;
 }
 if (
 saldoDipilih.status_deklarasi_aktif === "DITOLAK" &&
 !notaRevisiDipilih
 ) {
 setPesanError("Pilih nota ditolak yang akan direvisi terlebih dahulu.");
 return;
 }

 if (!kategoriDipilih) {
 setPesanError("Kategori nota wajib dipilih.");
 return;
 }
 if (!fileNota) {
 setPesanError("File nota wajib dipilih.");
 return;
 }

 if (saldoDipilih?.jenis_saldo === "UANG_OPERASIONAL") {
 if (!barangJasaNota.trim()) {
 setPesanError("Nama Barang / Jasa wajib diisi untuk Uang Operasional.");
 return;
 }

 if (!picSettlementNota.trim()) {
 setPesanError("PIC wajib diisi untuk Uang Operasional.");
 return;
 }

 if (!keteranganSettlementNota.trim()) {
 setPesanError("Keterangan wajib diisi untuk Uang Operasional.");
 return;
 }
 }
 if (saldoDipilih?.jenis_saldo === "PERJALANAN_DINAS" && kategoriDipilih === "MAKAN" && !waktuMakanNota) {
 setPesanError("Pilih waktu makan: pagi, siang, atau malam.");
 return;
 }
 if (saldoDipilih?.jenis_saldo === "PERJALANAN_DINAS" && kategoriDipilih === "TRANSPORTASI" && !ruteTransportNota.trim()) {
 setPesanError("Isi tujuan atau rute transportasi.");
 return;
 }
 try {
 setPesanError("");
 setPesanSukses("");
 setSedangUpload(true);
 const formData = new FormData();
 formData.append("kategori_nota", kategoriDipilih);

 if (saldoDipilih?.jenis_saldo === "UANG_OPERASIONAL") {
 formData.append("barang_jasa", barangJasaNota.trim());
 formData.append("jumlah_item_settlement", jumlahItemSettlementNota || "1");
 formData.append("pic_settlement", picSettlementNota.trim());
 formData.append("keterangan_settlement", keteranganSettlementNota.trim());
 } else if (kategoriDipilih === "MAKAN") {
 formData.append("keterangan_settlement", `Waktu makan: ${waktuMakanNota}`);
 } else if (kategoriDipilih === "TRANSPORTASI") {
 formData.append("keterangan_settlement", `Tujuan/rute: ${ruteTransportNota.trim()}`);
 }

 formData.append("file_nota", fileNota);
 const response = await fetch(
 `${apiUrl}/nota/upload/${saldoDipilih.id_deklarasi_aktif}`,
 {
 method: "POST",
 headers: headerAuth(),
 body: formData,
 }
 );
 const teksResponse = await response.text();
 let hasil: any = null;
 try {
 hasil = teksResponse ? JSON.parse(teksResponse) : null;
 } catch {
 hasil = null;
 }
 if (!response.ok) {
 const pesanBackend =
 hasil?.message ||
 teksResponse ||
 "Upload nota gagal. Periksa kategori, file, dan OCR.";
 throw new Error(
 Array.isArray(pesanBackend) ? pesanBackend.join(", ") : pesanBackend
 );
 }
 const idPengguna = pengguna?.id;
 const pesanBerhasil =
 saldoDipilih.status_deklarasi_aktif === "DITOLAK"
 ? "Nota revisi berhasil diupload. Setelah semua selesai, klik Ajukan Ulang Deklarasi."
 : "Nota berhasil diupload dan OCR otomatis diproses.";
 if (saldoDipilih.status_deklarasi_aktif !== "DITOLAK" && hasil?.id) {
 const nominalTerbaca = Math.round(normalisasiAngka(hasil?.nominal_final ?? hasil?.nominal_ocr));
 setHasilUploadNota({ id: Number(hasil.id), nominal: nominalTerbaca });
 setNominalKoreksiUpload(nominalTerbaca > 0 ? String(nominalTerbaca) : "");
 setFileNota(null);
 if (idPengguna) {
 await ambilDataDashboard(idPengguna, false);
 }
 return;
 }
 setSaldoDipilih(null);
 setKategoriDipilih("");
 setFileNota(null);
 const inputNota = document.getElementById(
 "file_nota_dashboard"
 ) as HTMLInputElement | null;
 if (inputNota) {
 inputNota.value = "";
 }
 if (idPengguna) {
 await ambilDataDashboard(idPengguna, false);
 }
 setPesanSukses(pesanBerhasil);
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat upload nota."
 );
 } finally {
 setSedangUpload(false);
 }
 };
 const simpanKoreksiUploadNota = async (lanjutFoto: boolean) => {
 if (!hasilUploadNota) return;
 const nominal = Number(nominalKoreksiUpload || 0);
 try {
 setSedangKoreksiUpload(true);
 setPesanError("");
 if (nominal > 0 && nominal !== hasilUploadNota.nominal) {
 const response = await fetch(`${apiUrl}/nota/ocr-sementara/${hasilUploadNota.id}`, {
 method: "POST",
 headers: { "Content-Type": "application/json", ...headerAuth() },
 body: JSON.stringify({ nominal }),
 });
 if (!response.ok) {
 const hasil = await response.json().catch(() => null);
 throw new Error(hasil?.message || "Gagal menyimpan koreksi nominal.");
 }
 if (pengguna?.id) await ambilDataDashboard(pengguna.id, false);
 }
 setHasilUploadNota(null);
 if (lanjutFoto) {
 setFileNota(null);
 setFileAwalNota(null);
 setKunciPemilihFoto((n) => n + 1);
 setPesanSukses("Nota tersimpan. Silakan foto nota berikutnya.");
 } else {
 setSaldoDipilih(null);
 setKategoriDipilih("");
 setFileNota(null);
 setPesanSukses("Nota berhasil disimpan.");
 }
 } catch (error) {
 setPesanError(error instanceof Error ? error.message : "Gagal menyimpan koreksi nominal.");
 } finally {
 setSedangKoreksiUpload(false);
 }
 };
 const bukaModalBuktiPengembalian = (saldo: DataSaldo) => {
 setPesanError("");
 setPesanSukses("");
 const sisaSaldo = normalisasiAngka(saldo.sisa_saldo);
 if (
 saldo.status_saldo !== "MENUNGGU_PENGEMBALIAN" &&
 saldo.status_deklarasi_aktif !== "DISETUJUI"
 ) {
 setPesanError(
 "Bukti pengembalian hanya dapat diupload setelah deklarasi disetujui dan masih ada sisa saldo."
 );
 return;
 }
 if (sisaSaldo <= 0) {
 setPesanError("Saldo ini tidak memiliki sisa yang perlu dikembalikan.");
 return;
 }
 setSaldoBuktiDipilih(saldo);
 setNominalPengembalianManual(String(Math.round(sisaSaldo)));
 setFileBuktiPengembalian(null);
 setTimeout(() => {
 const inputBukti = document.getElementById(
 "file_bukti_pengembalian"
 ) as HTMLInputElement | null;
 if (inputBukti) inputBukti.value = "";
 }, 0);
 };
 const tutupModalBuktiPengembalian = () => {
 if (sedangUploadBukti) return;
 setSaldoBuktiDipilih(null);
 setNominalPengembalianManual("");
 setFileBuktiPengembalian(null);
 };
 const ubahFileBuktiPengembalian = async (
 event: ChangeEvent<HTMLInputElement>
 ) => {
 const fileDipilih = event.target.files?.[0] || null;
 if (!fileDipilih) {
 setFileBuktiPengembalian(null);
 return;
 }
 const siap = await siapkanFoto(fileDipilih);
 if ("galat" in siap) {
 setPesanError(siap.galat);
 setFileBuktiPengembalian(null);
 event.target.value = "";
 return;
 }
 setFileBuktiPengembalian(siap.file);
 };
 const uploadBuktiPengembalian = async (
 event: FormEvent<HTMLFormElement>
 ) => {
 event.preventDefault();
 if (!saldoBuktiDipilih) {
 setPesanError("Saldo pengembalian tidak ditemukan.");
 return;
 }
 if (!fileBuktiPengembalian) {
 setPesanError("File bukti pengembalian wajib dipilih.");
 return;
 }
 try {
 setPesanError("");
 setPesanSukses("");
 setSedangUploadBukti(true);
 const formData = new FormData();
 const teksNominalPengembalian =
 nominalPengembalianManual ||
 String(Math.round(normalisasiAngka(saldoBuktiDipilih.sisa_saldo)));
 const nominalPengembalian = Number(
 teksNominalPengembalian.replace(/[^\d]/g, "")
 );
 if (!Number.isFinite(nominalPengembalian) || nominalPengembalian <= 0) {
 setPesanError("Nominal pengembalian wajib diisi lebih dari 0.");
 return;
 }
 const fileBuktiTerkompres = await compressImage(
 fileBuktiPengembalian
 ).catch(() => fileBuktiPengembalian);
 formData.append("nominal_pengembalian", String(nominalPengembalian));
 formData.append("file_bukti_pengembalian", fileBuktiTerkompres);
 const response = await fetch(
 `${apiUrl}/saldo/${saldoBuktiDipilih.id}/upload-bukti-pengembalian`,
 {
 method: "POST",
 headers: headerAuth(),
 body: formData,
 }
 );
 const teksResponse = await response.text();
 let hasil: any = null;
 try {
 hasil = teksResponse ? JSON.parse(teksResponse) : null;
 } catch {
 hasil = null;
 }
 if (!response.ok) {
 const pesanBackend =
 hasil?.message ||
 teksResponse ||
 "Upload bukti pengembalian gagal.";
 throw new Error(
 Array.isArray(pesanBackend) ? pesanBackend.join(", ") : pesanBackend
 );
 }
 const idPengguna = pengguna?.id;
 setSaldoBuktiDipilih(null);
 setNominalPengembalianManual("");
 setFileBuktiPengembalian(null);
 const inputBukti = document.getElementById(
 "file_bukti_pengembalian"
 ) as HTMLInputElement | null;
 if (inputBukti) {
 inputBukti.value = "";
 }
 if (idPengguna) {
 await ambilDataDashboard(idPengguna, false);
 }
 setPesanSukses(
 "Bukti pengembalian berhasil diupload. Menunggu koreksi Admin / FA."
 );
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat upload bukti pengembalian."
 );
 } finally {
 setSedangUploadBukti(false);
 }
 };
 const ajukanDeklarasi = async (saldo: DataSaldo) => {
 const daftarNotaAktif =
 daftarNotaPerDeklarasi[Number(saldo.id_deklarasi_aktif)] || [];

 const adaBelumOcr = daftarNotaAktif.some((nota) => {
 return (
 nota.status_verifikasi === "BELUM_OCR" ||
 Number(nota.nominal_final || 0) <= 0
 );
 });

 if (adaBelumOcr) {
 setPesanError(
 "Masih ada nota yang belum selesai OCR. Koreksi OCR manual atau upload ulang nota tersebut sebelum ajukan deklarasi."
 );
 return;
 }

 if (!saldo.id_deklarasi_aktif) {
 setPesanError("Deklarasi aktif tidak ditemukan.");
 return;
 }
 const daftarNota =
 daftarNotaPerDeklarasi[Number(saldo.id_deklarasi_aktif)] || [];
 if (daftarNota.length === 0) {
 setPesanError("Minimal upload satu nota sebelum Ajukan Deklarasi.");
 return;
 }
 const teksAksi =
 saldo.status_deklarasi_aktif === "DITOLAK"
 ? "mengajukan ulang deklarasi"
 : "mengajukan deklarasi";
 const yakin = window.confirm(
 `Yakin ingin ${teksAksi} ini? Setelah diajukan, nota tidak bisa ditambahkan lagi dan akan masuk ke admin untuk koreksi.`
 );
 if (!yakin) return;
 try {
 setPesanError("");
 setPesanSukses("");
 setSedangSelesai(saldo.id);
 const response = await fetch(
 `${apiUrl}/deklarasi/${saldo.id_deklarasi_aktif}/ajukan`,
 {
 method: "PATCH",
 headers: headerAuth(),
 }
 );
 const teksResponse = await response.text();
 let hasil: any = null;
 try {
 hasil = teksResponse ? JSON.parse(teksResponse) : null;
 } catch {
 hasil = null;
 }
 if (!response.ok) {
 throw new Error(
 hasil?.message || teksResponse || "Gagal mengajukan deklarasi."
 );
 }
 const pesanBerhasil =
 saldo.status_deklarasi_aktif === "DITOLAK"
 ? "Deklarasi berhasil diajukan ulang. Admin dapat melakukan koreksi ulang."
 : "Deklarasi berhasil diajukan. Admin dapat melakukan koreksi berdasarkan nomor nota.";
 if (pengguna) {
 await ambilDataDashboard(pengguna.id, false);
 }
 setPesanSukses(pesanBerhasil);
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan saat mengajukan deklarasi."
 );
 } finally {
 setSedangSelesai(null);
 }
 };
 if (sedangMemuat) {
 return (
 <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
 <div className="rounded-2xl border border-[#d8e4f2] bg-white px-6 py-4 text-sm font-semibold text-slate-600 shadow-lg">
 Memuat dashboard karyawan...
 </div>
 </main>
 );
 }
 return (
<main className="min-h-screen overflow-x-hidden pb-28 md:pb-10">
<section className="mx-auto w-full max-w-6xl px-4 py-5 md:px-6">
 <div className={`${halamanUploadNota ? "hidden" : "flex"} items-center justify-between gap-3`}>
  <div className="flex min-w-0 items-center gap-3">
   <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#1d3456] text-base font-black text-[#eef3fa] md:h-14 md:w-14 md:text-lg">
    {inisialNama}
   </div>
   <div className="min-w-0">
    <div className="text-xs font-bold text-[#4b5b72]">{halamanUploadNota ? "Upload Nota" : "Selamat datang,"}</div>
    <h1 className="truncate text-xl font-black text-[#172235] md:text-2xl">{pengguna?.nama || "Karyawan"}</h1>
    <div className="truncate text-xs font-semibold text-[#4b5b72]">
     NRP {pengguna?.nrp || "-"} · {pengguna?.jabatan || "-"}
    </div>
   </div>
  </div>
  <div className="flex shrink-0 items-center gap-2">
   <button
    type="button"
    onClick={handleRefresh}
    disabled={sedangRefresh}
    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#c3cfdd] bg-[#f3f6fa] !text-[#2a3a52] transition hover:bg-[#e3e9f1] disabled:cursor-not-allowed"
    title="Muat ulang"
    aria-label="Muat ulang"
   >
    <RefreshCw className={`h-4 w-4 ${sedangRefresh ? "animate-spin" : ""}`} />
   </button>
   <button
    type="button"
    onClick={handleKeluar}
    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#c3cfdd] bg-[#f3f6fa] !text-[#2a3a52] transition hover:bg-[#f1dcd9] hover:!text-[#7a1d16] md:hidden"
    title="Keluar"
    aria-label="Keluar"
   >
    <LogOut className="h-4 w-4" />
   </button>
  </div>
 </div>
 <div className={halamanUploadNota ? "" : "mt-5"}>
 {!halamanUploadNota && <AntreanPersetujuanDeklarasi role={pengguna?.role} />}
 {pesanError && (
  <div className="mb-4 rounded-2xl border border-[#e3c3bf] bg-[#f1dcd9] px-4 py-3 text-sm font-bold text-[#7a1d16]">
   {pesanError}
  </div>
 )}
 {pesanSukses && (
  <div className="mb-4 rounded-2xl border border-[#b9d3c2] bg-[#d3e6da] px-4 py-3 text-sm font-bold text-[#1d5e3a]">
   {pesanSukses}
  </div>
 )}
 {totalNotaDitolak > 0 && (
  <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-[#e3c3bf] bg-[#f1dcd9] px-4 py-3 text-[#7a1d16] sm:flex-row sm:items-center">
   <div className="flex min-w-0 flex-1 items-start gap-3">
    <ReceiptText className="mt-0.5 h-5 w-5 shrink-0" />
    <div className="min-w-0">
     <div className="text-sm font-black">{totalNotaDitolak} nota ditolak</div>
     <div className="text-xs font-semibold leading-5">Periksa alasan pada daftar nota, upload nota revisi, lalu ajukan ulang deklarasi.</div>
    </div>
   </div>
   {!halamanUploadNota && (
    <button type="button" onClick={() => router.push("/hc/upload-nota")} className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-[#7a1d16] px-3 py-2 !text-xs !font-black !text-[#fbeeec]">
     Perbaiki sekarang <ArrowRight className="h-3.5 w-3.5" />
    </button>
   )}
  </div>
 )}
 {totalBuktiDitolak > 0 && (
  <div className="mb-4 flex items-start gap-3 rounded-2xl border border-[#e3c3bf] bg-[#f1dcd9] px-4 py-3 text-[#7a1d16]">
   <UploadCloud className="mt-0.5 h-5 w-5 shrink-0" />
   <div>
    <div className="text-sm font-black">{totalBuktiDitolak} bukti pengembalian ditolak</div>
    <div className="text-xs font-semibold leading-5">Upload ulang bukti pengembalian saldo sisa yang benar.</div>
   </div>
  </div>
 )}
 {!halamanUploadNota && (
 <div className="grid gap-4">
  <div id="saldo-aktif-dashboard" className="grid scroll-mt-24 grid-cols-2 gap-3 md:gap-4 lg:grid-cols-[1.5fr_1fr_1fr]">
   <button
    type="button"
    onClick={() => setRincianSaldoTerbuka(true)}
    className="col-span-2 flex min-w-0 flex-col gap-3 rounded-2xl bg-[#1d3456] lg:col-span-1 p-5 text-left !text-[#eef3fa] transition hover:bg-[#223d63]"
   >
    <div className="flex items-center justify-between gap-3">
     <span className="text-xs font-black text-[#a9bad3]">Total saldo aktif</span>
     <Wallet className="h-5 w-5 text-[#a9bad3]" />
    </div>
    <div className="break-words text-3xl font-black leading-none md:text-[34px]">{formatRupiah(totalSisaSaldoAktif)}</div>
    <div className="text-xs font-semibold text-[#c4d1e4]">
     dari {formatRupiah(ringkasDompet.ditransfer)} ditransfer · {ringkasDompet.berjalan} saldo berjalan
    </div>
    <div className="grid gap-1.5 sm:grid-cols-3 sm:gap-2">
     {[
      { label: "Makan", nominal: rincianSaldoAktif.makan },
      { label: "Transport", nominal: rincianSaldoAktif.transportasi },
      { label: "Laundry", nominal: rincianSaldoAktif.laundry },
     ].map((item) => (
      <div key={item.label} className="flex min-w-0 items-center justify-between gap-2 rounded-xl bg-[#2a4a72] px-3 py-2 sm:block">
       <div className="text-[11px] font-bold text-[#a9bad3]">{item.label}</div>
       <div className="text-sm font-black sm:truncate">
        {item.label === "Laundry" && item.nominal <= 0 ? "Tidak berlaku" : formatRupiah(item.nominal)}
       </div>
      </div>
     ))}
    </div>
    <div>
     <div className="h-1.5 overflow-hidden rounded-full bg-[#2a4a72]">
      <div className="h-full rounded-full bg-[#7fa8ea]" style={{ width: `${ringkasDompet.persen}%` }} />
     </div>
     <div className="mt-1.5 flex justify-between gap-2 text-[11px] font-bold text-[#c4d1e4]">
      <span>Terpakai {formatRupiah(ringkasDompet.terpakai)} ({ringkasDompet.persen}%)</span>
      <span className="text-[#a9bad3]">Lihat rincian</span>
     </div>
    </div>
   </button>
   <KartuKpi
    label="Total minus"
    nilai={<span className="text-[#7a1d16]">{formatRupiah(totalMinusSaldo)}</span>}
    ket="Kelebihan pemakaian dari nominal"
    ikon={<ReceiptText aria-hidden="true" />}
    nada="merah"
   />
   <KartuKpi
    label="Wajib dikembalikan"
    nilai={<span className="text-[#4b2a86]">{formatRupiah(totalMenungguPengembalian)}</span>}
    ket="Sisa saldo disetujui, kembalikan ke FA"
    ikon={<RotateCcw aria-hidden="true" />}
    nada="ungu"
   />
  </div>
  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
   {[
    { label: "Upload Nota", ket: `${totalNotaAktif} nota aktif`, ikon: <UploadCloud className="h-5 w-5" />, warna: "bg-[#dbe6f5] text-[#2457a8]", aksi: () => router.push("/hc/upload-nota") },
    { label: "Ajukan Deklarasi", ket: "Kirim nota ke admin", ikon: <Send className="h-5 w-5" />, warna: "bg-[#d3e6da] text-[#1d5e3a]", aksi: () => router.push("/hc/upload-nota") },
    { label: "Surat Tugas", ket: "Lihat STD saya", ikon: <FileText className="h-5 w-5" />, warna: "bg-[#ecdfbf] text-[#6e4a00]", aksi: () => router.push("/hc/surat-tugas-dinas-saya") },
    { label: "Riwayat", ket: `${riwayatDeklarasiUrut.length} deklarasi`, ikon: <History className="h-5 w-5" />, warna: "bg-[#e3dcf1] text-[#4b2a86]", aksi: () => router.push("/hc/riwayat") },
   ].map((item) => (
    <button
     key={item.label}
     type="button"
     onClick={item.aksi}
     className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#d3dce7] bg-[#f3f6fa] p-3 text-left transition hover:-translate-y-0.5 hover:border-[#c3cfdd]"
    >
     <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.warna}`}>{item.ikon}</span>
     <span className="min-w-0">
      <span className="block truncate text-sm font-black text-[#172235]">{item.label}</span>
      <span className="block truncate text-[11px] font-semibold text-[#4b5b72]">{item.ket}</span>
     </span>
    </button>
   ))}
  </div>
  <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
   <Panel judul="Saldo per perjalanan" sub={`${daftarSaldoAktif.length} saldo tercatat`}>
    <div className="flex flex-col gap-3 px-4 pb-4 md:px-[18px]">
     {daftarSaldoAktif.length === 0 ? (
      <div className="rounded-xl bg-[#edf1f6] px-4 py-8 text-center">
       <Wallet className="mx-auto mb-2 h-8 w-8 text-[#8a9ab0]" />
       <p className="text-sm font-black text-[#2a3a52]">Belum ada saldo aktif.</p>
       <p className="mt-1 text-xs font-semibold text-[#4b5b72]">Saldo muncul setelah FA upload bukti transfer.</p>
      </div>
     ) : (
      daftarSaldoAktif.map((saldo) => {
       const info = infoSaldo(saldo);
       return (
        <div key={saldo.id} className="rounded-xl border border-[#d3dce7] bg-[#edf1f6] p-4">
         <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
           <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm font-black text-[#172235]">{saldo.kode_deklarasi_aktif || `Saldo #${saldo.id}`}</strong>
            <span className="rounded-full bg-[#d6dfea] px-2 py-0.5 text-[11px] font-bold text-[#2a3a52]">{formatJenis(saldo.jenis_saldo)}</span>
           </div>
           <div className="mt-1 text-xs font-semibold text-[#4b5b72]">
            {teksAmanSettlement(saldo.lokasi)} · {rentangPendek(saldo.tanggal_mulai || saldo.tanggal_transfer, saldo.tanggal_selesai)}
           </div>
          </div>
          <Badge nada={info.nada}>{info.label}</Badge>
         </div>
         <div className="mt-3 flex items-end justify-between gap-3">
          <div>
           <div className="text-[11px] font-bold text-[#4b5b72]">{info.minus > 0 ? "Minus" : "Sisa saldo"}</div>
           <div className={`text-lg font-black ${info.minus > 0 ? "text-[#7a1d16]" : "text-[#172235]"}`}>
            {formatRupiah(info.minus > 0 ? info.minus : info.sisa)}
           </div>
          </div>
          <div className="text-right text-[11px] font-semibold text-[#4b5b72]">{info.jumlahNota} nota{info.jumlahDitolak > 0 ? ` · ${info.jumlahDitolak} ditolak` : ""}</div>
         </div>
         <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#d6dfea]">
          <div className={`h-full rounded-full ${info.minus > 0 ? "bg-[#b4342a]" : "bg-[#2457a8]"}`} style={{ width: `${info.persen}%` }} />
         </div>
         <div className="mt-1 text-[11px] font-semibold text-[#4b5b72]">
          Terpakai {formatRupiah(info.terpakai)} dari {formatRupiah(info.nominal)}
         </div>
         <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => router.push("/hc/upload-nota")} className="rounded-lg border border-[#c3cfdd] bg-[#f3f6fa] px-3 py-1.5 !text-xs !font-black !text-[#2a3a52] hover:bg-[#e3e9f1]">
           Lihat nota
          </button>
          {info.bisaUpload && (
           <button type="button" onClick={() => bukaModalUploadNota(saldo)} className="inline-flex items-center gap-1 rounded-lg bg-[#2457a8] px-3 py-1.5 !text-xs !font-black !text-[#eef3fa] hover:bg-[#1d4a91]">
            <UploadCloud className="h-3.5 w-3.5" /> Upload nota
           </button>
          )}
          {info.bisaAjukan && (
           <button type="button" disabled={sedangSelesai === saldo.id} onClick={() => void ajukanDeklarasi(saldo)} className="inline-flex items-center gap-1 rounded-lg bg-[#1d5e3a] px-3 py-1.5 !text-xs !font-black !text-[#eef6f0] disabled:opacity-60">
            <Send className="h-3.5 w-3.5" /> {saldo.status_deklarasi_aktif === "DITOLAK" ? "Ajukan ulang" : "Ajukan deklarasi"}
           </button>
          )}
          {info.bisaBukti && (
           <button type="button" onClick={() => bukaModalBuktiPengembalian(saldo)} className="inline-flex items-center gap-1 rounded-lg bg-[#4b2a86] px-3 py-1.5 !text-xs !font-black !text-[#f1ecfa]">
            <RotateCcw className="h-3.5 w-3.5" /> Bukti pengembalian
           </button>
          )}
         </div>
        </div>
       );
      })
     )}
    </div>
   </Panel>
   <div className="flex min-w-0 flex-col gap-4">
    <Panel judul="Perlu tindakan" sub={daftarTindakan.length ? `${daftarTindakan.length} hal menunggu Anda` : "Semua beres"}>
     <div className="flex flex-col gap-2 px-4 pb-4 md:px-[18px]">
      {daftarTindakan.length === 0 ? (
       <div className="flex items-center gap-2 rounded-xl bg-[#d3e6da] px-3 py-3 text-xs font-bold text-[#1d5e3a]">
        <CheckCircle2 className="h-4 w-4" /> Tidak ada yang perlu ditindaklanjuti.
       </div>
      ) : (
       daftarTindakan.map((item) => (
        <button key={item.id} type="button" onClick={item.aksi} className="flex w-full items-start gap-3 rounded-xl border border-[#d3dce7] bg-[#edf1f6] px-3 py-2.5 text-left hover:border-[#c3cfdd]">
         <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: WARNA_NADA[item.nada].teks }} />
         <span className="min-w-0 flex-1">
          <span className="block text-sm font-black text-[#172235]">{item.judul}</span>
          <span className="block truncate text-[11px] font-semibold text-[#4b5b72]">{item.isi}</span>
         </span>
         <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#8a9ab0]" />
        </button>
       ))
      )}
     </div>
    </Panel>
    <Panel
     judul="Riwayat terbaru"
     aksi={
      <button type="button" onClick={() => router.push("/hc/riwayat")} className="inline-flex items-center gap-1 !text-xs !font-black !text-[#2457a8]">
       Lihat semua <ArrowRight className="h-3.5 w-3.5" />
      </button>
     }
    >
     <div className="flex flex-col px-4 pb-3 md:px-[18px]">
      {riwayatDeklarasiUrut.length === 0 ? (
       <div className="rounded-xl bg-[#edf1f6] px-3 py-5 text-center text-xs font-bold text-[#4b5b72]">Belum ada riwayat deklarasi.</div>
      ) : (
       riwayatDeklarasiUrut.slice(0, 5).map((deklarasi) => (
        <button
         key={deklarasi.id}
         type="button"
         onClick={() => router.push(`/hc/deklarasi/detail/${deklarasi.id}`)}
         className="flex w-full items-center justify-between gap-3 border-b border-[#d3dce7] py-2.5 text-left last:border-b-0"
        >
         <span className="min-w-0">
          <span className="block truncate text-sm font-black text-[#172235]">{deklarasi.kode_deklarasi}</span>
          <span className="block truncate text-[11px] font-semibold text-[#4b5b72]">
           {tanggalPendek(deklarasi.tanggal_kegiatan)} · {formatRupiah(deklarasi.total_nominal)}
          </span>
         </span>
         <Badge nada={NADA_DEKLARASI[deklarasi.status] || "abu"}>{LABEL_DEKLARASI[deklarasi.status] || deklarasi.status}</Badge>
        </button>
       ))
      )}
     </div>
    </Panel>
   </div>
  </div>
 </div>
 )}
 <div className={halamanUploadNota ? "" : "hidden"}>
 <input
  ref={inputKameraHalaman}
  type="file"
  accept="image/*"
  capture="environment"
  hidden
  onChange={(event) => {
   const file = event.target.files?.[0];
   event.target.value = "";
   if (file && saldoTargetFoto.current) void bukaUploadDenganFile(saldoTargetFoto.current, file);
  }}
 />
 <input
  ref={inputGaleriHalaman}
  type="file"
  accept="image/*,.heic,.heif"
  hidden
  onChange={(event) => {
   const file = event.target.files?.[0];
   event.target.value = "";
   if (file && saldoTargetFoto.current) void bukaUploadDenganFile(saldoTargetFoto.current, file);
  }}
 />
 {saldoWebcam && (
  <JendelaWebcam
   onTutup={() => setSaldoWebcam(null)}
   onFoto={(file) => {
    const saldo = saldoWebcam;
    setSaldoWebcam(null);
    bukaUploadDenganFile(saldo, file);
   }}
  />
 )}
 {daftarSaldoAktif.length === 0 ? (
 <div className="rounded-3xl bg-white px-5 py-10 text-center">
 <Wallet className="mx-auto mb-3 h-10 w-10 text-[#a9bad3]" />
 <p className="text-sm font-black text-[#1a2638]">
 Belum ada saldo aktif.
 </p>
 <p className="mt-1 text-xs font-semibold text-[#6b7b92]">
 Saldo akan muncul setelah FA upload bukti transfer.
 </p>
 </div>
 ) : (
 <div className="grid gap-10">
 {daftarSaldoAktif.map((saldo, urutanSaldo) => {
 const idDeklarasi = Number(saldo.id_deklarasi_aktif || 0);
 const daftarNota = daftarNotaPerDeklarasi[idDeklarasi] || [];
 const sisaSaldo = normalisasiAngka(saldo.sisa_saldo);
 const dianggapMenungguPengembalian =
 saldo.status_saldo === "MENUNGGU_PENGEMBALIAN" ||
 (saldo.status_deklarasi_aktif === "DISETUJUI" &&
 sisaSaldo > 0);
 const bisaUploadNota =
 saldo.status_saldo !== "SELESAI" &&
 !dianggapMenungguPengembalian &&
 saldo.status_deklarasi_aktif !== "DISETUJUI" &&
 idDeklarasi > 0 &&
 statusDeklarasiBolehUpload(saldo.status_deklarasi_aktif);
 const bisaAjukanDeklarasi =
 saldo.status_saldo !== "SELESAI" &&
 !dianggapMenungguPengembalian &&
 saldo.status_deklarasi_aktif !== "DISETUJUI" &&
 !!saldo.id_deklarasi_aktif &&
 daftarNota.length > 0 &&
 (!!saldo.status_deklarasi_aktif
 ? ["DRAFT", "DITOLAK"].includes(
 saldo.status_deklarasi_aktif
 )
 : true);
 const bisaUploadBuktiPengembalian =
 dianggapMenungguPengembalian &&
 sisaSaldo > 0 &&
 saldo.status_bukti_pengembalian !== "DIAJUKAN";
 const modeRevisi = saldo.status_deklarasi_aktif === "DITOLAK";
 const teksTombolAjukan = modeRevisi
 ? "Ajukan Ulang Deklarasi"
 : "Ajukan Deklarasi";
 const nominalTransfer = normalisasiAngka(saldo.nominal_transfer);
 const terpakai = normalisasiAngka(saldo.total_penggunaan);
 const persenTerpakai = nominalTransfer > 0
  ? Math.min(100, Math.max(0, Math.round((terpakai / nominalTransfer) * 100)))
  : 0;
 const totalNominalNota = daftarNota.reduce(
  (total, nota) => total + normalisasiAngka(nota.nominal_final || nota.nominal_ocr),
  0
 );
 const bisaUbahNota =
  statusDeklarasiBolehUpload(saldo.status_deklarasi_aktif) &&
  saldo.status_saldo !== "SELESAI" &&
  !dianggapMenungguPengembalian &&
  saldo.status_deklarasi_aktif !== "DISETUJUI";
 const bolehKoreksiNominalNota =
  bisaUbahNota &&
  (pengguna?.role === "ADMIN" || pengguna?.role === "SUPER_ADMIN");
 const jenisTeks = teksAmanSettlement(formatJenis(saldo.jenis_saldo));
 const judulSaldo = [
  teksAmanSettlement(saldo.lokasi || jenisTeks),
  saldo.tanggal_mulai || saldo.tanggal_selesai
   ? rentangPendek(saldo.tanggal_mulai, saldo.tanggal_selesai)
   : "",
 ].filter(Boolean).join(", ");
 const statusTampil = (
  dianggapMenungguPengembalian
   ? "MENUNGGU PENGEMBALIAN"
   : saldo.status_deklarasi_aktif || saldo.status_saldo
 ).replace(/_/g, " ");
 const rincian = saldo.rincian_saldo;
 const pilihFoto = (sumber: "kamera" | "galeri") => {
  saldoTargetFoto.current = saldo;
  (sumber === "kamera" ? inputKameraHalaman : inputGaleriHalaman).current?.click();
 };
 const ringkasanSaldo = (
  <>
   <div className="flex items-baseline justify-between gap-3">
    <span className="text-xs font-bold text-[#a9bad3]">{sisaSaldo < 0 ? "Minus saldo" : "Sisa saldo"}</span>
    <span className="text-xs font-bold text-[#a9bad3]">dari {formatRupiah(nominalTransfer)}</span>
   </div>
   <div className={`mt-1.5 text-[30px] font-black leading-none lg:text-[32px] ${sisaSaldo < 0 ? "text-[#ffb4ab]" : ""}`}>
    {formatRupiah(sisaSaldo)}
   </div>
   <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#2a4a72]">
    <div className="h-full rounded-full bg-[#7fa8ea]" style={{ width: `${persenTerpakai}%` }} />
   </div>
   {rincian && saldo.jenis_saldo === "PERJALANAN_DINAS" && (
    <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] font-bold text-[#c4d1e4]">
     {normalisasiAngka(rincian.makan) > 0 && <span>Makan {formatRupiah(rincian.makan)}</span>}
     {normalisasiAngka(rincian.transportasi) > 0 && <span>Transport {formatRupiah(rincian.transportasi)}</span>}
     {normalisasiAngka(rincian.laundry) > 0 && <span>Laundry {formatRupiah(rincian.laundry)}</span>}
    </div>
   )}
   <div className="mt-1.5 text-xs font-bold text-[#c4d1e4]">
    Terpakai {formatRupiah(terpakai)} dari {formatRupiah(nominalTransfer)}
   </div>
  </>
 );
 const tombolAjukan = (kelas: string) => (
  <button
   type="button"
   disabled={sedangSelesai === saldo.id || !bisaAjukanDeklarasi}
   onClick={() => ajukanDeklarasi(saldo)}
   className={`inline-flex items-center justify-center gap-2 border-0 bg-[#1d5e3a] font-black !text-[#eef6f0] transition hover:bg-[#174d30] disabled:cursor-not-allowed disabled:opacity-50 ${kelas}`}
  >
   {sedangSelesai === saldo.id ? (
    <RefreshCw className="h-4 w-4 animate-spin" />
   ) : (
    <CheckCircle2 className="h-4 w-4" />
   )}
   {teksTombolAjukan}
  </button>
 );
 const tombolBuktiPengembalian = (
  <button
   type="button"
   disabled={!bisaUploadBuktiPengembalian}
   onClick={() => bukaModalBuktiPengembalian(saldo)}
   className="inline-flex h-[54px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#4b2a86] px-4 !text-sm !font-black !text-white transition hover:bg-[#3d2270] disabled:cursor-not-allowed disabled:opacity-50"
  >
   <UploadCloud className="h-5 w-5" />
   {saldo.status_bukti_pengembalian === "DITOLAK"
    ? "Upload Ulang Bukti"
    : saldo.status_bukti_pengembalian === "DIAJUKAN"
     ? "Menunggu Koreksi"
     : "Upload Bukti Pengembalian"}
  </button>
 );
 const fotoKecilNota = (nota: DataNota, kelas: string) => (
  <button
   type="button"
   onClick={() => bukaFile(nota.path_file)}
   aria-label="Buka foto nota"
   title="Klik foto untuk melihat nota"
   className={`block shrink-0 overflow-hidden rounded-xl border border-[#dce5ef] bg-white ${kelas}`}
  >
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img
    src={urlFileApi(apiUrl, nota.path_file)}
    alt=""
    loading="lazy"
    onError={(event) => {
     event.currentTarget.style.visibility = "hidden";
    }}
    className="h-full w-full object-contain"
   />
  </button>
 );
 const panelAksiNota = (nota: DataNota, nomorNota: number) => (
  <div className="flex flex-wrap items-center gap-1.5">
   <button
    type="button"
    onClick={() => void unduhNota(nota, nomorNota)}
    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#c5d5ec] bg-white px-2.5 !text-xs !font-black !text-[#2457a8]"
   >
    <Download className="h-3.5 w-3.5" /> Unduh Nota
   </button>
   {bisaUbahNota && (
    <>
     {bolehKoreksiNominalNota && nota.status_verifikasi !== "DIVERIFIKASI" && (
     <div className="flex items-center gap-1 rounded-lg border border-[#ecdfbf] bg-white p-1">
      <input
       type="text"
       inputMode="numeric"
       value={nominalOcrManualDashboard[nota.id] || ""}
       onChange={(event) => handleInputOcrManualDashboard(nota.id, event.target.value)}
       placeholder="Koreksi nominal"
       className="h-8 w-24 rounded-md px-2 text-xs font-black text-[#1a2638] outline-none"
      />
      <button
       type="button"
       onClick={() => handleSimpanOcrManualDashboard(nota, nomorNota)}
       disabled={sedangSimpanOcrManualDashboard === nota.id}
       className="h-8 rounded-md bg-[#2457a8] px-2.5 !text-xs !font-black !text-white disabled:opacity-60"
      >
       {sedangSimpanOcrManualDashboard === nota.id ? "..." : "Simpan"}
      </button>
     </div>
     )}
     {nota.status_verifikasi !== "DIVERIFIKASI" && (
      <>
       <label
        className={`inline-flex h-9 cursor-pointer items-center rounded-lg border border-[#c5d5ec] bg-white px-3 text-xs font-black text-[#2457a8] ${
         sedangProsesNotaId === nota.id ? "pointer-events-none opacity-60" : ""
        }`}
        title="Ganti foto nota, nominal dibaca ulang otomatis"
       >
        {sedangProsesNotaId === nota.id ? "Memproses..." : nota.status_verifikasi === "DITOLAK" ? "Upload Revisi" : "Ganti foto"}
        <input
         type="file"
         accept="image/*,.heic,.heif"
         hidden
         disabled={sedangProsesNotaId === nota.id}
         onChange={(event) => {
          const fileDipilih = event.target.files?.[0];
          event.target.value = "";
          void handleGantiFotoNota(nota, nomorNota, fileDipilih);
         }}
        />
       </label>
       <button
        type="button"
        disabled={sedangProsesNotaId === nota.id}
        onClick={() => void handleHapusNotaKaryawan(nota, nomorNota)}
        className="h-9 rounded-lg border border-[#e3c3bf] bg-white px-3 !text-xs !font-black !text-[#7a1d16] disabled:opacity-60"
       >
        Hapus
       </button>
      </>
     )}
    </>
   )}
  </div>
 );
 return (
 <div key={saldo.id}>
  {/* HP: header navy penuh */}
  <div className={`-mx-4 bg-[#1d3456] px-5 pb-6 pt-5 text-[#eef3fa] md:mx-0 md:rounded-3xl lg:hidden ${urutanSaldo === 0 ? "-mt-5 md:mt-0" : ""}`}>
   <div className="flex items-start justify-between gap-3">
    <div className="min-w-0">
     <div className="text-xs font-bold text-[#a9bad3]">Saldo #{saldo.id} · {jenisTeks}</div>
     <h2 className="mt-0.5 text-xl font-black leading-tight">{judulSaldo}</h2>
    </div>
    <div className="flex shrink-0 items-center gap-2">
     <span className="rounded-full bg-[#2a4a72] px-2.5 py-1 text-[11px] font-black text-[#cfe0f7]">{statusTampil}</span>
     <button
      type="button"
      onClick={handleRefresh}
      disabled={sedangRefresh}
      aria-label="Muat ulang"
      className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2a4a72] !text-[#cfe0f7]"
     >
      <RefreshCw className={`h-4 w-4 ${sedangRefresh ? "animate-spin" : ""}`} />
     </button>
    </div>
   </div>
   <div className="mt-4">{ringkasanSaldo}</div>
  </div>

  {/* PC: judul + Ajukan Deklarasi */}
  <div className="mb-5 hidden items-end justify-between gap-4 lg:flex">
   <div className="min-w-0">
    <div className="text-[12.5px] font-bold text-[#6b7b92]">
     Saldo #{saldo.id} · {jenisTeks} · {saldo.kode_deklarasi_aktif || "Deklarasi aktif"}
    </div>
    <h2 className="mt-1 text-[26px] font-black leading-tight text-[#1a2638]">{judulSaldo}</h2>
   </div>
   <div className="flex shrink-0 items-center gap-2">
    <span className="rounded-full bg-[#dbe6f5] px-3 py-1 text-[11px] font-black text-[#2457a8]">{statusTampil}</span>
    <button
     type="button"
     onClick={handleRefresh}
     disabled={sedangRefresh}
     aria-label="Muat ulang"
     className="flex h-[46px] w-[46px] items-center justify-center rounded-xl border border-[#c5d5ec] bg-white !text-[#2457a8]"
    >
     <RefreshCw className={`h-4 w-4 ${sedangRefresh ? "animate-spin" : ""}`} />
    </button>
    {!dianggapMenungguPengembalian && tombolAjukan("h-[46px] rounded-xl px-5 text-[14.5px]")}
   </div>
  </div>

  <div className="mt-5 lg:mt-0 lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-6">
   <div className="flex flex-col gap-4">
    <div className="hidden rounded-[18px] bg-[#1d3456] p-[22px] text-[#eef3fa] lg:block">{ringkasanSaldo}</div>

    {dianggapMenungguPengembalian && (
     <div className="rounded-2xl bg-[#ece4f6] p-4 text-[#4b2a86]">
      <p className="text-sm font-black">Wajib mengembalikan sisa saldo {formatRupiah(saldo.sisa_saldo)}</p>
      <p className="mt-1 text-xs font-semibold leading-5">
       Upload bukti pengembalian berupa foto. Setelah disetujui Admin / FA, saldo menjadi SELESAI.
      </p>
      {saldo.path_file_bukti_pengembalian && (
       <button
        type="button"
        onClick={() => bukaFile(saldo.path_file_bukti_pengembalian)}
        className="mt-2 text-xs font-black !text-[#4b2a86] underline"
       >
        Lihat bukti: {ambilNamaFile(saldo.path_file_bukti_pengembalian)}
       </button>
      )}
      {saldo.status_bukti_pengembalian === "DITOLAK" && (
       <p className="mt-2 text-xs font-bold text-[#7a1d16]">
        Alasan bukti ditolak: {saldo.alasan_bukti_pengembalian_ditolak || "-"}
       </p>
      )}
      {saldo.status_bukti_pengembalian === "DIAJUKAN" && (
       <p className="mt-2 text-xs font-bold">Bukti sudah diupload, menunggu koreksi Admin / FA.</p>
      )}
      <div className="mt-3">{tombolBuktiPengembalian}</div>
     </div>
    )}
    {saldo.status_saldo === "MELEBIHI_NOMINAL" && (
     <div className="rounded-2xl bg-[#f1dcd9] p-4 text-[#7a1d16]">
      <p className="text-sm font-black">Penggunaan melebihi saldo sebesar {formatRupiah(Math.abs(sisaSaldo))}</p>
      <p className="mt-1 text-xs font-semibold leading-5">
       Tidak perlu upload bukti pengembalian. Kelebihan penggunaan tercatat otomatis.
      </p>
     </div>
    )}

    {!dianggapMenungguPengembalian && (
     <>
      {/* HP: Tambah nota */}
      <div className="lg:hidden">
       <div className="mb-2.5 text-xs font-black uppercase tracking-[0.08em] text-[#4b5b72]">
        {modeRevisi ? "Upload nota revisi" : "Tambah nota"}
       </div>
       <div className="grid grid-cols-2 gap-2.5">
        <button
         type="button"
         disabled={!bisaUploadNota}
         onClick={() => pilihFoto("kamera")}
         className="inline-flex h-[54px] items-center justify-center gap-2 rounded-[14px] bg-[#2457a8] !text-sm !font-black !text-white transition hover:bg-[#1d4a91] disabled:cursor-not-allowed disabled:opacity-50"
        >
         <Camera className="h-5 w-5" /> Foto nota
        </button>
        <button
         type="button"
         disabled={!bisaUploadNota}
         onClick={() => pilihFoto("galeri")}
         className="inline-flex h-[54px] items-center justify-center gap-2 rounded-[14px] bg-white !text-sm !font-black !text-[#2457a8] shadow-[inset_0_0_0_1.5px_#c5d5ec] transition hover:bg-[#eaf2ff] disabled:cursor-not-allowed disabled:opacity-50"
        >
         <IkonGaleri className="h-5 w-5" /> Dari galeri
        </button>
       </div>
      </div>

      {/* PC: tarik-lepas */}
      <div
       onDragOver={(event) => {
        event.preventDefault();
        if (bisaUploadNota) setSaldoDiatasDrop(saldo.id);
       }}
       onDragLeave={() => setSaldoDiatasDrop(null)}
       onDrop={(event) => {
        event.preventDefault();
        setSaldoDiatasDrop(null);
        const file = event.dataTransfer.files?.[0];
        if (file && bisaUploadNota) bukaUploadDenganFile(saldo, file);
       }}
       className={`hidden min-h-[300px] flex-1 flex-col items-center justify-center gap-3 rounded-[18px] border-2 border-dashed p-[22px] text-center transition lg:flex ${
        saldoDiatasDrop === saldo.id ? "border-[#2457a8] bg-[#eaf2ff]" : "border-[#a9c0e0] bg-[#f5f8fc]"
       } ${bisaUploadNota ? "" : "opacity-60"}`}
      >
       <UploadCloud className="h-10 w-10 text-[#2457a8]" strokeWidth={1.8} />
       <strong className="text-base font-black text-[#1a2638]">
        {bisaUploadNota ? (modeRevisi ? "Tarik foto nota revisi ke sini" : "Tarik foto nota ke sini") : "Nota tidak bisa ditambah"}
       </strong>
       <span className="text-[12.5px] font-semibold leading-5 text-[#4b5b72]">
        {bisaUploadNota
         ? "Foto otomatis dirapikan lalu nominalnya dibaca."
         : "Deklarasi sudah diajukan. Nota bisa ditambah lagi bila deklarasi ditolak."}
       </span>
       <div className="mt-1.5 flex gap-2.5">
        <button
         type="button"
         disabled={!bisaUploadNota}
         onClick={() => pilihFoto("galeri")}
         className="flex h-11 items-center gap-2 rounded-xl bg-[#2457a8] px-4 !text-[13.5px] !font-black !text-white transition hover:bg-[#1d4a91] disabled:cursor-not-allowed"
        >
         <IkonGaleri className="h-4 w-4" /> Pilih file
        </button>
        {bisaWebcam && (
         <button
          type="button"
          disabled={!bisaUploadNota}
          onClick={() => setSaldoWebcam(saldo)}
          className="flex h-11 items-center gap-2 rounded-xl bg-white px-4 !text-[13.5px] !font-black !text-[#2457a8] shadow-[inset_0_0_0_1.5px_#c5d5ec] disabled:cursor-not-allowed"
         >
          <Video className="h-4 w-4" /> Pakai webcam
         </button>
        )}
       </div>
      </div>
     </>
    )}
   </div>

   <section className="mt-6 flex min-w-0 flex-col lg:mt-0 lg:rounded-[18px] lg:bg-white lg:p-[22px]">
    <div className="mb-1 flex items-baseline justify-between gap-3">
     <h3 className="text-xs font-black uppercase tracking-[0.08em] text-[#4b5b72] lg:text-[17px] lg:normal-case lg:tracking-normal lg:text-[#1a2638]">
      Nota terupload
     </h3>
     <span className="text-xs font-bold text-[#6b7b92] lg:text-[12.5px]">
      {daftarNota.length} nota · {formatRupiah(totalNominalNota)}
     </span>
    </div>
    {daftarNota.length === 0 ? (
     <div className="py-6 text-center text-sm font-bold text-[#6b7b92]">
      Belum ada nota. {bisaUploadNota ? "Foto nota pertama Anda." : ""}
     </div>
    ) : (
     <>
      {/* Kartu nota; aksi utama selalu tampak */}
      <div className="grid gap-3 lg:hidden">
       {daftarNota.map((nota, index) => {
        const nomorNota = index + 1;
        const status = statusTampilNota(nota);
        return (
         <article key={nota.id} className="rounded-2xl border border-[#dce5ef] bg-white p-3 shadow-[0_4px_14px_rgba(26,38,56,0.045)]">
          <div className="flex min-w-0 items-center gap-3">
           {fotoKecilNota(nota, "h-[68px] w-[54px]")}
           <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-2">
             <strong className="text-sm font-black text-[#1a2638]">Nota {nomorNota}</strong>
             <span className={`rounded-full px-2.5 py-1 text-[10.5px] font-black ${status.kelas}`}>{status.teks}</span>
            </div>
            <div className="truncate text-xs font-bold text-[#43536a]">{formatKategori(nota.kategori_nota)}</div>
            <div className="mt-1 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
             <span className="min-w-0 truncate text-xs font-medium text-[#718096]">{keteranganNota(nota)}</span>
             <strong className="shrink-0 whitespace-nowrap text-xs font-black text-[#1a2638]">{formatRupiah(nota.nominal_final || nota.nominal_ocr)}</strong>
            </div>
           </div>
          </div>
          {nota.status_verifikasi === "DITOLAK" && (
           <p className="mt-3 rounded-xl bg-[#fdf0ee] px-3 py-2 text-xs font-bold leading-5 text-[#7a1d16]">
            Alasan ditolak: {nota.alasan_koreksi || "-"}
           </p>
          )}
          <div className="mt-3 border-t border-[#e5ebf3] pt-3">{panelAksiNota(nota, nomorNota)}</div>
         </article>
        );
       })}
      </div>

      {/* PC: tabel nota */}
      <table className="hidden w-full border-collapse text-center text-[13.5px] lg:table">
       <thead>
        <tr className="text-xs font-black text-[#6b7b92]">
         {["Nota", "Kategori", "Keterangan", "Nominal", "Status", "Aksi"].map((judul) => (
          <th key={judul} className="border-b border-[#e1e8f1] px-2 py-2.5 text-center font-black">{judul}</th>
         ))}
        </tr>
       </thead>
       <tbody>
        {daftarNota.map((nota, index) => {
         const nomorNota = index + 1;
         const status = statusTampilNota(nota);
         return (
          <tr key={nota.id} className={nota.status_verifikasi === "DITOLAK" ? "bg-[#fbf1ef]" : ""}>
            <td className="border-b border-[#eef2f7] px-2 py-3">
             {fotoKecilNota(nota, "mx-auto h-11 w-9")}
            </td>
            <td className="border-b border-[#eef2f7] px-2 py-3 font-black text-[#1a2638]">{formatKategori(nota.kategori_nota)}</td>
            <td className="border-b border-[#eef2f7] px-2 py-3 text-[#4b5b72]">
             {keteranganNota(nota)}
             {nota.status_verifikasi === "DITOLAK" && (
              <div className="mt-1 text-xs font-bold text-[#7a1d16]">Alasan ditolak: {nota.alasan_koreksi || "-"}</div>
             )}
            </td>
            <td className="border-b border-[#eef2f7] px-2 py-3 font-black text-[#1a2638]">{formatRupiah(nota.nominal_final || nota.nominal_ocr)}</td>
            <td className="border-b border-[#eef2f7] px-2 py-3">
             <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${status.kelas}`}>{status.teks}</span>
            </td>
            <td className="min-w-[290px] border-b border-[#eef2f7] px-2 py-3">
             {panelAksiNota(nota, nomorNota)}
            </td>
           </tr>
         );
        })}
       </tbody>
      </table>
     </>
    )}
    <p className="mt-auto hidden pt-4 text-center text-xs font-semibold text-[#6b7b92] lg:block">
     Setelah diajukan: Admin HC → GL R&amp;D → Section Head → PJO → FA
    </p>
   </section>
  </div>

  {/* HP: Ajukan Deklarasi */}
  {!dianggapMenungguPengembalian && (
   <div className="mt-6 flex flex-col gap-2 lg:hidden">
    {tombolAjukan("h-[50px] w-full rounded-[14px] text-[15px]")}
    <span className="text-center text-[11.5px] font-semibold text-[#6b7b92]">
     Setelah diajukan: Admin HC → GL R&amp;D → Section Head → PJO → FA
    </span>
   </div>
  )}
 </div>
 );
 })}
 </div>
 )}
 </div>
 </div>
 </section>
 {rincianSaldoTerbuka && (
  <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
   <div className="w-full max-w-lg rounded-[30px] bg-white p-6 shadow-2xl">
    <div className="flex items-start justify-between gap-4">
     <div>
      <h2 className="text-xl font-black text-slate-950">Rincian Saldo Aktif</h2>
      <p className="mt-1 text-sm font-semibold text-slate-500">Rincian alokasi biaya perjalanan dinas aktif.</p>
     </div>
     <button type="button" onClick={() => setRincianSaldoTerbuka(false)} className="rounded-xl bg-slate-100 p-2 text-slate-500"><X className="h-5 w-5" /></button>
    </div>
    <div className="mt-5 grid gap-3">
     {[
      ["Uang Makan", rincianSaldoAktif.makan],
      ["Transportasi", rincianSaldoAktif.transportasi],
      ["Laundry", rincianSaldoAktif.laundry],
     ].map(([label, nominal]) => (
      <div key={String(label)} className="flex items-center justify-between gap-4 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-4">
       <span className="text-sm font-black text-slate-700">{label}</span>
       <span className="text-base font-black text-slate-950">{formatRupiah(nominal)}</span>
      </div>
     ))}
    </div>
    <div className="mt-4 rounded-2xl bg-blue-50 px-4 py-3 text-xs font-bold leading-5 text-blue-700">
     Laundry hanya berlaku untuk perjalanan atau training dengan durasi minimal 3 hari.
    </div>
    <button type="button" onClick={() => setRincianSaldoTerbuka(false)} className="mt-5 w-full rounded-2xl bg-blue-600 px-5 py-3 text-sm font-black text-white">Tutup</button>
   </div>
  </div>
 )}
 {saldoDipilih && (
 <div className="fixed inset-0 z-[210] flex items-start md:items-start sm:items-center justify-center bg-slate-950/60 px-4 py-6 backdrop-blur-sm overflow-y-auto overscroll-contain px-3 py-4">
 <div className="w-full max-w-3xl rounded-[32px] bg-white p-5 shadow-2xl sm:p-6">
 <div className="flex items-start justify-between gap-4">
 <div>
 <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#eaf2ff] px-3 py-1 text-xs font-black uppercase tracking-[0.16em] text-[#0868f6]">
 <UploadCloud className="h-3.5 w-3.5" />
 {saldoDipilih.status_deklarasi_aktif === "DITOLAK"
 ? "Upload Nota Revisi"
 : "Upload Nota"}
 </div>
 <h2 className="text-xl font-black text-slate-950">
 {hasilUploadNota ? "Periksa Nota" : "Pilih Kategori Nota"}
 </h2>
 <p className="mt-1 text-sm font-semibold text-slate-500">
 {teksAmanSettlement(saldoDipilih.kode_deklarasi_aktif || "Deklarasi Aktif")}{" • "}
 {teksAmanSettlement(formatJenis(saldoDipilih.jenis_saldo))}{" • Sisa saldo "}
 {formatRupiah(saldoDipilih.sisa_saldo)}
 </p>
 </div>
 <button
 type="button"
 onClick={tutupModalUploadNota}
 disabled={sedangUpload}
 className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-50 text-slate-500 transition hover:bg-[#eaf2ff] hover:text-[#0868f6] disabled:cursor-not-allowed disabled:opacity-60"
 >
 <X className="h-5 w-5" />
 </button>
 </div>
 {(() => {
 

 



 




 const semuaNotaUntukModalRevisi =
 daftarNotaPerDeklarasi[
 Number(saldoDipilih?.id_deklarasi_aktif)
 ] || [];

 const daftarNotaUntukRevisi = semuaNotaUntukModalRevisi.filter(
 (nota: DataNota) => nota.status_verifikasi === "DITOLAK"
 );

 const daftarNotaDitolak = daftarNotaUntukRevisi;

const indexNotaRevisiDipilih =
 daftarNotaUntukRevisi.findIndex(
 (nota) => String(nota.id) === notaRevisiDipilih
 );

 const nomorNotaRevisiDipilih =
 indexNotaRevisiDipilih >= 0
 ? indexNotaRevisiDipilih + 1
 : 0;

 if (hasilUploadNota) {
 return (
 <div className="mt-5 grid gap-4">
 {pesanError && (
 <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{pesanError}</div>
 )}
 <div className="rounded-2xl bg-[#1d3456] p-5 text-[#eef3fa]">
 <span className={`rounded-full px-3 py-1 text-[11px] font-black ${hasilUploadNota.nominal > 0 ? "bg-[#d3e6da] text-[#1d5e3a]" : "bg-[#ecdfbf] text-[#6e4a00]"}`}>
 {hasilUploadNota.nominal > 0 ? "Nominal terbaca otomatis" : "Nominal belum terbaca, isi manual"}
 </span>
 <div className="mt-3 text-xs font-bold text-[#a9bad3]">Nominal nota</div>
 <div className="text-3xl font-black">{formatRupiah(hasilUploadNota.nominal)}</div>
 <div className="mt-1 text-xs font-semibold text-[#c4d1e4]">
 {formatKategori(kategoriDipilih || null)} · tersimpan di {teksAmanSettlement(saldoDipilih.kode_deklarasi_aktif || "deklarasi aktif")}
 </div>
 </div>
 <div>
 <label htmlFor="nominal_koreksi_upload" className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-slate-500">
 Nominal (ubah bila salah baca)
 </label>
 <input
 id="nominal_koreksi_upload"
 inputMode="numeric"
 value={nominalKoreksiUpload}
 onChange={(event) => setNominalKoreksiUpload(event.target.value.replace(/[^\d]/g, ""))}
 placeholder="Contoh: 85000"
 className="h-12 w-full rounded-2xl border border-[#c5d5ec] bg-white px-4 text-base font-black text-slate-900 outline-none focus:border-[#2457a8]"
 />
 </div>
 <div className="grid gap-3 sm:grid-cols-2">
 <button
 type="button"
 disabled={sedangKoreksiUpload}
 onClick={() => void simpanKoreksiUploadNota(true)}
 className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-[#c5d5ec] bg-white text-sm font-black text-[#2457a8] disabled:opacity-60"
 >
 Simpan &amp; foto nota berikutnya
 </button>
 <button
 type="button"
 disabled={sedangKoreksiUpload}
 onClick={() => void simpanKoreksiUploadNota(false)}
 className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#2457a8] text-sm font-black !text-white disabled:opacity-60"
 >
 {sedangKoreksiUpload ? <RefreshCw className="h-4 w-4 animate-spin" /> : null}
 Selesai
 </button>
 </div>
 </div>
 );
 }

 return (

 <form onSubmit={uploadNota} className="mt-5 grid gap-4">
 {pesanError && (
 <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
 {pesanError}
 </div>
 )}
 {pesanSukses && (
 <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
 {pesanSukses}
 </div>
 )}
 {saldoDipilih?.status_deklarasi_aktif === "DITOLAK" && (
 <div className="rounded-2xl border border-red-100 bg-red-50 p-4">
 <div className="mb-3 text-xs font-black uppercase tracking-[0.15em] text-red-600">
 Upload Semua Revisi Nota
 </div>

 <div className="mb-3 rounded-xl bg-white px-3 py-2 text-xs font-bold text-red-700">
 Total nota ditolak:{" "}
 {daftarNotaUntukRevisi.length}{" "}
 nota
 </div>

 <div className="grid max-h-[300px] gap-3 overflow-y-auto pr-1">
 {daftarNotaUntukRevisi.map((nota, index) => {
 const nomorNota = index + 1;
 const kategoriAktif =
 kategoriRevisiBatch[nota.id] || nota.kategori_nota;

 return (
 <div
 key={nota.id}
 className="rounded-2xl border border-red-100 bg-white p-3"
 >
 <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-black sm:text-sm">
 <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-black text-red-700">
 Nota {nomorNota}
 </span>

 <span>{formatKategori(nota.kategori_nota)}</span>
 <span className="text-slate-400">•</span>
 <span>{formatRupiah(nota.nominal_final)}</span>
 </div>

 <div className="mb-3 truncate text-[11px] font-semibold text-slate-500">
 File lama: {ambilNamaFile(nota.path_file)}
 </div>

 <div className="mb-3 grid gap-2 sm:grid-cols-3">
 {daftarKategoriBerdasarkanSaldo(saldoDipilih).map(
 (kategori) => (
 <button
 key={kategori.value}
 type="button"
 onClick={() =>
 ubahKategoriRevisiBatch(
 nota.id,
 kategori.value
 )
 }
 className={`rounded-2xl border px-3 py-2 text-left text-xs font-black transition ${
 kategoriAktif === kategori.value
 ? "border-red-300 bg-red-50 text-red-700"
 : "border-slate-100 bg-slate-50 text-slate-700 hover:bg-red-50"
 }`}
 >
 {kategori.label}
 </button>
 )
 )}
 </div>

 
 {saldoDipilih?.jenis_saldo === "UANG_OPERASIONAL" && (
 <div className="mt-3 grid gap-3 rounded-2xl border border-cyan-100 bg-cyan-50/70 p-3 sm:grid-cols-2">
 <div className="sm:col-span-2">
 <div className="inline-flex rounded-full bg-cyan-100 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-cyan-700">
 Data Settlement Revisi Nota
 </div>
 </div>

 <div>
 <label className="mb-1 block text-[10px] font-black uppercase tracking-[0.14em] text-cyan-700">
 Nama Barang / Jasa
 </label>
 <input
 type="text"
 value={barangJasaRevisiBatch[String(nota.id)] || ""}
 onChange={(event) =>
 setBarangJasaRevisiBatch((prev) => ({
 ...prev,
 [String(nota.id)]: event.target.value,
 }))
 }
 placeholder="Contoh: Konsumsi meeting"
 className="w-full rounded-xl border border-cyan-100 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-cyan-300"
 />
 </div>

 <div>
 <label className="mb-1 block text-[10px] font-black uppercase tracking-[0.14em] text-cyan-700">
 Item
 </label>
 <input
 type="number"
 min="1"
 value={jumlahItemSettlementRevisiBatch[String(nota.id)] || "1"}
 onChange={(event) =>
 setJumlahItemSettlementRevisiBatch((prev) => ({
 ...prev,
 [String(nota.id)]: event.target.value,
 }))
 }
 placeholder="Contoh: 5"
 className="w-full rounded-xl border border-cyan-100 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-cyan-300"
 />
 </div>

 <div>
 <label className="mb-1 block text-[10px] font-black uppercase tracking-[0.14em] text-cyan-700">
 PIC
 </label>
 <input
 type="text"
 value={picSettlementRevisiBatch[String(nota.id)] || ""}
 onChange={(event) =>
 setPicSettlementRevisiBatch((prev) => ({
 ...prev,
 [String(nota.id)]: event.target.value,
 }))
 }
 placeholder="Contoh: Daniel"
 className="w-full rounded-xl border border-cyan-100 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-cyan-300"
 />
 </div>

 <div>
 <label className="mb-1 block text-[10px] font-black uppercase tracking-[0.14em] text-cyan-700">
 Keterangan
 </label>
 <input
 type="text"
 value={keteranganSettlementRevisiBatch[String(nota.id)] || ""}
 onChange={(event) =>
 setKeteranganSettlementRevisiBatch((prev) => ({
 ...prev,
 [String(nota.id)]: event.target.value,
 }))
 }
 placeholder="Keterangan per nota"
 className="w-full rounded-xl border border-cyan-100 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-cyan-300"
 />
 </div>
 </div>
 )}

{saldoDipilih?.jenis_saldo === "PERJALANAN_DINAS" && (kategoriAktif === "MAKAN" || kategoriAktif === "TRANSPORTASI") && (
 <div className="mb-3">
 <label className="mb-1 block text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">
 {kategoriAktif === "MAKAN" ? "Waktu makan" : "Tujuan atau rute transportasi"}
 </label>
 {kategoriAktif === "MAKAN" ? (
 <select value={keteranganSettlementRevisiBatch[String(nota.id)] || ""} onChange={(event) => setKeteranganSettlementRevisiBatch((prev) => ({ ...prev, [String(nota.id)]: event.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800">
 <option value="">Pilih waktu makan</option><option value="Pagi">Pagi</option><option value="Siang">Siang</option><option value="Malam">Malam</option>
 </select>
 ) : (
 <input type="text" value={keteranganSettlementRevisiBatch[String(nota.id)] || ""} onChange={(event) => setKeteranganSettlementRevisiBatch((prev) => ({ ...prev, [String(nota.id)]: event.target.value }))} placeholder="Contoh: Kantor ke bandara" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800" />
 )}
 </div>
 )}

<input
 id={`file_revisi_batch_${nota.id}`}
 type="file"
 accept="image/*,.heic,.heif"
 onChange={(event) =>
 void ubahFileRevisiBatch(nota.id, event)
 }
 className="block w-full cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 outline-none file:mr-3 file:border-0 file:bg-red-600 file:px-3 file:py-3 file:text-xs file:font-black file:text-white hover:file:bg-red-700 sm:text-sm sm:file:px-4 sm:file:text-sm"
 />

 <p className="mt-2 text-xs font-semibold text-slate-500">
 {fileRevisiBatch[nota.id]
 ? fileRevisiBatch[nota.id]?.name
 : `Belum ada file revisi Nota ${nomorNota}.`}
 </p>
 </div>
 );
 })}
 </div>

 <button
 type="button"
 onClick={uploadSemuaNotaRevisiBatch}
 disabled={sedangUpload}
 className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-5 py-3 text-sm font-black text-white shadow-lg shadow-red-100 transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
 >
 {sedangUpload ? (
 <RefreshCw className="h-4 w-4 animate-spin" />
 ) : (
 <UploadCloud className="h-4 w-4" />
 )}
 Upload Semua Revisi Nota
 </button>

 <p className="mt-3 text-xs font-bold leading-5 text-red-600">
 Pilih file revisi untuk nota yang ditolak, lalu klik Upload Semua Revisi Nota. OCR diproses satu per satu.
 </p>
 </div>
 )}

 <div
 className={
 saldoDipilih.status_deklarasi_aktif === "DITOLAK"
 ? "hidden"
 : saldoDipilih.jenis_saldo === "UANG_OPERASIONAL"
 ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
 : "grid gap-3 sm:grid-cols-3"
 }
 >
 {daftarKategoriBerdasarkanSaldo(saldoDipilih).map(
 (kategori) => (
 <button
 key={kategori.value}
 type="button"
 onClick={() => setKategoriDipilih(kategori.value)}
 className={`rounded-3xl border p-4 text-left transition ${
 kategoriDipilih === kategori.value
 ? "border-[#a9c6ee] bg-[#eaf2ff] text-[#0868f6]"
 : "border-slate-100 bg-slate-50 text-slate-700 hover:bg-[#eaf2ff]"
 }`}
 >
 <p className="text-sm font-black">{kategori.label}</p>
 <p className="mt-1 text-xs font-semibold leading-5">
 {kategori.deskripsi}
 </p>
 </button>
 )
 )}
 </div>
 <div className={saldoDipilih.status_deklarasi_aktif === "DITOLAK" ? "hidden" : ""}>
 {saldoDipilih?.jenis_saldo === "PERJALANAN_DINAS" && kategoriDipilih === "MAKAN" && (
 <div className="mb-4 rounded-2xl border border-blue-100 bg-blue-50 p-4">
 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-blue-700">Waktu makan</label>
 <select value={waktuMakanNota} onChange={(event) => setWaktuMakanNota(event.target.value)} className="w-full rounded-xl border border-blue-100 bg-white px-4 py-3 text-sm font-bold text-slate-800">
 <option value="">Pilih waktu makan</option><option value="Pagi">Pagi</option><option value="Siang">Siang</option><option value="Malam">Malam</option>
 </select>
 <p className="mt-2 text-xs font-semibold text-blue-700">Waktu makan ini akan terlihat pada rincian nota deklarasi.</p>
 </div>
 )}
 {saldoDipilih?.jenis_saldo === "PERJALANAN_DINAS" && kategoriDipilih === "TRANSPORTASI" && (
 <div className="mb-4 rounded-2xl border border-blue-100 bg-blue-50 p-4">
 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-blue-700">Tujuan atau rute transportasi</label>
 <input type="text" value={ruteTransportNota} onChange={(event) => setRuteTransportNota(event.target.value)} placeholder="Contoh: Kantor ke bandara" className="w-full rounded-xl border border-blue-100 bg-white px-4 py-3 text-sm font-bold text-slate-800" />
 <p className="mt-2 text-xs font-semibold text-blue-700">Tujuan transportasi ini akan terlihat pada rincian nota deklarasi.</p>
 </div>
 )}
 {saldoDipilih?.jenis_saldo === "UANG_OPERASIONAL" && (
 <div className="grid gap-3 rounded-3xl border border-cyan-100 bg-cyan-50/70 p-4 sm:grid-cols-2">
 <div className="sm:col-span-2">
 <div className="mb-2 inline-flex rounded-full bg-cyan-100 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-cyan-700">
 Data Database Settlement
 </div>
 </div>

 <div>
 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-cyan-700">
 Nama Barang / Jasa
 </label>
 <input
 type="text"
 value={barangJasaNota}
 onChange={(event) => setBarangJasaNota(event.target.value)}
 placeholder="Contoh: Konsumsi meeting"
 className="w-full rounded-2xl border border-cyan-100 bg-white px-4 py-3 text-sm font-bold text-slate-800 outline-none focus:border-cyan-300 focus:ring-4 focus:ring-cyan-100"
 />
 </div>

 <div>
 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-cyan-700">
 Item
 </label>
 <input
 type="number"
 min="1"
 value={jumlahItemSettlementNota}
 onChange={(event) => setJumlahItemSettlementNota(event.target.value)}
 placeholder="Contoh: 5"
 className="w-full rounded-2xl border border-cyan-100 bg-white px-4 py-3 text-sm font-bold text-slate-800 outline-none focus:border-cyan-300 focus:ring-4 focus:ring-cyan-100"
 />
 </div>

 <div>
 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-cyan-700">
 PIC
 </label>
 <input
 type="text"
 value={picSettlementNota}
 onChange={(event) => setPicSettlementNota(event.target.value)}
 placeholder="Contoh: Daniel"
 className="w-full rounded-2xl border border-cyan-100 bg-white px-4 py-3 text-sm font-bold text-slate-800 outline-none focus:border-cyan-300 focus:ring-4 focus:ring-cyan-100"
 />
 </div>

 <div>
 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-cyan-700">
 Keterangan
 </label>
 <input
 type="text"
 value={keteranganSettlementNota}
 onChange={(event) => setKeteranganSettlementNota(event.target.value)}
 placeholder="Keterangan per nota"
 className="w-full rounded-2xl border border-cyan-100 bg-white px-4 py-3 text-sm font-bold text-slate-800 outline-none focus:border-cyan-300 focus:ring-4 focus:ring-cyan-100"
 />
 </div>
 </div>
 )}


 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-slate-500">
 Foto Nota
 </label>
 <PemilihFotoNota key={kunciPemilihFoto} onChange={setFileNota} disabled={sedangUpload} fileAwal={fileAwalNota} />

 {saldoDipilih?.status_deklarasi_aktif === "DITOLAK" && (
 <p className="mt-2 rounded-xl bg-[#eaf2ff] px-3 py-2 text-xs font-bold text-[#0868f6]">
 {notaRevisiDipilih
 ? nomorNotaRevisiDipilih
 ? `File ini akan mengganti Nota ${nomorNotaRevisiDipilih} yang dipilih.`
 : "File ini akan mengganti nota yang sedang dipilih."
 : "Pilih Nota 1 / Nota 2 / Nota 3 terlebih dahulu sebelum upload."}
 </p>
 )}
 </div>
 <div className={`flex flex-col gap-3 sm:flex-row ${saldoDipilih.status_deklarasi_aktif === "DITOLAK" ? "hidden" : ""}`}>
 <button
 type="submit"
 disabled={
 sedangUpload ||
 (saldoDipilih?.status_deklarasi_aktif === "DITOLAK" &&
 (!notaRevisiDipilih || !fileNota))
 }
 className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0868f6] px-5 py-3 text-sm font-black text-white !text-white shadow-lg shadow-[#cfe0fb] transition hover:bg-[#0757d1] disabled:cursor-not-allowed disabled:opacity-60"
 >
 {sedangUpload ? (
 <RefreshCw className="h-4 w-4 animate-spin" />
 ) : (
 <UploadCloud className="h-4 w-4" />
 )}
 {saldoDipilih?.status_deklarasi_aktif === "DITOLAK"
 ? nomorNotaRevisiDipilih
 ? `Upload Revisi Nota ${nomorNotaRevisiDipilih}`
 : "Pilih Nota Revisi"
 : "Upload Nota"}
 </button>
 <button
 type="button"
 onClick={tutupModalUploadNota}
 disabled={sedangUpload}
 className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
 >
 Batal
 </button>
 </div>
 </form>
 );
 })()}
 {/* END_HELPER_NOTA_REVISI */}
 </div>
 </div>
 )}
 {saldoBuktiDipilih && (
 <div className="fixed inset-0 z-[90] flex items-start md:items-start sm:items-center justify-center bg-slate-950/60 px-4 py-6 backdrop-blur-sm overflow-y-auto overscroll-contain px-3 py-4">
 <div className="w-full w-[calc(100vw-24px)] max-w-xl rounded-[32px] bg-white p-5 shadow-2xl sm:p-4 sm:p-5 max-h-[86vh] overflow-y-auto overscroll-contain">
 <div className="flex items-start justify-between gap-4">
 <div>
 <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-purple-50 px-3 py-1 text-xs font-black uppercase tracking-[0.16em] text-purple-700">
 <UploadCloud className="h-3.5 w-3.5" />
 Bukti Pengembalian
 </div>
 <h2 className="text-xl font-black text-slate-950">
 Upload Bukti Pengembalian
 </h2>
 <p className="mt-1 text-sm font-semibold text-slate-500">
 {saldoBuktiDipilih.kode_deklarasi_aktif ||
 "Deklarasi Aktif"}{" "}
 • Wajib kembali{" "}
 {formatRupiah(saldoBuktiDipilih.sisa_saldo)}
 </p>
 </div>
 <button
 type="button"
 onClick={tutupModalBuktiPengembalian}
 disabled={sedangUploadBukti}
 className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-50 text-slate-500 transition hover:bg-[#eaf2ff] hover:text-[#0868f6] disabled:cursor-not-allowed disabled:opacity-60"
 >
 <X className="h-5 w-5" />
 </button>
 </div>
 <form
 onSubmit={uploadBuktiPengembalian}
 className="mt-5 grid gap-4"
 >
 {pesanError && (
 <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
 {pesanError}
 </div>
 )}
 {pesanSukses && (
 <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
 {pesanSukses}
 </div>
 )}
 {saldoBuktiDipilih.status_bukti_pengembalian === "DITOLAK" && (
 <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold leading-6 text-red-700">
 Bukti sebelumnya ditolak:{" "}
 {saldoBuktiDipilih.alasan_bukti_pengembalian_ditolak || "-"}
 </div>
 )}
 <div>
 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-slate-500">
 Nominal Pengembalian
 </label>
 <input
 id="nominal_pengembalian_manual_dashboard"
 type="text"
 inputMode="numeric"
 value={nominalPengembalianManual}
 onChange={(event) => {
 const angkaSaja = event.target.value.replace(/[^\d]/g, "");
 setNominalPengembalianManual(angkaSaja);
 }}
 placeholder="Contoh: 490500"
 className="block w-full rounded-2xl border border-purple-100 bg-purple-50 px-4 py-3 text-sm font-black text-slate-800 outline-none transition focus:border-purple-400 focus:bg-white"
 />
 <p className="mt-2 text-xs font-semibold leading-5 text-slate-500">
 Wajib kembali dari sistem:{" "}
 <span className="font-black text-purple-700">
 {formatRupiah(saldoBuktiDipilih.sisa_saldo)}
 </span>
 </p>
 </div>
 <div>
 <label className="mb-2 block text-xs font-black uppercase tracking-[0.15em] text-slate-500">
 Foto Bukti Pengembalian
 </label>
 <input
 id="file_bukti_pengembalian"
 type="file"
 accept="image/*,.heic,.heif"
 onChange={(event) => void ubahFileBuktiPengembalian(event)}
 className="block w-full cursor-pointer rounded-2xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 outline-none file:mr-4 file:border-0 file:bg-purple-700 file:px-4 file:py-3 file:text-sm file:font-black file:text-white hover:file:bg-purple-800"
 />
 <p className="mt-2 text-xs font-semibold text-slate-500">
 {fileBuktiPengembalian
 ? fileBuktiPengembalian.name
 : "Belum ada file bukti pengembalian."}
 </p>
 <p className="mt-2 text-xs font-semibold leading-5 text-slate-500">
 Foto akan dikompres otomatis di backend dengan kualitas 75%.
 </p>
 </div>
 <div className="flex flex-col gap-3 sm:flex-row">
 <button
 type="submit"
 disabled={sedangUploadBukti}
 className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-purple-700 px-5 py-3 text-sm font-black text-white shadow-lg shadow-purple-100 transition hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-60"
 >
 {sedangUploadBukti ? (
 <RefreshCw className="h-4 w-4 animate-spin" />
 ) : (
 <UploadCloud className="h-4 w-4" />
 )}
 Upload Bukti
 </button>
 <button
 type="button"
 onClick={tutupModalBuktiPengembalian}
 disabled={sedangUploadBukti}
 className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
 >
 Batal
 </button>
 </div>
 </form>
 </div>
 </div>
 )}
 {pemberitahuanDeklarasi && (
 <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 px-4 backdrop-blur-sm">
 <div className="w-full max-w-lg rounded-[28px] bg-white p-6 shadow-2xl">
 <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-black uppercase tracking-[0.14em] text-amber-700">
 <ShieldCheck className="h-4 w-4" />
 Pemberitahuan Deklarasi Dinas
 </div>
 <h2 className="text-2xl font-black text-slate-950">Segera ajukan deklarasi</h2>
 <p className="mt-2 text-sm font-semibold leading-6 text-slate-600">
 Anda memiliki perjalanan dinas mulai {formatTanggal(pemberitahuanDeklarasi.tanggal_mulai)}.
 Pengajuan deklarasi wajib diselesaikan paling lambat {formatTanggal(
 tanggalBatasDeklarasi(pemberitahuanDeklarasi.tanggal_mulai)?.toISOString()
 )}.
 </p>
 <div className="mt-5 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm font-semibold leading-6 text-amber-900">
 Dengan menyetujui, saya menyatakan akan melakukan deklarasi advance (Uang Muka) yang saya terima dengan ketentuan:
 <ol className="mt-2 list-decimal space-y-1 pl-5">
 <li>Melampirkan bukti transaksi asli atau jika tidak ada wajib membuat nota yang ditandatangani oleh pimpinan departemen.</li>
 <li>Deklarasi diajukan maksimal 7 hari sejak tanggal mulai kegiatan dinas.</li>
 <li>Apabila belum melakukan kewajiban deklarasi sampai batas waktu, saya bersedia dilakukan pemotongan gaji senilai nominal advance.</li>
 </ol>
 </div>
 <button
 type="button"
 disabled={detikPemberitahuanDeklarasi > 0}
 onClick={() => setPemberitahuanDeklarasi(null)}
 className="mt-5 inline-flex w-full items-center justify-center rounded-2xl bg-[#0868f6] px-5 py-3 text-sm font-black text-white transition hover:bg-[#0758cf] disabled:cursor-not-allowed disabled:opacity-50"
 >
 {detikPemberitahuanDeklarasi > 0
 ? `Saya memahami (${detikPemberitahuanDeklarasi})`
 : "Saya memahami dan akan mengajukan deklarasi"}
 </button>
 </div>
 </div>
 )}
 </main>
 );
}
/* <--- end ---> */
