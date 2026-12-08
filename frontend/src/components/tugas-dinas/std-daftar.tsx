"use client";

// ==================================================
// FILE: frontend/src/components/tugas-dinas/std-daftar.tsx
// FUNGSI: Halaman daftar "STD" dan "STD Akomodasi" (desain navy):
// kartu angka, pencarian + tab status + filter bulan, tabel dengan kolom
// "Alur approval". Tombol Buat membuka halaman form penuh (bukan popup).
// ==================================================

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import {
  alurApprovalSurat,
  formatRupiah,
  rentangTanggalStd,
  suratTugasApi,
  type HasilHalaman,
  type SuratTugasDinas,
} from "@/lib/surat-tugas-dinas-api";
import { PaginationBar, hitungTotalHalaman } from "@/components/pagination/pagination-bar";

const UKURAN_HALAMAN = 20;
const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

const TAB = [
  { key: "", label: "Semua" },
  { key: "MENUNGGU", label: "Menunggu" },
  { key: "DISETUJUI", label: "Disetujui" },
  { key: "DITOLAK", label: "Ditolak" },
];

const WARNA_ALUR = {
  hijau: "bg-[#d3e6da] text-[#1d5e3a]",
  kuning: "bg-[#ecdfbf] text-[#6e4a00]",
  merah: "bg-[#f1dcd9] text-[#7a1d16]",
};

type Angka = { bulanIni: number; menungguSh: number; menungguPjo: number; disetujui: number };

