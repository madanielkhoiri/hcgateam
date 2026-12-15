"use client";

// ==================================================
// FILE: frontend/src/components/tugas-dinas/std-form-akomodasi.tsx
// FUNGSI: Halaman penuh "Buat STD Akomodasi" (desain navy).
// 1) Pilih STD yang sudah disetujui (semua karyawannya ikut),
// 2) isi uang per karyawan dalam tabel (HP: kartu per karyawan),
// total Makan/Transport/Laundry di kartu navy. ?asal=<id> memilih STD
// langsung (dari tombol "Buat akomodasi"), ?edit=<id> mengubah.
// ==================================================

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  durasiHariTugas,
  formatAngkaIsian,
  formatRupiah,
  rentangTanggalStd,
  suratTugasApi,
  type PilihanKaryawanAkomodasi,
  type SuratTugasDinas,
} from "@/lib/surat-tugas-dinas-api";

type Baris = {
  nrp: string;
  nama: string;
  departemen: string;
  jabatan: string;
  uangPerMakan: string;
  frekuensiMakan: string;
  transport: string;
  ruteLokal: string;
  laundry: string;
};

type StdAsal = {
  id: number;
  nomor: string;
  tujuanLokasi: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  keteranganTugas: string;
};

const angka = (nilai: string) => Number(nilai.replace(/\D/g, "")) || 0;
const totalMakan = (b: Baris) => angka(b.uangPerMakan) * angka(b.frekuensiMakan);

function ringkasRupiah(nilai: number) {
  if (nilai >= 1_000_000) return `Rp ${(nilai / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 2 })} jt`;
  if (nilai >= 1_000) return `Rp ${Math.round(nilai / 1_000)} rb`;
  return `Rp ${nilai}`;
}

const KELAS_INPUT =
  "h-10 w-full rounded-[11px] border-[1.5px] border-[#d6dfea] bg-white px-3 text-[13.5px] font-bold text-[#1a2638] outline-none focus:border-[#2457a8]";
const KELAS_LABEL = "flex flex-col gap-[5px] text-xs font-extrabold text-[#4b5b72]";

