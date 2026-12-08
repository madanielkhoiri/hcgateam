"use client";

import {
 ArrowLeft,
 CheckCircle2,
 Clock,
 Eye,
 FileText,
 ReceiptText,
 RefreshCw,
 RotateCcw,
 Search,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";

import {
 Badge,
 KartuKpi,
 KepalaHalaman,
 KepalaUrut,
 Paginasi,
 Panel,
 Pesan,
 adminStyles,
 tanggalPendek,
 type Nada,
 type Urutan,
} from "@/components/deklarasi-ui/admin-ui";
/* <--- fitur halaman riwayat deklarasi karyawan ---> */

type DataPenggunaTersimpan = {
 id: number;
 nrp: string;
 nama: string;
 email: string | null;
 nomor_telepon: string | null;
 role: "SUPER_ADMIN" | "ADMIN" | "SECTION_HEAD" | "FA" | "KARYAWAN";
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

function KontenRiwayatDeklarasi() {
 const router = useRouter();
 const searchParams = useSearchParams();

 const apiUrl = process.env.NEXT_PUBLIC_DEKLARASI_API_URL || "http://localhost:3011";

 const statusDariUrl = searchParams.get("status") || "SEMUA";

 const [pengguna, setPengguna] = useState<DataPenggunaTersimpan | null>(null);
 const [daftarDeklarasi, setDaftarDeklarasi] = useState<DataDeklarasi[]>([]);
 const [sedangMemuat, setSedangMemuat] = useState(true);
 const [pesanError, setPesanError] = useState("");

 const [kataKunci, setKataKunci] = useState("");
 const [filterJenis, setFilterJenis] = useState("SEMUA");
 const [filterStatus, setFilterStatus] = useState(statusDariUrl);
 const [filterBulan, setFilterBulan] = useState("");
 const [filterTahun, setFilterTahun] = useState("");
 const [urutan, setUrutan] = useState<Urutan<"kode" | "tanggal" | "nominal" | "update">>({ kunci: "update", arah: "turun" });
 const [halaman, setHalaman] = useState(1);
 const [perHalaman, setPerHalaman] = useState(10);

 const formatJenisDeklarasi = (jenis: string) => {
 if (jenis === "PERJALANAN_DINAS") return "Perjalanan Dinas";
 if (jenis === "UANG_OPERASIONAL") return "Uang Operasional";
 return jenis;
 };

 const formatRupiah = (nilai: string | number) => {
 const angka = Number(nilai || 0);

 return new Intl.NumberFormat("id-ID", {
 style: "currency",
 currency: "IDR",
 minimumFractionDigits: 0,
 }).format(angka);
 };

 useEffect(() => {
 setFilterStatus(statusDariUrl);
 }, [statusDariUrl]);

 useEffect(() => {
 const token = (localStorage.getItem("hcga_access_token") || sessionStorage.getItem("hcga_access_token"));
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

 if (
 penggunaTersimpan.role === "SUPER_ADMIN" ||
 penggunaTersimpan.role === "ADMIN" ||
 penggunaTersimpan.role === "SECTION_HEAD" ||
 penggunaTersimpan.role === "FA"
 ) {
 router.replace("/hc/admin");
 return;
 }

 setPengguna(penggunaTersimpan);

 const ambilRiwayat = async () => {
 try {
 const response = await fetch(
 `${apiUrl}/deklarasi/pengguna/${penggunaTersimpan.id}`,
 { headers: { Authorization: `Bearer ${token}` } }
 );

 if (!response.ok) {
 throw new Error("Gagal mengambil riwayat deklarasi");
 }

 const data: DataDeklarasi[] = await response.json();
 setDaftarDeklarasi(data);
 } catch (error) {
 setPesanError(
 error instanceof Error
 ? error.message
 : "Terjadi kesalahan mengambil data"
 );
 } finally {
 setSedangMemuat(false);
 }
 };

 ambilRiwayat();
 }, [apiUrl, router]);

 const tahunTersedia = useMemo(() => {
 const tahunSekarang = new Date().getFullYear();
 return Array.from({ length: 7 }, (_, index) => tahunSekarang - 5 + index);
 }, []);

 const daftarDeklarasiTersaring = useMemo(() => {
 const keyword = kataKunci.toLowerCase();

 return daftarDeklarasi.filter((deklarasi) => {
 const cocokKataKunci =
 deklarasi.kode_deklarasi.toLowerCase().includes(keyword) ||
 deklarasi.lokasi.toLowerCase().includes(keyword) ||
 deklarasi.keterangan.toLowerCase().includes(keyword);

 const cocokJenis =
 filterJenis === "SEMUA" || deklarasi.jenis_deklarasi === filterJenis;

 const cocokStatus =
 filterStatus === "SEMUA" || deklarasi.status === filterStatus;

 const tanggal = new Date(deklarasi.tanggal_kegiatan);

 const cocokBulan =
 !filterBulan || tanggal.getMonth() + 1 === Number(filterBulan);

 const cocokTahun =
 !filterTahun || tanggal.getFullYear() === Number(filterTahun);

 return (
 cocokKataKunci &&
 cocokJenis &&
 cocokStatus &&
 cocokBulan &&
 cocokTahun
 );
 });
 }, [
 daftarDeklarasi,
 kataKunci,
 filterJenis,
 filterStatus,
 filterBulan,
 filterTahun,
 ]);

 const s = adminStyles;
 const DAFTAR_STATUS = [
  { value: "SEMUA", label: "Semua" },
  { value: "DRAFT", label: "Draft" },
  { value: "DIAJUKAN", label: "Diajukan" },
  { value: "DIVERIFIKASI", label: "Diverifikasi" },
  { value: "MENUNGGU_GL", label: "Menunggu GL R&D" },
  { value: "MENUNGGU_SH", label: "Menunggu Section Head" },
  { value: "MENUNGGU_PJO", label: "Menunggu Project Manager" },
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
 const labelStatus = (status: string) => DAFTAR_STATUS.find((item) => item.value === status)?.label || status;
 const hitungStatus = (status: string) =>
  status === "SEMUA" ? daftarDeklarasi.length : daftarDeklarasi.filter((d) => d.status === status).length;
 const jumlahNominal = (daftar: DataDeklarasi[]) => daftar.reduce((total, d) => total + Number(d.total_nominal || 0), 0);
 const dalamProses = daftarDeklarasi.filter((d) => ["DIAJUKAN", "DIVERIFIKASI", "MENUNGGU_GL", "MENUNGGU_SH", "MENUNGGU_PJO", "MENUNGGU_FA"].includes(d.status));
 const disetujui = daftarDeklarasi.filter((d) => d.status === "DISETUJUI");
 const ubahStatus = (status: string) => {
  setFilterStatus(status);
  setHalaman(1);
 };

 const deklarasiTerurut = (() => {
  const arah = urutan.arah === "naik" ? 1 : -1;
  const nilai = (d: DataDeklarasi): number | string => {
   if (urutan.kunci === "kode") return d.kode_deklarasi;
   if (urutan.kunci === "tanggal") return new Date(d.tanggal_kegiatan).getTime() || 0;
   if (urutan.kunci === "nominal") return Number(d.total_nominal || 0);
   return new Date(d.diperbarui_pada).getTime() || 0;
  };
  return [...daftarDeklarasiTersaring].sort((a, b) => {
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
     Memuat riwayat deklarasi...
    </div>
   </div>
  );
 }

 return (
  <div className={s.halaman}>
   <KepalaHalaman
    crumb="Deklarasi Dinas / Riwayat & Status"
    judul="Riwayat & Status"
    sub={`Semua deklarasi perjalanan dinas dan uang operasional milik ${pengguna?.nama || "akun ini"}. Klik baris untuk melihat detail.`}
    aksi={
     <button type="button" className={s.tombolSekunder} onClick={() => router.push("/hc/deklarasi-dinas")}>
      <ArrowLeft aria-hidden="true" />
      Beranda
     </button>
    }
   />

   {pesanError && <Pesan jenis="galat">{pesanError}</Pesan>}

   <div className={s.barisKpi}>
    <KartuKpi
     label="Total deklarasi"
     nilai={daftarDeklarasi.length}
     ket={formatRupiah(jumlahNominal(daftarDeklarasi))}
     ikon={<ReceiptText aria-hidden="true" />}
     nada="abu"
     tautan="Semua"
     onClick={() => ubahStatus("SEMUA")}
    />
    <KartuKpi
     label="Dalam proses"
     nilai={dalamProses.length}
     ket="Diajukan / diverifikasi"
     ikon={<Clock aria-hidden="true" />}
     nada="kuning"
     tautan="Lihat"
     onClick={() => ubahStatus("DIAJUKAN")}
    />
    <KartuKpi
     label="Disetujui"
     nilai={disetujui.length}
     ket={formatRupiah(jumlahNominal(disetujui))}
     ikon={<CheckCircle2 aria-hidden="true" />}
     nada="hijau"
     tautan="Lihat"
     onClick={() => ubahStatus("DISETUJUI")}
    />
    <KartuKpi
     label="Perlu revisi"
     nilai={hitungStatus("DITOLAK")}
     ket="Ditolak admin"
     ikon={<RotateCcw aria-hidden="true" />}
     nada="merah"
     tautan="Perbaiki"
     onClick={() => ubahStatus("DITOLAK")}
    />
   </div>

   <div className={s.tabs} role="tablist" aria-label="Status deklarasi">
    {DAFTAR_STATUS.map((item) => (
     <button
      key={item.value}
      type="button"
      role="tab"
      aria-selected={filterStatus === item.value}
      className={filterStatus === item.value ? s.tabAktif : s.tab}
      onClick={() => ubahStatus(item.value)}
     >
      {item.label}
      <span className={s.tabJumlah}>{hitungStatus(item.value)}</span>
     </button>
    ))}
   </div>

   <div className={s.barisFilter}>
    <label className={s.cari}>
     <Search aria-hidden="true" />
     <span className="sr-only">Cari riwayat</span>
     <input
      type="search"
      value={kataKunci}
      onChange={(event) => {
       setKataKunci(event.target.value);
       setHalaman(1);
      }}
      placeholder="Cari kode, lokasi, atau keterangan"
     />
    </label>
    <label>
     <span className="sr-only">Jenis</span>
     <select
      className={s.pilih}
      value={filterJenis}
      onChange={(event) => {
       setFilterJenis(event.target.value);
       setHalaman(1);
      }}
     >
      <option value="SEMUA">Semua jenis</option>
      <option value="PERJALANAN_DINAS">Perjalanan Dinas</option>
      <option value="UANG_OPERASIONAL">Uang Operasional</option>
     </select>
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
          <KepalaUrut label="Deklarasi" kunci="kode" urutan={urutan} onUrut={setUrutan} />
          <KepalaUrut label="Tgl kegiatan" kunci="tanggal" urutan={urutan} onUrut={setUrutan} />
          <th>Keterangan</th>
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
             <div className={s.duaBaris}>
              <strong>{deklarasi.kode_deklarasi}</strong>
              <span className={s.kecil}>
               {formatJenisDeklarasi(deklarasi.jenis_deklarasi)}
               {deklarasi.lokasi ? ` · ${deklarasi.lokasi}` : ""}
              </span>
             </div>
            </td>
            <td data-label="Tgl kegiatan" className={s.tidakPutus}>
             {tanggalPendek(deklarasi.tanggal_kegiatan)}
            </td>
            <td data-label="Keterangan">
             <span className={s.kecil}>{deklarasi.keterangan || "-"}</span>
            </td>
            <td data-label="Nominal" className={s.tidakPutus}>
             <strong>{formatRupiah(deklarasi.total_nominal)}</strong>
            </td>
            <td data-label="Update" className={s.tidakPutus}>
             <span className={s.kecil}>{tanggalPendek(deklarasi.diperbarui_pada)}</span>
            </td>
            <td data-label="Status">
             <Badge nada={NADA[deklarasi.status] || "abu"}>{labelStatus(deklarasi.status)}</Badge>
            </td>
            <td className={s.selPenuh} onClick={(event) => event.stopPropagation()}>
             <div className={s.aksiSel}>
              <button type="button" className={`${s.tombol} ${s.tombolKecil}`} onClick={buka}>
               <Eye aria-hidden="true" />
               {deklarasi.status === "DITOLAK" ? "Revisi" : "Detail"}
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
  </div>
 );
}

export default function HalamanRiwayatDeklarasi() {
 return (
  <Suspense
   fallback={
    <div className={adminStyles.halaman}>
     <div className={adminStyles.kosong}>Memuat riwayat deklarasi...</div>
    </div>
   }
  >
   <KontenRiwayatDeklarasi />
  </Suspense>
 );
}

/* <--- end ---> */