export function StdDaftar({ akomodasi }: { akomodasi: boolean }) {
  const [tab, setTab] = useState("");
  const [cari, setCari] = useState("");
  const [bulanTahun, setBulanTahun] = useState("");
  const [halaman, setHalaman] = useState(1);
  const [daftar, setDaftar] = useState<SuratTugasDinas[]>([]);
  const [total, setTotal] = useState(0);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [angka, setAngka] = useState<Angka | null>(null);
  // Naikkan untuk memuat ulang daftar & kartu angka (mis. setelah hapus).
  const [versi, setVersi] = useState(0);

  const dasarForm = akomodasi ? "/hc/tugas-dinas/buat-akomodasi/baru" : "/hc/tugas-dinas/buat/baru";

  // 12 bulan terakhir untuk filter "Desember 2026".
  const pilihanBulan = useMemo(() => {
    const sekarang = new Date();
    return Array.from({ length: 12 }, (_, i) => {
      const t = new Date(sekarang.getFullYear(), sekarang.getMonth() - i, 1);
      return { nilai: `${t.getMonth() + 1}-${t.getFullYear()}`, label: `${NAMA_BULAN[t.getMonth()]} ${t.getFullYear()}` };
    });
  }, []);

  useEffect(() => {
    let aktif = true;
    const p = new URLSearchParams({
      halaman: String(halaman),
      ukuranHalaman: String(UKURAN_HALAMAN),
      denganAkomodasi: String(akomodasi),
    });
    if (tab) p.set("status", tab);
    if (cari.trim()) p.set("cari", cari.trim());
    if (bulanTahun) {
      const [bulan, tahun] = bulanTahun.split("-");
      p.set("bulan", bulan);
      p.set("tahun", tahun);
    }
    suratTugasApi
      .ambil<HasilHalaman<SuratTugasDinas>>(`?${p.toString()}`)
      .then((hasil) => {
        if (!aktif) return;
        setDaftar(hasil.data);
        setTotal(hasil.total);
        setGalat(null);
      })
      .catch((error: Error) => {
        if (aktif) setGalat(error.message);
      })
      .finally(() => {
        if (aktif) setMemuat(false);
      });
    return () => {
      aktif = false;
    };
  }, [akomodasi, tab, cari, bulanTahun, halaman, versi]);

  // Kartu angka: dihitung dari endpoint daftar (ukuran 1, cukup total-nya).
  useEffect(() => {
    let aktif = true;
    const sekarang = new Date();
    const hitung = async (tambahan: Record<string, string>) => {
      const p = new URLSearchParams({ ukuranHalaman: "1", denganAkomodasi: String(akomodasi), ...tambahan });
      const hasil = await suratTugasApi.ambil<HasilHalaman<SuratTugasDinas>>(`?${p.toString()}`);
      return hasil.total;
    };
    Promise.all([
      hitung({ bulan: String(sekarang.getMonth() + 1), tahun: String(sekarang.getFullYear()) }),
      hitung({ status: "MENUNGGU_SH" }),
      hitung({ status: "MENUNGGU_PJO" }),
      hitung({ status: "DISETUJUI" }),
    ])
      .then(([bulanIni, menungguSh, menungguPjo, disetujui]) => {
        if (aktif) setAngka({ bulanIni, menungguSh, menungguPjo, disetujui });
      })
      .catch(() => {
        if (aktif) setAngka(null);
      });
    return () => {
      aktif = false;
    };
  }, [akomodasi, versi]);

  function gantiFilter(aksi: () => void) {
    aksi();
    setHalaman(1);
    setMemuat(true);
  }

  function gantiHalaman(nilai: number) {
    setHalaman(nilai);
    setMemuat(true);
  }

  async function hapus(item: SuratTugasDinas) {
    if (!window.confirm(`Hapus surat ${item.nomor}? Data yang dihapus tidak dapat dikembalikan.`)) return;
    setGalat(null);
    try {
      await suratTugasApi.hapus<{ message: string }>(`/${item.id}`);
      setVersi((v) => v + 1);
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  const kartu = [
    { label: "Bulan ini", nilai: angka?.bulanIni, warna: "text-[#5b6b82]" },
    { label: "Menunggu SH", nilai: angka?.menungguSh, warna: "text-[#6e4a00]" },
    { label: "Menunggu PJO", nilai: angka?.menungguPjo, warna: "text-[#6e4a00]" },
    { label: "Disetujui", nilai: angka?.disetujui, warna: "text-[#1d5e3a]" },
  ];

  const kolom = akomodasi
    ? ["Nomor", "Tujuan", "Tanggal", "Karyawan", "Total", "Alur approval", "Aksi"]
    : ["Nomor", "Tujuan", "Tanggal", "Karyawan", "Alur approval", "Aksi"];

  return (
    <div className="flex flex-col gap-5 text-[#1a2638]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[12.5px] font-bold text-[#5b6b82]">Surat Tugas Dinas</span>
          <h1 className="m-0 text-[26px] font-black leading-tight">{akomodasi ? "Daftar STD Akomodasi" : "Daftar STD"}</h1>
        </div>
        <Link
          href={dasarForm}
          className="flex h-[46px] items-center gap-2 rounded-xl bg-[#2457a8] px-5 text-[14.5px] font-black !text-white no-underline transition hover:bg-[#1d4a91]"
        >
          <Plus className="h-[18px] w-[18px]" strokeWidth={2.4} />
          {akomodasi ? "Buat STD Akomodasi" : "Buat STD"}
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {kartu.map((item) => (
          <div key={item.label} className="flex flex-col gap-1 rounded-2xl bg-white px-[18px] py-4">
            <span className={`text-xs font-extrabold ${item.warna}`}>{item.label}</span>
            <strong className="text-[26px] font-black">{item.nilai ?? "–"}</strong>
          </div>
        ))}
      </div>

      <section className="flex flex-col gap-3.5 rounded-[18px] bg-white px-4 py-5 md:px-[22px]">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex h-[42px] min-w-[240px] flex-1 items-center gap-2 rounded-xl bg-[#f3f6fa] px-3.5 text-[13.5px] font-semibold text-[#5b6b82]">
            <Search className="h-4 w-4 shrink-0" />
            <input
              value={cari}
              onChange={(event) => gantiFilter(() => setCari(event.target.value))}
              placeholder="Cari nomor, nama karyawan, atau tujuan"
              className="min-w-0 flex-1 border-0 bg-transparent text-[#1a2638] outline-none"
            />
          </label>
          <div className="flex gap-1.5 overflow-x-auto rounded-xl bg-[#f3f6fa] p-1 text-[12.5px] font-extrabold">
            {TAB.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => gantiFilter(() => setTab(item.key))}
                className={`h-[34px] shrink-0 rounded-[9px] px-3.5 ${tab === item.key ? "bg-[#1d3456] !text-white" : "bg-transparent !text-[#4b5b72]"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <select
            aria-label="Filter bulan"
            value={bulanTahun}
            onChange={(event) => gantiFilter(() => setBulanTahun(event.target.value))}
            className="h-[42px] rounded-xl border-0 bg-[#f3f6fa] px-3.5 text-[13px] font-bold text-[#4b5b72] outline-none"
          >
            <option value="">Semua bulan</option>
            {pilihanBulan.map((item) => (
              <option key={item.nilai} value={item.nilai}>{item.label}</option>
            ))}
          </select>
        </div>

        {galat ? (
          <div className="rounded-xl bg-[#f1dcd9] px-4 py-3 text-sm font-bold text-[#7a1d16]">{galat}</div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-center text-[13.5px]">
            <thead>
              <tr className="text-xs text-[#5b6b82]">
                {kolom.map((judul) => (
                  <th key={judul} className="border-b border-[#e1e8f1] px-2 py-2.5 text-center font-extrabold">{judul}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {memuat ? (
                <tr>
                  <td colSpan={kolom.length} className="py-10 text-center text-sm font-bold text-[#5b6b82]">Memuat data...</td>
                </tr>
              ) : daftar.length === 0 ? (
                <tr>
                  <td colSpan={kolom.length} className="py-10 text-center text-sm font-bold text-[#5b6b82]">
                    {akomodasi ? "Belum ada STD Akomodasi." : "Belum ada surat tugas."}
                  </td>
                </tr>
              ) : (
                daftar.map((item) => {
                  const alur = alurApprovalSurat(item);
                  const bisaAkomodasi = !akomodasi && item.status === "DISETUJUI" && item.jenisPelaksanaan === "OFFLINE";
                  return (
                    <tr key={item.id}>
                      <td className="border-b border-[#eef2f7] px-2 py-[13px] font-extrabold">{item.nomor}</td>
                      <td className="border-b border-[#eef2f7] px-2 py-[13px] font-bold">{item.tujuanLokasi}</td>
                      <td className="whitespace-nowrap border-b border-[#eef2f7] px-2 py-[13px] text-[#4b5b72]">{rentangTanggalStd(item.tanggalMulai, item.tanggalSelesai)}</td>
                      <td className="whitespace-nowrap border-b border-[#eef2f7] px-2 py-[13px] text-[#4b5b72]">{item.karyawan.length} orang</td>
                      {akomodasi ? (
                        <td className="whitespace-nowrap border-b border-[#eef2f7] px-2 py-[13px] font-extrabold">{formatRupiah(item.jumlahAkomodasi)}</td>
                      ) : null}
                      <td className="border-b border-[#eef2f7] px-2 py-[13px]">
                        <span className={`whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11.5px] font-extrabold ${WARNA_ALUR[alur.nada]}`}>{alur.teks}</span>
                      </td>
                      <td className="whitespace-nowrap border-b border-[#eef2f7] px-2 py-[13px] font-extrabold">
                        <Link href={`/hc/tugas-dinas/${item.id}`} className="!text-[#2457a8] no-underline hover:underline">Lihat</Link>
                        {bisaAkomodasi ? (
                          <>
                            {" · "}
                            <Link href={`/hc/tugas-dinas/buat-akomodasi/baru?asal=${item.id}`} className="!text-[#2457a8] no-underline hover:underline">Buat akomodasi</Link>
                          </>
                        ) : null}
                        {item.status === "MENUNGGU_SH" || item.status === "MENUNGGU_PJO" ? (
                          <>
                            {" · "}
                            <Link href={`${dasarForm}?edit=${item.id}`} className="!text-[#2457a8] no-underline hover:underline">Edit</Link>
                          </>
                        ) : null}
                        {item.status === "DITOLAK" ? (
                          <>
                            {" · "}
                            <Link href={`${dasarForm}?edit=${item.id}`} className="!text-[#2457a8] no-underline hover:underline">Perbaiki</Link>
                          </>
                        ) : null}
                        {" · "}
                        <button type="button" onClick={() => void hapus(item)} className="!text-[13.5px] !font-extrabold !text-[#7a1d16] hover:underline">Hapus</button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar halaman={halaman} totalHalaman={hitungTotalHalaman(total, UKURAN_HALAMAN)} onGanti={gantiHalaman} />

        <span className="text-center text-xs font-semibold text-[#5b6b82]">
          {akomodasi
            ? "STD Akomodasi dibuat dari STD yang sudah disetujui SH & PJO, lalu disetujui ulang oleh SH & PJO."
            : "STD yang sudah disetujui SH & PJO bisa langsung dibuatkan STD Akomodasi dari tombol “Buat akomodasi”."}
        </span>
      </section>
    </div>
  );
}
