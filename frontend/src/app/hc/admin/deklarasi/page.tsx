"use client";

import {
 Eye,
 FileText,
 Pencil,
 RefreshCw,
 Save,
 Search,
 Trash2,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";

import { formatTanggal as formatTanggalStandar } from "@/lib/format-tanggal";
import {
 Badge,
 KepalaHalaman,
 KepalaUrut,
 Laci,
 Medan,
 Paginasi,
 Panel,
 Pesan,
 adminStyles as s,
 inisial,
 tanggalPendek,
 type Nada,
 type Urutan,
} from "@/components/deklarasi-ui/admin-ui";

type KunciUrut = "nama" | "kode" | "tanggal" | "nominal" | "update";
/* <--- halaman admin/FA untuk melihat deklarasi karyawan dan koreksi nota real time ---> */

type DataPenggunaTersimpan = {
 id: number;
 nrp: string;
 nama: string;
 email: string;
 nomor_telepon: string;
 role: "SUPER_ADMIN" | "ADMIN" | "FA" | "HC" | "KARYAWAN";
 kode_tiket?: string;
};

type StatusDeklarasi =
 | "SEMUA"
 | "DRAFT"
 | "DIAJUKAN"
 | "DIVERIFIKASI"
 | "MENUNGGU_GL"
 | "MENUNGGU_SH"
 | "MENUNGGU_PJO"
 | "MENUNGGU_FA"
 | "DISETUJUI"
 | "DITOLAK";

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
 status: Exclude<StatusDeklarasi, "SEMUA">;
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

function HalamanAdminDeklarasiKonten() {
 const router = useRouter();
 const searchParams = useSearchParams();

 const apiUrl = process.env.NEXT_PUBLIC_DEKLARASI_API_URL || "http://localhost:3011";

 const statusUrl = String(searchParams.get("status") || "SEMUA").toUpperCase();

 const statusAwal: StatusDeklarasi = [
 "SEMUA",
 "DRAFT",
 "DIAJUKAN",
 "DIVERIFIKASI",
 "MENUNGGU_GL",
 "MENUNGGU_SH",
 "MENUNGGU_PJO",
 "MENUNGGU_FA",
 "DISETUJUI",
 "DITOLAK",
 ].includes(statusUrl)
 ? (statusUrl as StatusDeklarasi)
 : "SEMUA";

 const [pengguna, setPengguna] = useState<DataPenggunaTersimpan | null>(null);
 const [ringkasan, setRingkasan] = useState<DataRingkasanAdmin | null>(null);
 const [statusFilter, setStatusFilter] = useState<StatusDeklarasi>(statusAwal);
 const [kataKunci, setKataKunci] = useState("");
 const [sedangMemuat, setSedangMemuat] = useState(true);
 const [sedangRefresh, setSedangRefresh] = useState(false);
 const [pesanError, setPesanError] = useState("");
 const [pesanSukses, setPesanSukses] = useState("");
 const [deklarasiDiedit, setDeklarasiDiedit] = useState<DataDeklarasi | null>(null);
 const [formEdit, setFormEdit] = useState({ tanggal_kegiatan: "", lokasi: "", keterangan: "" });
 const [sedangMenyimpan, setSedangMenyimpan] = useState(false);
 const [sedangMenghapus, setSedangMenghapus] = useState<number | null>(null);
 const [terakhirUpdate, setTerakhirUpdate] = useState<Date | null>(null);
 const [filterBulan, setFilterBulan] = useState("");
 const [filterTahun, setFilterTahun] = useState("");
 const [urutan, setUrutan] = useState<Urutan<KunciUrut>>({ kunci: "update", arah: "turun" });
 const [halaman, setHalaman] = useState(1);
 const [perHalaman, setPerHalaman] = useState(10);
 const tutupEdit = useCallback(() => setDeklarasiDiedit(null), []);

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
 (localStorage.getItem("hcga_access_token") || sessionStorage.getItem("hcga_access_token")) ||
 localStorage.getItem("token") ||
 localStorage.getItem("access_token") ||
 "";

 if (!token) return {};

 return {
 Authorization: `Bearer ${token}`,
 };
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

 if (Number.isNaN(hasil.getTime())) return "-";

 return formatTanggalStandar(hasil);
 };

 const formatJam = (tanggal: string | null | undefined) => {
 if (!tanggal) return "-";

 const hasil = new Date(tanggal);

 if (Number.isNaN(hasil.getTime())) return "-";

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

 const hitungStatus = (status: StatusDeklarasi) => {
 const daftar = ringkasan?.daftar_deklarasi || [];

 if (status === "SEMUA") return daftar.length;

 return daftar.filter((deklarasi) => deklarasi.status === status).length;
 };

 const ambilData = async (silent = false) => {
 if (!silent) {
 setPesanError("");
 setSedangRefresh(true);
 }

 try {
 const response = await fetch(`${apiUrl}/deklarasi/admin/ringkasan`, {
 headers: ambilHeaderAuth() as HeadersInit,
 });

 if (!response.ok) {
 throw new Error("Gagal mengambil data deklarasi admin.");
 }

 const data: DataRingkasanAdmin = await response.json();

 setRingkasan(data);
 setTerakhirUpdate(new Date());
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan mengambil deklarasi."
 );
 } finally {
 setSedangMemuat(false);
 setSedangRefresh(false);
 }
 };

 const bukaEdit = (deklarasi: DataDeklarasi) => {
  setDeklarasiDiedit(deklarasi);
  setFormEdit({
   tanggal_kegiatan: deklarasi.tanggal_kegiatan.slice(0, 10),
   lokasi: deklarasi.lokasi || "",
   keterangan: deklarasi.keterangan || "",
  });
  setPesanError("");
 };

 const simpanEdit = async () => {
  if (!deklarasiDiedit) return;
  setSedangMenyimpan(true);
  setPesanError("");
  setPesanSukses("");
  try {
   const response = await fetch(`${apiUrl}/deklarasi/${deklarasiDiedit.id}/edit`, {
    method: "PATCH",
    headers: { ...ambilHeaderAuth(), "Content-Type": "application/json" } as HeadersInit,
    body: JSON.stringify(formEdit),
   });
   const hasil = await response.json().catch(() => null);
   if (!response.ok) throw new Error(hasil?.message || "Deklarasi gagal diperbarui.");
   setDeklarasiDiedit(null);
   setPesanSukses("Deklarasi berhasil diperbarui.");
   await ambilData(true);
  } catch (error) {
   setPesanError(error instanceof Error ? error.message : "Deklarasi gagal diperbarui.");
  } finally {
   setSedangMenyimpan(false);
  }
 };

 const hapusDeklarasi = async (deklarasi: DataDeklarasi) => {
  const yakin = window.confirm(
   `Hapus deklarasi ${deklarasi.kode_deklarasi}? Semua nota ikut dihapus dan saldo karyawan akan direset.`,
  );
  if (!yakin) return;
  setSedangMenghapus(deklarasi.id);
  setPesanError("");
  setPesanSukses("");
  try {
   const response = await fetch(`${apiUrl}/deklarasi/${deklarasi.id}`, {
    method: "DELETE",
    headers: ambilHeaderAuth() as HeadersInit,
   });
   const hasil = await response.json().catch(() => null);
   if (!response.ok) throw new Error(hasil?.message || "Deklarasi gagal dihapus.");
   setPesanSukses("Deklarasi berhasil dihapus. Saldo penggunaan karyawan telah menjadi 0.");
   await ambilData(true);
  } catch (error) {
   setPesanError(error instanceof Error ? error.message : "Deklarasi gagal dihapus.");
  } finally {
   setSedangMenghapus(null);
  }
 };

 useEffect(() => {
 const token =
 (localStorage.getItem("hcga_access_token") || sessionStorage.getItem("hcga_access_token")) ||
 localStorage.getItem("token") ||
 localStorage.getItem("access_token");

 const dataPengguna = (localStorage.getItem("hcga_user") || sessionStorage.getItem("hcga_user"));

 if (!token || !dataPengguna) {
 router.replace("/");
 return;
 }

 let penggunaTersimpan: DataPenggunaTersimpan;

 try {
 penggunaTersimpan = ((p: any) => ({...p, nama: p.nama || p.name, nrp: p.nrp || p.username}))(JSON.parse(dataPengguna));
 } catch {
 localStorage.removeItem("hcga_access_token");
 localStorage.removeItem("hcga_user");
 router.replace("/");
 return;
 }

 if (!apakahAdmin(penggunaTersimpan.role)) {
 router.replace("/hc/deklarasi-dinas");
 return;
 }

 setPengguna(penggunaTersimpan);
 ambilData();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [apiUrl, router]);

 useEffect(() => {
 setStatusFilter(statusAwal);
 }, [statusAwal]);

 useEffect(() => {
 const interval = window.setInterval(() => {
 ambilData(true);
 }, 10000);

 return () => window.clearInterval(interval);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [apiUrl]);

 const tahunTersedia = useMemo(() => {
 const tahunSekarang = new Date().getFullYear();
 return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
 }, []);

 const daftarDeklarasiTampil = useMemo(() => {
 const daftar = ringkasan?.daftar_deklarasi || [];
 const kunci = kataKunci.trim().toLowerCase();

 return daftar
 .filter((deklarasi) => {
 if (statusFilter !== "SEMUA" && deklarasi.status !== statusFilter) {
 return false;
 }

 const tanggal = new Date(deklarasi.tanggal_kegiatan);

 if (filterBulan && tanggal.getMonth() + 1 !== Number(filterBulan)) {
 return false;
 }

 if (filterTahun && tanggal.getFullYear() !== Number(filterTahun)) {
 return false;
 }

 if (!kunci) return true;

 const gabungan = [
 deklarasi.kode_deklarasi,
 deklarasi.nama_pengguna,
 deklarasi.nrp,
 deklarasi.lokasi,
 deklarasi.keterangan,
 deklarasi.status,
 deklarasi.jenis_deklarasi,
 ]
 .join(" ")
 .toLowerCase();

 return gabungan.includes(kunci);
 })
 .sort((a, b) => {
 return (
 new Date(b.diperbarui_pada).getTime() -
 new Date(a.diperbarui_pada).getTime()
 );
 });
 }, [kataKunci, ringkasan, statusFilter, filterBulan, filterTahun]);

 const daftarFilter: {
 value: StatusDeklarasi;
 label: string;
 }[] = [
 { value: "SEMUA", label: "Semua" },
 { value: "DIAJUKAN", label: "Diajukan" },
 { value: "DRAFT", label: "Draft" },
 { value: "DIVERIFIKASI", label: "Diverifikasi" },
 { value: "MENUNGGU_GL", label: "Menunggu GL R&D" },
 { value: "MENUNGGU_SH", label: "Menunggu SH" },
 { value: "MENUNGGU_PJO", label: "Menunggu PM" },
 { value: "MENUNGGU_FA", label: "Menunggu FA" },
 { value: "DISETUJUI", label: "Disetujui" },
 { value: "DITOLAK", label: "Ditolak" },
 ];

 const NADA: Record<string, Nada> = {
  DRAFT: "abu",
  DIAJUKAN: "kuning",
  DIVERIFIKASI: "biru",
  MENUNGGU_GL: "biru",
  MENUNGGU_SH: "biru",
  MENUNGGU_PJO: "biru",
  MENUNGGU_FA: "ungu",
  DISETUJUI: "hijau",
  DITOLAK: "merah",
 };
 const labelStatus = (status: string) => daftarFilter.find((f) => f.value === status)?.label || status;

 const deklarasiTerurut = (() => {
  const arah = urutan.arah === "naik" ? 1 : -1;
  const nilai = (d: DataDeklarasi): number | string => {
   if (urutan.kunci === "nama") return d.nama_pengguna.toLocaleLowerCase("id-ID");
   if (urutan.kunci === "kode") return d.kode_deklarasi;
   if (urutan.kunci === "tanggal") return new Date(d.tanggal_kegiatan).getTime() || 0;
   if (urutan.kunci === "nominal") return normalisasiAngka(d.total_nominal);
   return new Date(d.diperbarui_pada).getTime() || 0;
  };
  return [...daftarDeklarasiTampil].sort((a, b) => {
   const x = nilai(a);
   const y = nilai(b);
   return (x < y ? -1 : x > y ? 1 : 0) * arah;
  });
 })();
 const halamanAktif = Math.min(halaman, Math.max(1, Math.ceil(deklarasiTerurut.length / perHalaman)));
 const deklarasiHalamanIni = deklarasiTerurut.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);

 if (sedangMemuat) {
  return (
   <div className={s.halaman}>
    <div className={s.kosong}>
     <RefreshCw className={s.putar} aria-hidden="true" />
     Memuat deklarasi...
    </div>
   </div>
  );
 }

 return (
  <div className={s.halaman}>
   <KepalaHalaman
    crumb="Deklarasi Dinas / Data Deklarasi"
    judul="Koreksi Nota Karyawan"
    sub={`Deklarasi karyawan diperbarui otomatis tiap 10 detik${
     terakhirUpdate ? ` · terakhir ${formatJam(terakhirUpdate.toISOString())}` : ""
    }. Klik baris untuk koreksi nota per gambar.`}
    aksi={
     <button type="button" className={s.tombolSekunder} onClick={() => ambilData()} disabled={sedangRefresh}>
      <RefreshCw className={sedangRefresh ? s.putar : undefined} aria-hidden="true" />
      Muat ulang
     </button>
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

   <div className={s.tabs} role="tablist" aria-label="Status deklarasi">
    {daftarFilter.map((item) => (
     <button
      key={item.value}
      type="button"
      role="tab"
      aria-selected={statusFilter === item.value}
      className={statusFilter === item.value ? s.tabAktif : s.tab}
      onClick={() => {
       setStatusFilter(item.value);
       setHalaman(1);
      }}
     >
      {item.label}
      <span className={s.tabJumlah}>{hitungStatus(item.value)}</span>
     </button>
    ))}
   </div>

   <div className={s.barisFilter}>
    <label className={s.cari}>
     <Search aria-hidden="true" />
     <span className="sr-only">Cari deklarasi</span>
     <input
      type="search"
      value={kataKunci}
      onChange={(event) => {
       setKataKunci(event.target.value);
       setHalaman(1);
      }}
      placeholder="Cari kode, nama, NRP, atau lokasi"
     />
    </label>
    <label>
     <span className="sr-only">Bulan</span>
     <select
      className={s.pilih}
      value={filterBulan}
      onChange={(event) => {
       setFilterBulan(event.target.value);
       setHalaman(1);
      }}
     >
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
     <select
      className={s.pilih}
      value={filterTahun}
      onChange={(event) => {
       setFilterTahun(event.target.value);
       setHalaman(1);
      }}
     >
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
    {deklarasiTerurut.length === 0 ? (
     <div className={s.kosong}>
      <FileText aria-hidden="true" />
      Tidak ada deklarasi pada filter ini.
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
          <KepalaUrut label="Update" kunci="update" urutan={urutan} onUrut={setUrutan} />
          <th>Status</th>
          <th className={s.kananSel}>Aksi</th>
         </tr>
        </thead>
        <tbody>
         {deklarasiHalamanIni.map((deklarasi) => {
          const buka = () => router.push(`/hc/deklarasi/detail/${deklarasi.id}`);
          return (
           <tr key={deklarasi.id} className={s.barisKlik} onClick={buka}>
            <td className={s.selPenuh}>
             <div className={s.identitas}>
              <span className={s.avatar}>{inisial(deklarasi.nama_pengguna)}</span>
              <div className={s.duaBaris}>
               <strong>{deklarasi.nama_pengguna}</strong>
               <span className={s.kecil}>NRP {deklarasi.nrp || "-"}</span>
              </div>
             </div>
            </td>
            <td data-label="Deklarasi">
             <div className={s.duaBaris}>
              <strong>{deklarasi.kode_deklarasi}</strong>
              <span className={s.kecil}>
               {formatJenis(deklarasi.jenis_deklarasi)}
               {deklarasi.lokasi ? ` · ${deklarasi.lokasi}` : ""}
              </span>
             </div>
            </td>
            <td data-label="Tgl kegiatan" className={s.tidakPutus}>
             {tanggalPendek(deklarasi.tanggal_kegiatan)}
            </td>
            <td data-label="Nominal" className={s.tidakPutus}>
             <strong>{formatRupiah(deklarasi.total_nominal)}</strong>
            </td>
            <td data-label="Update" className={s.tidakPutus}>
             <span className={s.kecil}>
              {tanggalPendek(deklarasi.diperbarui_pada)} · {formatJam(deklarasi.diperbarui_pada)}
             </span>
            </td>
            <td data-label="Status">
             <Badge nada={NADA[deklarasi.status] || "abu"}>{labelStatus(deklarasi.status)}</Badge>
            </td>
            <td className={s.selPenuh} onClick={(event) => event.stopPropagation()}>
             <div className={s.aksiSel}>
              <button type="button" className={`${s.tombol} ${s.tombolKecil}`} onClick={buka}>
               <Eye aria-hidden="true" />
               Koreksi
              </button>
              <button
               type="button"
               className={s.tombolIkon}
               onClick={() => bukaEdit(deklarasi)}
               aria-label={`Edit ${deklarasi.kode_deklarasi}`}
               title="Edit"
              >
               <Pencil aria-hidden="true" />
              </button>
              <button
               type="button"
               className={s.tombolIkonBahaya}
               disabled={sedangMenghapus === deklarasi.id}
               onClick={() => void hapusDeklarasi(deklarasi)}
               aria-label={`Hapus ${deklarasi.kode_deklarasi}`}
               title="Hapus"
              >
               {sedangMenghapus === deklarasi.id ? (
                <RefreshCw className={s.putar} aria-hidden="true" />
               ) : (
                <Trash2 aria-hidden="true" />
               )}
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
       total={deklarasiTerurut.length}
       perHalaman={perHalaman}
       satuan="deklarasi"
       onHalaman={setHalaman}
       onPerHalaman={setPerHalaman}
      />
     </>
    )}
   </Panel>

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
      <button type="button" className={s.tombol} disabled={sedangMenyimpan} onClick={() => void simpanEdit()}>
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
      onChange={(event) => setFormEdit((lama) => ({ ...lama, tanggal_kegiatan: event.target.value }))}
     />
    </Medan>
    <Medan label="Lokasi" htmlFor="edit-lokasi">
     <input
      id="edit-lokasi"
      className={s.masukan}
      value={formEdit.lokasi}
      onChange={(event) => setFormEdit((lama) => ({ ...lama, lokasi: event.target.value }))}
     />
    </Medan>
    <Medan label="Keterangan" htmlFor="edit-keterangan">
     <textarea
      id="edit-keterangan"
      rows={4}
      className={s.masukan}
      value={formEdit.keterangan}
      onChange={(event) => setFormEdit((lama) => ({ ...lama, keterangan: event.target.value }))}
     />
    </Medan>
   </Laci>
  </div>
 );
}

export default function HalamanAdminDeklarasi() {
 return (
  <Suspense
   fallback={
    <div className={s.halaman}>
     <div className={s.kosong}>
      <RefreshCw className={s.putar} aria-hidden="true" />
      Memuat deklarasi...
     </div>
    </div>
   }
  >
   <HalamanAdminDeklarasiKonten />
  </Suspense>
 );
}

/* <--- end ---> */
