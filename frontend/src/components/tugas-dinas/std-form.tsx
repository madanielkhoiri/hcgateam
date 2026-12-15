"use client";

// ==================================================
// FILE: frontend/src/components/tugas-dinas/std-form.tsx
// FUNGSI: Halaman penuh "Buat Surat Tugas Dinas" (desain navy).
// PC: kolom kiri (1 Detail surat, 2 Diberikan kepada) + kolom kanan
// (ringkasan, alur persetujuan, tombol). HP: 3 langkah dengan progress.
// Edit lewat ?edit=<id> (surat kembali ke tahap SH setelah disimpan).
// ==================================================

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { karyawanApi, type Karyawan } from "@/lib/karyawan-api";
import {
  durasiHariTugas,
  inisialNama,
  rentangTanggalStd,
  suratTugasApi,
  type JenisPelaksanaanTugas,
  type SuratTugasDinas,
} from "@/lib/surat-tugas-dinas-api";

type BarisKaryawan = { nrp: string; nama: string; departemen: string; jabatan: string };

const KELAS_INPUT =
  "h-[42px] w-full rounded-[11px] border-[1.5px] border-[#d6dfea] bg-white px-3 text-[13.5px] font-bold text-[#1a2638] outline-none focus:border-[#2457a8] max-md:h-[46px] max-md:text-sm";
const KELAS_LABEL = "flex flex-col gap-[5px] text-xs font-extrabold text-[#4b5b72]";