export function StdFormAkomodasi() {
  const router = useRouter();
  const params = useSearchParams();
  const idEdit = Number(params.get("edit")) || null;
  const idAsal = Number(params.get("asal")) || null;

  const [memuatAwal, setMemuatAwal] = useState(!!(idEdit || idAsal));
  const [asal, setAsal] = useState<StdAsal | null>(null);
  const [baris, setBaris] = useState<Baris[]>([]);
  const [hotel, setHotel] = useState("");
  const [transportasi, setTransportasi] = useState("");
  const [rute, setRute] = useState("");
  const [barisTerbuka, setBarisTerbuka] = useState(0);

  const [gantiAsal, setGantiAsal] = useState(false);
  const [cari, setCari] = useState("");
  const [pilihan, setPilihan] = useState<PilihanKaryawanAkomodasi[]>([]);
  const [mencari, setMencari] = useState(false);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  function isiDariStd(surat: SuratTugasDinas) {
    setAsal({
      id: surat.id,
      nomor: surat.nomor,
      tujuanLokasi: surat.tujuanLokasi,
      tanggalMulai: surat.tanggalMulai.slice(0, 10),
      tanggalSelesai: surat.tanggalSelesai.slice(0, 10),
      keteranganTugas: surat.keteranganTugas,
    });
    setBaris(
      surat.karyawan.map((k) => ({
        nrp: k.nrp,
        nama: k.nama,
        departemen: k.departemen,
        jabatan: k.jabatan,
        uangPerMakan: "",
        frekuensiMakan: "",
        transport: "",
        ruteLokal: "",
        laundry: "",
      })),
    );
    setBarisTerbuka(0);
    setGantiAsal(false);
  }

  // Muat awal: mode edit (STD Akomodasi yang ada) atau ?asal= (STD disetujui).
  useEffect(() => {
    if (!idEdit && !idAsal) return;
    let aktif = true;
    void (async () => {
      try {
        if (idEdit) {
          const surat = await suratTugasApi.ambil<SuratTugasDinas>(`/${idEdit}`);
          if (!aktif) return;
          setAsal({
            id: surat.suratTugasAsalId ?? 0,
            nomor: surat.suratTugasAsal?.nomor ?? surat.nomor,
            tujuanLokasi: surat.tujuanLokasi,
            tanggalMulai: surat.tanggalMulai.slice(0, 10),
            tanggalSelesai: surat.tanggalSelesai.slice(0, 10),
            keteranganTugas: surat.keteranganTugas,
          });
          setHotel(surat.penginapanHotel ?? "");
          setTransportasi(surat.bantuanTransportasi ?? "");
          setRute(surat.rutePerjalanan ?? "");
          setBaris(
            surat.karyawan.map((k) => ({
              nrp: k.nrp,
              nama: k.nama,
              departemen: k.departemen,
              jabatan: k.jabatan,
              uangPerMakan:
                k.frekuensiMakan && k.uangPerjalananNominal ? String(Math.round(k.uangPerjalananNominal / k.frekuensiMakan)) : "",
              frekuensiMakan: k.frekuensiMakan ? String(k.frekuensiMakan) : "",
              transport: k.akomodasiNominal ? String(k.akomodasiNominal) : "",
              ruteLokal: k.ruteTransportasiLokal ?? "",
              laundry: k.laundryNominal ? String(k.laundryNominal) : "",
            })),
          );
        } else if (idAsal) {
          const surat = await suratTugasApi.ambil<SuratTugasDinas>(`/${idAsal}`);
          if (!aktif) return;
          if (surat.status !== "DISETUJUI" || surat.denganAkomodasi) {
            setGalat("STD ini belum disetujui SH, jadi belum bisa dibuatkan akomodasi.");
          } else {
            isiDariStd(surat);
          }
        }
      } catch (error) {
        if (aktif) setGalat((error as Error).message);
      } finally {
        if (aktif) setMemuatAwal(false);
      }
    })();
    return () => {
      aktif = false;
    };
  }, [idEdit, idAsal]);

  const perluPilih = !asal || gantiAsal;

  // Daftar STD disetujui untuk dipilih (dikelompokkan per surat).
  useEffect(() => {
    if (!perluPilih || idEdit) return;
    let aktif = true;
    const timer = setTimeout(() => {
      void (async () => {
        setMencari(true);
        try {
          const kata = cari.trim();
          const hasil = await suratTugasApi.ambil<PilihanKaryawanAkomodasi[]>(
            `/pilihan-akomodasi${kata ? `?cari=${encodeURIComponent(kata)}` : ""}`,
          );
          if (aktif) setPilihan(hasil);
        } catch {
          if (aktif) setPilihan([]);
        } finally {
          if (aktif) setMencari(false);
        }
      })();
    }, 300);
    return () => {
      aktif = false;
      clearTimeout(timer);
    };
  }, [cari, perluPilih, idEdit]);

  const grupPilihan = useMemo(() => {
    const peta = new Map<number, { item: PilihanKaryawanAkomodasi; jumlah: number }>();
    for (const item of pilihan) {
      const ada = peta.get(item.suratTugasId);
      if (ada) ada.jumlah += 1;
      else peta.set(item.suratTugasId, { item, jumlah: 1 });
    }
    return [...peta.values()];
  }, [pilihan]);

  async function pilihStd(id: number) {
    setGalat(null);
    try {
      isiDariStd(await suratTugasApi.ambil<SuratTugasDinas>(`/${id}`));
      setCari("");
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  const durasi = asal ? durasiHariTugas(asal.tanggalMulai, asal.tanggalSelesai) : 0;
  const laundryBerlaku = durasi >= 3;
  const totalBaris = (b: Baris) => totalMakan(b) + angka(b.transport) + (laundryBerlaku ? angka(b.laundry) : 0);
  const jumlahMakan = baris.reduce((t, b) => t + totalMakan(b), 0);
  const jumlahTransport = baris.reduce((t, b) => t + angka(b.transport), 0);
  const jumlahLaundry = laundryBerlaku ? baris.reduce((t, b) => t + angka(b.laundry), 0) : 0;
  const jumlahTotal = jumlahMakan + jumlahTransport + jumlahLaundry;

  function ubah(index: number, kolom: keyof Baris, nilai: string) {
    setBaris((lama) => lama.map((b, i) => (i === index ? { ...b, [kolom]: nilai } : b)));
  }

  function samakanSemua() {
    if (baris.length < 2) return;
    const [pertama] = baris;
    setBaris((lama) =>
      lama.map((b) => ({
        ...b,
        uangPerMakan: pertama.uangPerMakan,
        frekuensiMakan: pertama.frekuensiMakan,
        transport: pertama.transport,
        ruteLokal: pertama.ruteLokal,
        laundry: pertama.laundry,
      })),
    );
  }

  const KOLOM_BANDING: Array<{ kolom: keyof Baris; label: (b: Baris) => string }> = [
    { kolom: "frekuensiMakan", label: (b) => `Makan ${angka(b.frekuensiMakan)}x` },
    { kolom: "uangPerMakan", label: (b) => `Makan ${formatRupiah(angka(b.uangPerMakan))}/x` },
    { kolom: "transport", label: (b) => `Transport ${formatRupiah(angka(b.transport))}` },
    { kolom: "laundry", label: (b) => `Laundry ${formatRupiah(angka(b.laundry))}` },
    { kolom: "ruteLokal", label: () => "Rute lokal" },
  ];
  const bedaDariPertama = (b: Baris, kolom: keyof Baris) => baris.length > 1 && b !== baris[0] && b[kolom] !== baris[0][kolom];

  async function simpan() {
    if (!asal) return;
    setProses(true);
    setGalat(null);
    try {
      const payload = {
        nomor: asal.nomor,
        denganAkomodasi: true,
        jenisPelaksanaan: "OFFLINE",
        tujuanLokasi: asal.tujuanLokasi,
        tanggalMulai: asal.tanggalMulai,
        tanggalSelesai: asal.tanggalSelesai,
        keteranganTugas: asal.keteranganTugas,
        suratTugasAsalId: asal.id,
        penginapanHotel: hotel.trim() || undefined,
        bantuanTransportasi: transportasi.trim() || undefined,
        rutePerjalanan: rute.trim() || undefined,
        karyawan: baris.map((b) => ({
          nrp: b.nrp,
          nama: b.nama,
          departemen: b.departemen,
          jabatan: b.jabatan,
          ...(totalMakan(b) > 0 ? { uangPerjalananNominal: totalMakan(b), frekuensiMakan: angka(b.frekuensiMakan) } : {}),
          akomodasiNominal: angka(b.transport) || undefined,
          ruteTransportasiLokal: b.ruteLokal.trim() || undefined,
          ...(laundryBerlaku ? { laundryNominal: angka(b.laundry) || undefined } : {}),
        })),
      };
      if (idEdit) await suratTugasApi.ubah<SuratTugasDinas>(`/${idEdit}`, payload);
      else await suratTugasApi.kirim<SuratTugasDinas>("", payload);
      router.push("/hc/tugas-dinas/buat-akomodasi");
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  if (memuatAwal) {
    return <div className="py-16 text-center text-sm font-bold text-[#5b6b82]">Memuat STD...</div>;
  }

  const isian = (index: number, kolom: keyof Baris, lebar: string, label: string, rupiah = true) => (
    <input
      aria-label={`${label} ${baris[index].nama}`}
      inputMode={kolom === "ruteLokal" ? "text" : "numeric"}
      value={rupiah ? formatAngkaIsian(baris[index][kolom]) : baris[index][kolom]}
      onChange={(e) => ubah(index, kolom, rupiah ? e.target.value.replace(/\D/g, "") : kolom === "frekuensiMakan" ? e.target.value.replace(/\D/g, "") : e.target.value)}
      placeholder={kolom === "ruteLokal" ? "Bandara – hotel" : "0"}
      className={`h-[34px] rounded-[9px] border-[1.5px] bg-white text-center text-[13px] font-bold text-[#1a2638] outline-none focus:border-[#2457a8] ${lebar} ${
        bedaDariPertama(baris[index], kolom) ? "border-[#e0a526]" : "border-[#d6dfea]"
      }`}
    />
  );

  const pemilihStd = (
    <div className="flex flex-col gap-2">
      <label className="flex h-[42px] items-center gap-2 rounded-[11px] border-[1.5px] border-[#2457a8] bg-white px-3 text-[13.5px] font-semibold text-[#5b6b82]">
        <Search className="h-4 w-4 shrink-0" />
        <input
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Cari nomor STD, keterangan tugas, atau nama karyawan"
          className="min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-[#1a2638] outline-none"
        />
      </label>
      <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
        {mencari ? (
          <span className="px-1 py-2 text-[13px] font-bold text-[#5b6b82]">Mencari...</span>
        ) : grupPilihan.length === 0 ? (
          <span className="px-1 py-2 text-[13px] font-bold text-[#5b6b82]">Tidak ada STD disetujui yang cocok.</span>
        ) : (
          grupPilihan.map(({ item, jumlah }) => (
            <button
              key={item.suratTugasId}
              type="button"
              onClick={() => void pilihStd(item.suratTugasId)}
              className="flex flex-col items-start gap-0.5 rounded-xl border border-[#e1e8f1] px-3.5 py-2.5 text-left hover:border-[#2457a8] hover:bg-[#f2f6fd]"
            >
              <strong className="text-[13.5px] font-black text-[#1a2638]">{item.nomorSurat} · {item.tujuanLokasi}</strong>
              <span className="text-xs font-semibold text-[#4b5b72]">
                {rentangTanggalStd(item.tanggalMulai, item.tanggalSelesai, true)} · {item.keteranganTugas}{cari.trim() ? "" : ` · ${jumlah} karyawan`}
              </span>
            </button>
          ))
        )}
      </div>
      {asal && gantiAsal ? (
        <button type="button" onClick={() => setGantiAsal(false)} className="self-start !text-[13px] !font-extrabold !text-[#2457a8]">
          Batal ganti
        </button>
      ) : null}
    </div>
  );

  const kartuAsal = asal ? (
    <div className="flex items-center gap-3.5 rounded-[14px] border-[1.5px] border-[#2457a8] bg-[#f2f6fd] px-3.5 py-3">
      <span className="shrink-0 rounded-full bg-[#d3e6da] px-2.5 py-[3px] text-[11px] font-black text-[#1d5e3a]">SH ✓ · PJO manual</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className="truncate text-sm font-black">{asal.nomor} · {asal.tujuanLokasi}</strong>
        <span className="truncate text-xs font-semibold text-[#4b5b72]">
          {rentangTanggalStd(asal.tanggalMulai, asal.tanggalSelesai, true)} · {durasi} hari · {asal.keteranganTugas} · {baris.length} karyawan
        </span>
      </span>
      {!idEdit ? (
        <button type="button" onClick={() => setGantiAsal(true)} className="shrink-0 !text-[13px] !font-extrabold !text-[#2457a8]">
          Ganti
        </button>
      ) : null}
    </div>
  ) : null;

  const isianUmum = (
    <div className="grid gap-3 lg:grid-cols-3">
      <label className={KELAS_LABEL}>
        Penginapan / hotel
        <input className={KELAS_INPUT} value={hotel} onChange={(e) => setHotel(e.target.value)} placeholder="Hotel Aston Tanjung" />
      </label>
      <label className={KELAS_LABEL}>
        Bantuan transportasi
        <input className={KELAS_INPUT} value={transportasi} onChange={(e) => setTransportasi(e.target.value)} placeholder="Travel & tiket pesawat" />
      </label>
      <label className={KELAS_LABEL}>
        Rute perjalanan
        <input className={KELAS_INPUT} value={rute} onChange={(e) => setRute(e.target.value)} placeholder="BPN – Tanjung (PP)" />
      </label>
    </div>
  );

  const catatanLaundry = asal
    ? laundryBerlaku
      ? `Laundry otomatis muncul karena perjalanan ${durasi} hari (minimal 3 hari).`
      : `Laundry tidak berlaku karena perjalanan ${durasi} hari (minimal 3 hari).`
    : "";

  const tombolSimpan = (kelas: string) => (
    <button
      type="button"
      onClick={() => void simpan()}
      disabled={proses || !asal || gantiAsal || baris.length === 0}
      className={`flex items-center justify-center bg-[#2457a8] !font-black !text-white transition hover:bg-[#1d4a91] disabled:cursor-not-allowed disabled:opacity-50 ${kelas}`}
    >
      {proses ? "Menyimpan..." : idEdit ? "Simpan perubahan" : "Simpan STD Akomodasi"}
    </button>
  );

  return (
    <div className="flex flex-col gap-3.5 text-[#1a2638]">
      {/* HP: header navy dengan total */}
      <div className="-mx-4 -mt-5 flex flex-col gap-2 bg-[#1d3456] px-5 pb-5 pt-[18px] text-[#eef3fa] md:mx-0 md:mt-0 md:rounded-3xl lg:hidden">
        <span className="text-xs font-bold text-[#a9bad3]">STD Akomodasi{asal ? ` · dari ${asal.nomor}` : ""}</span>
        <h1 className="m-0 text-xl font-black leading-tight">
          {asal ? `${asal.tujuanLokasi}, ${rentangTanggalStd(asal.tanggalMulai, asal.tanggalSelesai)}` : idEdit ? "Edit STD Akomodasi" : "Buat STD Akomodasi"}
        </h1>
        <span className="mt-1 text-xs font-bold text-[#a9bad3]">Total uang akomodasi</span>
        <strong className="text-[28px] font-black leading-none">{formatRupiah(jumlahTotal)}</strong>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] font-bold text-[#c4d1e4]">
          <span>Makan {ringkasRupiah(jumlahMakan)}</span>
          <span>Transport {ringkasRupiah(jumlahTransport)}</span>
          {laundryBerlaku ? <span>Laundry {ringkasRupiah(jumlahLaundry)}</span> : null}
        </div>
      </div>

      {/* PC: judul */}
      <div className="hidden flex-col gap-0.5 lg:flex">
        <Link href="/hc/tugas-dinas/buat-akomodasi" className="text-[12.5px] font-extrabold !text-[#2457a8] no-underline">← STD Akomodasi</Link>
        <h1 className="m-0 text-2xl font-black">{idEdit ? "Edit STD Akomodasi" : "Buat STD Akomodasi"}</h1>
      </div>

      {galat ? <div className="rounded-xl bg-[#f1dcd9] px-4 py-3 text-sm font-bold text-[#7a1d16]">{galat}</div> : null}

      <div className="grid items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex min-w-0 flex-col gap-3.5">
          <section className="flex flex-col gap-2.5 rounded-[18px] bg-white px-4 py-4 lg:px-5">
            <h2 className="m-0 text-[15px] font-black"><span className="max-lg:hidden">1 · </span>Dari STD yang sudah disetujui</h2>
            {perluPilih && !idEdit ? pemilihStd : kartuAsal}
            {asal && !gantiAsal ? isianUmum : null}
          </section>

          {asal && !gantiAsal ? (
            <>
              {/* PC: tabel uang per karyawan */}
              <section className="hidden flex-col gap-2 rounded-[18px] bg-white px-5 py-4 lg:flex">
                <div className="flex items-baseline justify-between">
                  <h2 className="m-0 text-[15px] font-black">2 · Uang per karyawan</h2>
                  {baris.length > 1 ? (
                    <button type="button" onClick={samakanSemua} className="!text-[13px] !font-extrabold !text-[#2457a8]">
                      Samakan semua seperti baris pertama
                    </button>
                  ) : null}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-center text-[13px]">
                    <thead>
                      <tr className="text-[11.5px] text-[#5b6b82]">
                        <th className="border-b border-[#e1e8f1] px-1 py-2 text-left font-extrabold">Karyawan</th>
                        <th className="border-b border-[#e1e8f1] px-1 py-2 font-extrabold">Makan / x</th>
                        <th className="border-b border-[#e1e8f1] px-1 py-2 font-extrabold">Kali makan</th>
                        <th className="border-b border-[#e1e8f1] px-1 py-2 font-extrabold">Transport</th>
                        <th className="border-b border-[#e1e8f1] px-1 py-2 font-extrabold">Rute lokal</th>
                        {laundryBerlaku ? <th className="border-b border-[#e1e8f1] px-1 py-2 font-extrabold">Laundry</th> : null}
                        <th className="border-b border-[#e1e8f1] px-1 py-2 font-extrabold">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {baris.map((b, i) => (
                        <tr key={b.nrp}>
                          <td className="whitespace-nowrap border-b border-[#eef2f7] px-1 py-[9px] text-left font-extrabold">{b.nama}</td>
                          <td className="border-b border-[#eef2f7] px-1 py-[9px]">{isian(i, "uangPerMakan", "w-[78px]", "Makan per kali")}</td>
                          <td className="border-b border-[#eef2f7] px-1 py-[9px]">{isian(i, "frekuensiMakan", "w-12", "Kali makan", false)}</td>
                          <td className="border-b border-[#eef2f7] px-1 py-[9px]">{isian(i, "transport", "w-[84px]", "Transport")}</td>
                          <td className="border-b border-[#eef2f7] px-1 py-[9px]">{isian(i, "ruteLokal", "w-[150px]", "Rute lokal", false)}</td>
                          {laundryBerlaku ? <td className="border-b border-[#eef2f7] px-1 py-[9px]">{isian(i, "laundry", "w-[78px]", "Laundry")}</td> : null}
                          <td className="whitespace-nowrap border-b border-[#eef2f7] px-1 py-[9px] font-black">{formatRupiah(totalBaris(b))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <span className="pt-1.5 text-center text-xs font-semibold text-[#5b6b82]">{catatanLaundry}</span>
              </section>

              {/* HP: kartu per karyawan */}
              <div className="flex flex-col gap-3 lg:hidden">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-[0.08em] text-[#4b5b72]">Uang per karyawan</span>
                  {baris.length > 1 ? (
                    <button type="button" onClick={samakanSemua} className="!text-xs !font-extrabold !text-[#2457a8]">Samakan semua</button>
                  ) : null}
                </div>
                {baris.map((b, i) => {
                  if (i !== barisTerbuka) {
                    const beda = KOLOM_BANDING.find((k) => bedaDariPertama(b, k.kolom));
                    return (
                      <button
                        key={b.nrp}
                        type="button"
                        onClick={() => setBarisTerbuka(i)}
                        className="flex items-center justify-between rounded-2xl bg-white p-3.5 text-left"
                      >
                        <span className="flex flex-col gap-0.5">
                          <strong className="text-[14.5px] font-black text-[#1a2638]">{b.nama}</strong>
                          <span className={`text-xs font-semibold ${beda ? "text-[#6e4a00]" : "text-[#5b6b82]"}`}>
                            {i === 0 ? "Ketuk untuk mengisi" : beda ? `${beda.label(b)} · beda dari lainnya` : "Sama seperti baris pertama"}
                          </span>
                        </span>
                        <strong className="text-sm font-black text-[#1a2638]">{formatRupiah(totalBaris(b))}</strong>
                      </button>
                    );
                  }
                  const isianHp = (kolom: keyof Baris, label: string, rupiah = true) => (
                    <label className="flex flex-col gap-1 text-[11.5px] font-extrabold text-[#4b5b72]">
                      {label}
                      <input
                        inputMode={kolom === "ruteLokal" ? "text" : "numeric"}
                        value={rupiah ? formatAngkaIsian(b[kolom]) : b[kolom]}
                        onChange={(e) => ubah(i, kolom, rupiah || kolom === "frekuensiMakan" ? e.target.value.replace(/\D/g, "") : e.target.value)}
                        placeholder={kolom === "ruteLokal" ? "Bandara – hotel" : "0"}
                        className="h-[42px] rounded-[11px] border-[1.5px] border-[#d6dfea] px-2.5 text-sm font-bold text-[#1a2638] outline-none focus:border-[#2457a8]"
                      />
                    </label>
                  );
                  return (
                    <div key={b.nrp} className="flex flex-col gap-2.5 rounded-2xl bg-white p-3.5">
                      <div className="flex items-baseline justify-between">
                        <strong className="text-[14.5px] font-black">{b.nama}</strong>
                        <strong className="text-sm font-black">{formatRupiah(totalBaris(b))}</strong>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {isianHp("uangPerMakan", "Makan / x")}
                        {isianHp("frekuensiMakan", "Kali makan", false)}
                        {isianHp("transport", "Transport")}
                        {laundryBerlaku ? isianHp("laundry", "Laundry") : isianHp("ruteLokal", "Rute lokal", false)}
                        {laundryBerlaku ? <div className="col-span-2">{isianHp("ruteLokal", "Rute lokal", false)}</div> : null}
                      </div>
                    </div>
                  );
                })}
                <span className="text-center text-xs font-semibold text-[#5b6b82]">{catatanLaundry}</span>
              </div>
            </>
          ) : null}
        </div>

        <aside className="hidden flex-col gap-3.5 lg:flex">
          <div className="flex flex-col gap-2.5 rounded-[18px] bg-[#1d3456] p-5 text-[#eef3fa]">
            <span className="text-xs font-extrabold tracking-[0.06em] text-[#a9bad3]">TOTAL UANG AKOMODASI</span>
            <strong className="text-[30px] font-black leading-none">{formatRupiah(jumlahTotal)}</strong>
            <div className="mt-1.5 flex flex-col gap-[7px] text-[13px] font-bold text-[#c4d1e4]">
              <span className="flex justify-between"><span>Makan</span><span>{formatRupiah(jumlahMakan)}</span></span>
              <span className="flex justify-between"><span>Transport</span><span>{formatRupiah(jumlahTransport)}</span></span>
              {laundryBerlaku ? <span className="flex justify-between"><span>Laundry</span><span>{formatRupiah(jumlahLaundry)}</span></span> : null}
            </div>
          </div>
          <div className="flex flex-col gap-1.5 rounded-[18px] bg-white px-[18px] py-4 text-[12.5px] font-bold text-[#4b5b72]">
            <span className="text-xs font-extrabold tracking-[0.06em]">CATATAN</span>
            <span>Data surat (nomor, tujuan, tanggal, karyawan) diambil dari STD asal dan tidak bisa diubah di sini.</span>
          </div>
          <div className="flex flex-col gap-2">
            {tombolSimpan("h-12 rounded-[13px] text-[14.5px]")}
            <Link
              href="/hc/tugas-dinas/buat-akomodasi"
              className="flex h-11 items-center justify-center rounded-[13px] bg-white text-[13.5px] font-extrabold !text-[#2457a8] no-underline shadow-[inset_0_0_0_1.5px_#c5d5ec]"
            >
              Batal
            </Link>
          </div>
        </aside>
      </div>

      {/* HP: tombol simpan */}
      <div className="flex flex-col gap-2 lg:hidden">
        {tombolSimpan("h-[50px] w-full rounded-[14px] text-[15px]")}
        <Link href="/hc/tugas-dinas/buat-akomodasi" className="text-center text-[13px] font-extrabold !text-[#2457a8] no-underline">Batal</Link>
      </div>
    </div>
  );
}