export function StdForm() {
  const router = useRouter();
  const params = useSearchParams();
  const idEdit = Number(params.get("edit")) || null;

  const [memuatEdit, setMemuatEdit] = useState(!!idEdit);
  const [langkah, setLangkah] = useState(1);
  const [jenisPelaksanaan, setJenisPelaksanaan] = useState<JenisPelaksanaanTugas>("OFFLINE");
  const [nomor, setNomor] = useState("");
  const [tujuanLokasi, setTujuanLokasi] = useState("");
  const [tanggalMulai, setTanggalMulai] = useState("");
  const [tanggalSelesai, setTanggalSelesai] = useState("");
  const [keteranganTugas, setKeteranganTugas] = useState("");
  const [baris, setBaris] = useState<BarisKaryawan[]>([]);

  const [cari, setCari] = useState("");
  const [hasilCari, setHasilCari] = useState<BarisKaryawan[]>([]);
  const [dropdown, setDropdown] = useState(false);
  const [mencari, setMencari] = useState(false);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  // Mode edit: isi form dari surat yang ada.
  useEffect(() => {
    if (!idEdit) return;
    let aktif = true;
    void (async () => {
      try {
        const surat = await suratTugasApi.ambil<SuratTugasDinas>(`/${idEdit}`);
        if (!aktif) return;
        setJenisPelaksanaan(surat.jenisPelaksanaan);
        setNomor(surat.nomor);
        setTujuanLokasi(surat.tujuanLokasi);
        setTanggalMulai(surat.tanggalMulai.slice(0, 10));
        setTanggalSelesai(surat.tanggalSelesai.slice(0, 10));
        setKeteranganTugas(surat.keteranganTugas);
        setBaris(surat.karyawan.map((k) => ({ nrp: k.nrp, nama: k.nama, departemen: k.departemen, jabatan: k.jabatan })));
      } catch (error) {
        if (aktif) setGalat((error as Error).message);
      } finally {
        if (aktif) setMemuatEdit(false);
      }
    })();
    return () => {
      aktif = false;
    };
  }, [idEdit]);

  // Cari karyawan di Database Karyawan (min. 2 huruf).
  useEffect(() => {
    const kata = cari.trim();
    if (kata.length < 2) return;
    let aktif = true;
    const timer = setTimeout(() => {
      void (async () => {
        setMencari(true);
        try {
          const hasil = await karyawanApi.ambil<Karyawan[]>(`?cari=${encodeURIComponent(kata)}`);
          if (aktif) {
            setHasilCari(
              hasil.slice(0, 8).map((item) => ({
                nrp: item.nik,
                nama: item.nama,
                departemen: item.departemen.namaDepartemen,
                jabatan: item.jabatan ?? "",
              })),
            );
          }
        } catch {
          if (aktif) setHasilCari([]);
        } finally {
          if (aktif) setMencari(false);
        }
      })();
    }, 300);
    return () => {
      aktif = false;
      clearTimeout(timer);
    };
  }, [cari]);

  function tambah(item: BarisKaryawan) {
    if (!baris.some((row) => row.nrp === item.nrp)) setBaris((lama) => [...lama, item]);
    setCari("");
    setHasilCari([]);
    setDropdown(false);
  }

  const durasi = durasiHariTugas(tanggalMulai, tanggalSelesai);
  const detailLengkap =
    nomor.trim() !== "" && tujuanLokasi.trim() !== "" && !!tanggalMulai && !!tanggalSelesai && keteranganTugas.trim() !== "";
  const bisaSimpan = detailLengkap && baris.length > 0;

  async function simpan() {
    setProses(true);
    setGalat(null);
    try {
      const payload = {
        nomor: nomor.trim(),
        denganAkomodasi: false,
        jenisPelaksanaan,
        tujuanLokasi: tujuanLokasi.trim(),
        tanggalMulai,
        tanggalSelesai,
        keteranganTugas: keteranganTugas.trim(),
        karyawan: baris.map((row) => ({ nrp: row.nrp, nama: row.nama, departemen: row.departemen, jabatan: row.jabatan })),
      };
      if (idEdit) await suratTugasApi.ubah<SuratTugasDinas>(`/${idEdit}`, payload);
      else await suratTugasApi.kirim<SuratTugasDinas>("", payload);
      router.push("/hc/tugas-dinas/buat");
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  if (memuatEdit) {
    return <div className="py-16 text-center text-sm font-bold text-[#5b6b82]">Memuat surat...</div>;
  }

  const teksPelaksanaan = jenisPelaksanaan === "OFFLINE" ? "Offline · bisa dibuatkan STD Akomodasi" : "Online · tanpa akomodasi";
  const tombolKirim = idEdit ? "Simpan & kirim ulang ke SH" : "Buat & kirim ke SH";
  const judulLangkah = ["Detail surat", "Karyawan", "Kirim ke SH"];

  const bagianDetail = (
    <section className={`flex-col gap-3 rounded-[18px] bg-white px-5 py-[18px] ${langkah === 1 ? "flex" : "hidden lg:flex"} max-lg:bg-transparent max-lg:p-0`}>
      <h2 className="m-0 hidden text-[15px] font-black lg:block">1 · Detail surat</h2>
      <div className="grid gap-x-3.5 gap-y-2.5 lg:grid-cols-2">
        <div className={KELAS_LABEL}>
          <span className="max-lg:hidden">Pelaksanaan</span>
          <span className="flex h-[42px] gap-1 rounded-[11px] bg-[#f3f6fa] p-1 max-lg:h-[46px] max-lg:bg-white">
            {(["OFFLINE", "ONLINE"] as const).map((nilai) => (
              <button
                key={nilai}
                type="button"
                onClick={() => setJenisPelaksanaan(nilai)}
                className={`flex-1 rounded-lg !text-[13px] !font-extrabold ${jenisPelaksanaan === nilai ? "bg-[#1d3456] !text-white" : "bg-transparent !text-[#4b5b72]"}`}
              >
                {nilai === "OFFLINE" ? "Offline" : "Online"}
              </button>
            ))}
          </span>
        </div>
        <label className={KELAS_LABEL}>
          Nomor surat
          <input className={KELAS_INPUT} value={nomor} onChange={(e) => setNomor(e.target.value)} placeholder="120/S-Out/HCGA/PPA-Adw/XII/2026" />
        </label>
        <label className={KELAS_LABEL}>
          Tujuan / lokasi
          <input className={KELAS_INPUT} value={tujuanLokasi} onChange={(e) => setTujuanLokasi(e.target.value)} placeholder="PPA Site Adaro Indonesia, Tanjung" />
        </label>
        <div className={KELAS_LABEL}>
          <span>Tanggal tugas</span>
          <span className="flex items-center gap-2">
            <input aria-label="Tanggal mulai" type="date" className={`${KELAS_INPUT} min-w-0 flex-1`} value={tanggalMulai} onChange={(e) => setTanggalMulai(e.target.value)} />
            <span className="text-[#5b6b82]">–</span>
            <input aria-label="Tanggal selesai" type="date" className={`${KELAS_INPUT} min-w-0 flex-1`} value={tanggalSelesai} onChange={(e) => setTanggalSelesai(e.target.value)} />
          </span>
        </div>
        <label className={`${KELAS_LABEL} lg:col-span-2`}>
          Keterangan tugas
          <input className={KELAS_INPUT} value={keteranganTugas} onChange={(e) => setKeteranganTugas(e.target.value)} placeholder="Diklat & sertifikasi BNSP" />
        </label>
      </div>
      {durasi > 0 ? (
        <span className="text-[12.5px] font-bold text-[#5b6b82] lg:hidden">
          {durasi} hari{jenisPelaksanaan === "OFFLINE" && durasi >= 3 ? " · laundry berlaku jika dibuatkan akomodasi" : ""}
        </span>
      ) : null}
    </section>
  );

  const bagianKaryawan = (
    <section className={`flex-col gap-2.5 rounded-[18px] bg-white px-5 py-[18px] ${langkah === 2 ? "flex" : "hidden lg:flex"} max-lg:px-4`}>
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 text-[15px] font-black"><span className="max-lg:hidden">2 · </span>Diberikan kepada</h2>
        <span className="text-[12.5px] font-bold text-[#5b6b82]">{baris.length} karyawan</span>
      </div>
      <div className="relative">
        <label className="flex h-[42px] items-center gap-2 rounded-[11px] border-[1.5px] border-[#2457a8] px-3 text-[13.5px] font-semibold text-[#5b6b82]">
          <Search className="h-4 w-4 shrink-0" />
          <input
            value={cari}
            onChange={(e) => {
              setCari(e.target.value);
              setDropdown(true);
              if (e.target.value.trim().length < 2) setHasilCari([]);
            }}
            onFocus={() => setDropdown(true)}
            onBlur={() => setTimeout(() => setDropdown(false), 150)}
            placeholder="Ketik nama atau NRP dari Database Karyawan"
            className="min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-[#1a2638] outline-none"
          />
        </label>
        {dropdown && cari.trim().length >= 2 ? (
          <div className="absolute left-0 right-0 top-[46px] z-20 max-h-72 overflow-y-auto rounded-xl bg-white p-1 shadow-[0_12px_32px_rgba(29,52,86,0.18)]">
            {mencari ? (
              <div className="px-3 py-2.5 text-[13px] font-bold text-[#5b6b82]">Mencari...</div>
            ) : hasilCari.length === 0 ? (
              <div className="px-3 py-2.5 text-[13px] font-bold text-[#5b6b82]">Tidak ditemukan</div>
            ) : (
              hasilCari.map((item) => (
                <button
                  key={item.nrp}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => tambah(item)}
                  className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-left hover:bg-[#f3f6fa]"
                >
                  <strong className="text-[13.5px] font-black text-[#1a2638]">{item.nama}</strong>
                  <span className="text-xs font-semibold text-[#5b6b82]">{item.nrp} · {item.departemen}{item.jabatan ? ` · ${item.jabatan}` : ""}</span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>
      <div className="flex flex-col">
        {baris.map((row, index) => (
          <div key={row.nrp} className="flex items-center gap-3 border-b border-[#eef2f7] py-[9px] last:border-b-0">
            <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-[#dbe6f5] text-xs font-black text-[#2457a8]">{inisialNama(row.nama)}</span>
            <span className="flex min-w-0 flex-1 flex-col">
              <strong className="truncate text-[13.5px] font-black">{row.nama}</strong>
              <span className="flex min-w-0 items-center text-xs font-semibold text-[#5b6b82]">
                <span className="shrink-0">{row.nrp} · {row.departemen} ·&nbsp;</span>
                <input
                  aria-label={`Jabatan ${row.nama}`}
                  value={row.jabatan}
                  onChange={(e) => setBaris((lama) => lama.map((b, i) => (i === index ? { ...b, jabatan: e.target.value } : b)))}
                  placeholder="Jabatan"
                  className="min-w-0 flex-1 border-0 border-b border-dashed border-transparent bg-transparent p-0 text-xs font-semibold text-[#5b6b82] outline-none hover:border-[#c5d5ec] focus:border-[#2457a8]"
                />
              </span>
            </span>
            <button
              type="button"
              aria-label={`Hapus ${row.nama}`}
              onClick={() => setBaris((lama) => lama.filter((_, i) => i !== index))}
              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[#f8eceb] !text-[#7a1d16]"
            >
              <X className="h-4 w-4" strokeWidth={3} />
            </button>
          </div>
        ))}
      </div>
      <span className="text-xs font-semibold text-[#5b6b82]">Jabatan diambil dari Database Karyawan dan masih bisa diubah sebelum dikirim.</span>
    </section>
  );

  const ringkasan = (
    <div className="flex flex-col gap-3 rounded-[18px] bg-[#1d3456] p-5 text-[#eef3fa]">
      <span className="text-xs font-extrabold tracking-[0.06em] text-[#a9bad3]">RINGKASAN SURAT</span>
      <strong className="text-lg font-black leading-tight">{tujuanLokasi.trim() || "Tujuan belum diisi"}</strong>
      <div className="flex flex-col gap-1.5 text-[13px] font-bold text-[#c4d1e4]">
        <span>{tanggalMulai && tanggalSelesai ? `${rentangTanggalStd(tanggalMulai, tanggalSelesai, true)} · ${durasi} hari` : "Tanggal belum diisi"}</span>
        <span>{teksPelaksanaan}</span>
        <span>{baris.length} karyawan</span>
      </div>
    </div>
  );

  const alur = (
    <div className="flex flex-col gap-3 rounded-[18px] bg-white px-5 py-[18px]">
      <span className="text-xs font-extrabold tracking-[0.06em] text-[#4b5b72]">ALUR PERSETUJUAN</span>
      <div className="flex flex-col gap-2.5 text-[13px] font-bold">
        <span className="flex items-center gap-2.5"><span className="h-2.5 w-2.5 rounded-full bg-[#2457a8]" />Dibuat Admin HC</span>
        <span className="flex items-center gap-2.5 text-[#4b5b72]"><span className="h-2.5 w-2.5 rounded-full border-2 border-[#a9bad3]" />Section Head · Singgieh P.</span>
        <span className="flex items-center gap-2.5 text-[#4b5b72]"><span className="h-2.5 w-2.5 rounded-full border-2 border-[#a9bad3]" />Tanda tangan PJO · manual setelah dicetak</span>
      </div>
    </div>
  );

  const tombolUtama = (
    <button
      type="button"
      onClick={() => void simpan()}
      disabled={proses || !bisaSimpan}
      className="flex h-12 w-full items-center justify-center rounded-[13px] bg-[#2457a8] !text-[14.5px] !font-black !text-white transition hover:bg-[#1d4a91] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {proses ? "Menyimpan..." : tombolKirim}
    </button>
  );

  return (
    <div className="flex flex-col gap-4 text-[#1a2638]">
      {/* HP: header navy dengan progress langkah */}
      <div className="-mx-4 -mt-5 flex flex-col gap-3 bg-[#1d3456] px-5 pb-[22px] pt-[18px] text-[#eef3fa] md:mx-0 md:mt-0 md:rounded-3xl lg:hidden">
        <span className="text-xs font-bold text-[#a9bad3]">Surat Tugas Dinas</span>
        <h1 className="m-0 text-xl font-black">{idEdit ? "Edit STD" : "Buat STD"}</h1>
        <div className="grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((n) => (
            <span key={n} className={`h-1 rounded-full ${n <= langkah ? "bg-[#7fa8ea]" : "bg-[#2a4a72]"}`} />
          ))}
        </div>
        <span className="text-xs font-bold text-[#c4d1e4]">Langkah {langkah} dari 3 · {judulLangkah[langkah - 1]}</span>
      </div>

      {/* PC: judul + penanda langkah */}
      <div className="hidden items-center justify-between gap-4 lg:flex">
        <div className="flex flex-col gap-0.5">
          <Link href="/hc/tugas-dinas/buat" className="text-[12.5px] font-extrabold !text-[#2457a8] no-underline">← Daftar STD</Link>
          <h1 className="m-0 text-2xl font-black">{idEdit ? "Edit Surat Tugas Dinas" : "Buat Surat Tugas Dinas"}</h1>
        </div>
        <div className="flex items-center gap-2 text-[12.5px] font-extrabold text-[#5b6b82]">
          {judulLangkah.map((judul, i) => {
            const selesai = i === 0 ? detailLengkap : i === 1 ? baris.length > 0 : false;
            const aktif = i === 0 || selesai || (i === 1 && detailLengkap);
            return (
              <span key={judul} className="flex items-center gap-2">
                {i > 0 ? <span className="h-0.5 w-7 bg-[#c5d5ec]" /> : null}
                <span className={`flex items-center gap-1.5 ${aktif ? "text-[#1d3456]" : ""}`}>
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${aktif ? "bg-[#1d3456] text-white" : "bg-[#d6dfea] text-[#4b5b72]"}`}>{i + 1}</span>
                  {judul}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      {galat ? <div className="rounded-xl bg-[#f1dcd9] px-4 py-3 text-sm font-bold text-[#7a1d16]">{galat}</div> : null}

      <div className="grid items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="flex min-w-0 flex-col gap-3.5">
          {bagianDetail}
          {bagianKaryawan}
        </div>

        <aside className={`flex-col gap-3.5 ${langkah === 3 ? "flex" : "hidden lg:flex"}`}>
          {ringkasan}
          {alur}
          <div className="hidden flex-col gap-2 lg:flex">
            {tombolUtama}
            <Link
              href="/hc/tugas-dinas/buat"
              className="flex h-11 items-center justify-center rounded-[13px] bg-white text-[13.5px] font-extrabold !text-[#2457a8] no-underline shadow-[inset_0_0_0_1.5px_#c5d5ec]"
            >
              Batal
            </Link>
          </div>
        </aside>
      </div>

      {/* HP: tombol langkah */}
      <div className="flex gap-2.5 lg:hidden">
        {langkah === 1 ? (
          <Link
            href="/hc/tugas-dinas/buat"
            className="flex h-[50px] flex-1 items-center justify-center rounded-[14px] bg-white text-sm font-extrabold !text-[#2457a8] no-underline shadow-[inset_0_0_0_1.5px_#c5d5ec]"
          >
            Batal
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setLangkah((n) => n - 1)}
            className="h-[50px] flex-1 rounded-[14px] bg-white !text-sm !font-extrabold !text-[#2457a8] shadow-[inset_0_0_0_1.5px_#c5d5ec]"
          >
            Kembali
          </button>
        )}
        {langkah < 3 ? (
          <button
            type="button"
            disabled={langkah === 1 ? !detailLengkap : baris.length === 0}
            onClick={() => setLangkah((n) => n + 1)}
            className="h-[50px] flex-[2] rounded-[14px] bg-[#2457a8] !text-[15px] !font-black !text-white disabled:opacity-50"
          >
            {langkah === 1 ? "Lanjut: pilih karyawan" : "Lanjut: periksa"}
          </button>
        ) : (
          <div className="flex-[2]">{tombolUtama}</div>
        )}
      </div>
    </div>
  );
}
