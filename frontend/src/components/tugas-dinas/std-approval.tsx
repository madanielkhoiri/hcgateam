"use client";

// ==================================================
// FILE: frontend/src/components/tugas-dinas/std-approval.tsx
// FUNGSI: Menu Approval STD untuk Section Head & PJO (desain navy).
// "menunggu": surat yang menunggu keputusan Anda (Setujui / Tolak).
// "riwayat": surat yang pernah Anda setujui atau tolak.
// PC: daftar kartu kiri + detail kanan. HP: kartu terpilih terbuka.
// ==================================================

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTugasDinas } from "@/app/hc/tugas-dinas/layout";
import {
  EVENT_APPROVAL_STD_BERUBAH,
  durasiHariTugas,
  formatRupiah,
  formatTanggalWaktu,
  rentangTanggalStd,
  suratTugasApi,
  waktuRelatif,
  type HasilHalaman,
  type SuratTugasDinas,
} from "@/lib/surat-tugas-dinas-api";

type Mode = "menunggu" | "riwayat";

function labelRole(role: string | undefined) {
  if (role === "SECTION_HEAD") return "Section Head";
  if (role === "PJO") return "PJO";
  return "Admin";
}

function namaDepan(nama: string) {
  return nama.trim().split(/\s+/)[0] ?? nama;
}

export function StdApproval({ mode }: { mode: Mode }) {
  const { user } = useTugasDinas();
  const [daftar, setDaftar] = useState<SuratTugasDinas[]>([]);
  const [jumlahMenunggu, setJumlahMenunggu] = useState(0);
  const [dipilihId, setDipilihId] = useState<number | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [dialogTolak, setDialogTolak] = useState(false);
  const [alasan, setAlasan] = useState("");

  const ambilData = useCallback(async () => {
    const [hasil, menunggu] = await Promise.all([
      suratTugasApi.ambil<HasilHalaman<SuratTugasDinas>>(
        `?kotak=${mode === "menunggu" ? "menunggu-saya" : "riwayat-saya"}&ukuranHalaman=50`,
      ),
      mode === "menunggu"
        ? Promise.resolve(null)
        : suratTugasApi.ambil<HasilHalaman<SuratTugasDinas>>("?kotak=menunggu-saya&ukuranHalaman=1"),
    ]);
    return { daftar: hasil.data, jumlahMenunggu: menunggu ? menunggu.total : hasil.total };
  }, [mode]);

  const terapkan = useCallback((data: { daftar: SuratTugasDinas[]; jumlahMenunggu: number }) => {
    setDaftar(data.daftar);
    setJumlahMenunggu(data.jumlahMenunggu);
    setDipilihId((lama) => (lama && data.daftar.some((s) => s.id === lama) ? lama : data.daftar[0]?.id ?? null));
    setMemuat(false);
  }, []);

  useEffect(() => {
    let aktif = true;
    ambilData()
      .then((data) => {
        if (aktif) terapkan(data);
      })
      .catch((error: Error) => {
        if (!aktif) return;
        setGalat(error.message);
        setMemuat(false);
      });
    return () => {
      aktif = false;
    };
  }, [ambilData, terapkan]);

  async function muat() {
    try {
      terapkan(await ambilData());
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  const dipilih = daftar.find((s) => s.id === dipilihId) ?? null;
  const peranSaya = labelRole(user.role);

  async function setujui(surat: SuratTugasDinas) {
    setProses(true);
    setGalat(null);
    setSukses(null);
    try {
      await suratTugasApi.ubah<SuratTugasDinas>(`/${surat.id}/setujui`);
      setSukses(`Surat ${surat.nomor} disetujui.`);
      window.dispatchEvent(new Event(EVENT_APPROVAL_STD_BERUBAH));
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function tolak(surat: SuratTugasDinas) {
    setProses(true);
    setGalat(null);
    setSukses(null);
    try {
      await suratTugasApi.ubah<SuratTugasDinas>(`/${surat.id}/tolak`, { alasan: alasan.trim() });
      setSukses(`Surat ${surat.nomor} ditolak.`);
      setDialogTolak(false);
      setAlasan("");
      window.dispatchEvent(new Event(EVENT_APPROVAL_STD_BERUBAH));
      await muat();
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  /** Waktu yang relevan: masuk tahap saat ini (menunggu) atau keputusan saya (riwayat). */
  function waktuKartu(s: SuratTugasDinas) {
    if (mode === "riwayat") {
      if (s.ditolakOleh?.id === user.id && s.ditolakPada) return waktuRelatif(s.ditolakPada);
      if (s.disetujuiPjoOleh?.id === user.id) return waktuRelatif(s.disetujuiPjoPada);
      return waktuRelatif(s.disetujuiShPada);
    }
    return waktuRelatif(s.status === "MENUNGGU_PJO" ? s.disetujuiShPada : s.updatedAt ?? s.createdAt);
  }

  function judulKartu(s: SuratTugasDinas) {
    return s.denganAkomodasi ? `${s.tujuanLokasi} · ${formatRupiah(s.jumlahAkomodasi)}` : s.tujuanLokasi;
  }

  /** Keputusan saya untuk surat di riwayat. */
  function keputusanSaya(s: SuratTugasDinas) {
    if (s.status === "DITOLAK" && s.ditolakOleh?.id === user.id) {
      return { teks: `Anda tolak · ${formatTanggalWaktu(s.ditolakPada)}`, kelas: "bg-[#f1dcd9] text-[#7a1d16]" };
    }
    const pada = s.disetujuiPjoOleh?.id === user.id ? s.disetujuiPjoPada : s.disetujuiShPada;
    return { teks: `Anda setujui · ${formatTanggalWaktu(pada)}`, kelas: "bg-[#d3e6da] text-[#1d5e3a]" };
  }

  type Tahap = { label: string; pendek: string; keadaan: "selesai" | "aktif" | "nanti" | "tolak" };
  function tahapSurat(s: SuratTugasDinas): Tahap[] {
    const ditolakDiPjo = s.status === "DITOLAK" && (s.ditolakOleh ? s.ditolakOleh.role === "PJO" : !!s.disetujuiShOleh);
    const sh: Tahap["keadaan"] =
      s.status === "MENUNGGU_SH" ? "aktif" : s.status === "DITOLAK" && !ditolakDiPjo ? "tolak" : "selesai";
    const pjo: Tahap["keadaan"] =
      s.status === "DISETUJUI" ? "selesai" : s.status === "MENUNGGU_PJO" ? "aktif" : ditolakDiPjo ? "tolak" : "nanti";
    const saya = (tahapRole: string) => (user.role === tahapRole ? " · Anda" : "");
    const pendek = (dasar: string, tahapRole: string, keadaan: Tahap["keadaan"]) =>
      keadaan === "aktif" && user.role === tahapRole ? "Anda" : dasar;
    return [
      { label: `Dibuat · ${namaDepan(s.dibuatOleh.name)}`, pendek: "Admin HC", keadaan: "selesai" },
      {
        label: `Section Head${s.disetujuiShOleh ? ` · ${namaDepan(s.disetujuiShOleh.name)}` : saya("SECTION_HEAD")}`,
        pendek: pendek("SH", "SECTION_HEAD", sh),
        keadaan: sh,
      },
      {
        label: `PJO${s.disetujuiPjoOleh ? ` · ${namaDepan(s.disetujuiPjoOleh.name)}` : saya("PJO")}`,
        pendek: pendek("PJO", "PJO", pjo),
        keadaan: pjo,
      },
    ];
  }

  const WARNA_TAHAP = {
    selesai: { teks: "text-[#1d5e3a]", bulat: "bg-[#1d5e3a] text-white" },
    aktif: { teks: "text-[#2457a8]", bulat: "bg-[#2457a8] text-white" },
    nanti: { teks: "text-[#5b6b82]", bulat: "bg-[#d6dfea] text-[#4b5b72]" },
    tolak: { teks: "text-[#7a1d16]", bulat: "bg-[#7a1d16] text-white" },
  };

  function barisTahap(s: SuratTugasDinas, kecil = false) {
    return (
      <div className={`flex items-center rounded-[14px] bg-[#f3f6fa] font-extrabold ${kecil ? "gap-1.5 px-3 py-2.5 text-[11.5px]" : "gap-2.5 px-4 py-3.5 text-[12.5px]"}`}>
        {tahapSurat(s).map((t, i) => (
          <div key={t.label} className={`flex items-center ${kecil ? "gap-1.5" : "gap-2.5"} ${i > 0 ? "flex-1" : ""}`}>
            {i > 0 ? <span className="h-0.5 min-w-3 flex-1 bg-[#c5d5ec]" /> : null}
            <span className={`flex items-center gap-1.5 ${WARNA_TAHAP[t.keadaan].teks}`}>
              <span className={`flex shrink-0 items-center justify-center rounded-full ${kecil ? "h-[18px] w-[18px] text-[10px]" : "h-[22px] w-[22px] text-[11px]"} ${WARNA_TAHAP[t.keadaan].bulat}`}>
                {t.keadaan === "selesai" ? "✓" : t.keadaan === "tolak" ? "×" : i + 1}
              </span>
              <span className={kecil ? "whitespace-nowrap" : ""}>{kecil ? t.pendek : t.label}</span>
            </span>
          </div>
        ))}
      </div>
    );
  }

  function infoSurat(s: SuratTugasDinas) {
    return `${rentangTanggalStd(s.tanggalMulai, s.tanggalSelesai, true)} · ${durasiHariTugas(s.tanggalMulai, s.tanggalSelesai)} hari · ${
      s.jenisPelaksanaan === "OFFLINE" ? "Offline" : "Online"
    }`;
  }

  const bisaProses = (s: SuratTugasDinas) => mode === "menunggu" && (s.status === "MENUNGGU_SH" || s.status === "MENUNGGU_PJO");
  const teksSetelah = (s: SuratTugasDinas) =>
    s.status === "MENUNGGU_SH" ? "Setelah Anda setujui, surat diteruskan ke PJO." : "Setelah Anda setujui, surat selesai disetujui.";
  const tombolSetujui = (s: SuratTugasDinas) => `Setujui sebagai ${s.status === "MENUNGGU_SH" ? "SH" : "PJO"}`;

  const tombolAksi = (s: SuratTugasDinas, hp = false) => (
    <>
      <button
        type="button"
        disabled={proses}
        onClick={() => {
          setDipilihId(s.id);
          setDialogTolak(true);
        }}
        className={`rounded-xl bg-[#f1dcd9] !font-black !text-[#7a1d16] disabled:opacity-60 ${hp ? "h-12 flex-1 !text-sm" : "h-[46px] px-5 !text-sm"}`}
      >
        Tolak
      </button>
      <button
        type="button"
        disabled={proses}
        onClick={() => void setujui(s)}
        className={`rounded-xl bg-[#1d5e3a] !font-black !text-[#eef6f0] transition hover:bg-[#174d30] disabled:opacity-60 ${hp ? "h-12 flex-[2] !text-[14.5px]" : "h-[46px] px-6 !text-[14.5px]"}`}
      >
        {proses ? "Memproses..." : hp ? "Setujui" : tombolSetujui(s)}
      </button>
    </>
  );

  const kosong = (
    <div className="rounded-2xl bg-white px-5 py-10 text-center text-sm font-bold text-[#5b6b82]">
      {mode === "menunggu" ? "Tidak ada surat yang menunggu persetujuan Anda." : "Belum ada surat yang Anda setujui atau tolak."}
    </div>
  );

  return (
    <div className="flex flex-col gap-4 text-[#1a2638]">
      <div className="flex flex-col gap-0.5">
        <span className="text-[12.5px] font-bold text-[#5b6b82]">Approval · {peranSaya}</span>
        <h1 className="m-0 text-[21px] font-black lg:text-2xl">{mode === "menunggu" ? "Perlu persetujuan Anda" : "Riwayat approval"}</h1>
      </div>

      {/* HP: tab Menunggu / Riwayat */}
      <div className="flex gap-1.5 rounded-xl bg-white p-1 text-[13px] font-extrabold lg:hidden">
        <Link
          href="/hc/tugas-dinas/approval"
          className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[9px] no-underline ${mode === "menunggu" ? "bg-[#1d3456] !text-white" : "!text-[#4b5b72]"}`}
        >
          Menunggu
          {jumlahMenunggu > 0 ? <span className="rounded-full bg-[#e0a526] px-[7px] text-[11px] text-[#3a2600]">{jumlahMenunggu}</span> : null}
        </Link>
        <Link
          href="/hc/tugas-dinas/approval/riwayat"
          className={`flex h-9 flex-1 items-center justify-center rounded-[9px] no-underline ${mode === "riwayat" ? "bg-[#1d3456] !text-white" : "!text-[#4b5b72]"}`}
        >
          Riwayat
        </Link>
      </div>

      {galat ? <div className="rounded-xl bg-[#f1dcd9] px-4 py-3 text-sm font-bold text-[#7a1d16]">{galat}</div> : null}
      {sukses ? <div className="rounded-xl bg-[#d3e6da] px-4 py-3 text-sm font-bold text-[#1d5e3a]">{sukses}</div> : null}

      {memuat ? (
        <div className="py-12 text-center text-sm font-bold text-[#5b6b82]">Memuat surat...</div>
      ) : daftar.length === 0 ? (
        kosong
      ) : (
        <>
          {/* PC: daftar + detail */}
          <div className="hidden items-start gap-[18px] lg:grid lg:grid-cols-[330px_minmax(0,1fr)]">
            <div className="flex flex-col gap-2.5">
              {daftar.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setDipilihId(s.id)}
                  className={`flex flex-col gap-1 rounded-2xl bg-white px-4 py-3.5 text-left ${s.id === dipilihId ? "shadow-[inset_0_0_0_2px_#2457a8]" : ""}`}
                >
                  <span className="flex w-full justify-between text-[11.5px] font-extrabold text-[#5b6b82]">
                    <span className={s.denganAkomodasi ? "text-[#6e4a00]" : ""}>{s.denganAkomodasi ? "STD Akomodasi" : "STD"}</span>
                    <span>{waktuKartu(s)}</span>
                  </span>
                  <strong className="text-[14.5px] font-black text-[#1a2638]">{judulKartu(s)}</strong>
                  <span className="text-[12.5px] font-semibold text-[#4b5b72]">
                    {rentangTanggalStd(s.tanggalMulai, s.tanggalSelesai)} · {s.karyawan.length} karyawan · oleh {namaDepan(s.dibuatOleh.name)}
                  </span>
                </button>
              ))}
              <span className="mt-1.5 text-center text-xs font-semibold text-[#5b6b82]">
                {mode === "menunggu" ? "Hanya surat yang sedang menunggu Anda yang tampil di sini." : "Surat yang pernah Anda setujui atau tolak."}
              </span>
            </div>

            {dipilih ? (
              <section className="flex min-w-0 flex-col gap-4 rounded-[18px] bg-white px-6 py-[22px]">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-col gap-[3px]">
                    <span className="text-[12.5px] font-bold text-[#5b6b82]">{dipilih.nomor}</span>
                    <h2 className="m-0 text-[21px] font-black">{dipilih.tujuanLokasi}</h2>
                    <span className="text-[13px] font-bold text-[#4b5b72]">{infoSurat(dipilih)} · {dipilih.keteranganTugas}</span>
                    {dipilih.denganAkomodasi ? (
                      <span className="text-[13px] font-bold text-[#4b5b72]">
                        Uang akomodasi {formatRupiah(dipilih.jumlahAkomodasi)}
                        {dipilih.penginapanHotel ? ` · ${dipilih.penginapanHotel}` : ""}
                        {dipilih.rutePerjalanan ? ` · ${dipilih.rutePerjalanan}` : ""}
                      </span>
                    ) : null}
                  </div>
                  {dipilih.filePdf ? (
                    <a
                      href={suratTugasApi.urlPdf(dipilih.filePdf)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-[38px] shrink-0 items-center rounded-[10px] px-3.5 text-[13px] font-extrabold !text-[#2457a8] no-underline shadow-[inset_0_0_0_1.5px_#c5d5ec]"
                    >
                      Lihat PDF
                    </a>
                  ) : null}
                </div>

                {barisTahap(dipilih)}

                <div className="flex flex-col">
                  <span className="pb-1 text-xs font-extrabold tracking-[0.06em] text-[#4b5b72]">DIBERIKAN KEPADA</span>
                  <table className="w-full border-collapse text-center text-[13.5px]">
                    <thead>
                      <tr className="text-xs text-[#5b6b82]">
                        <th className="border-b border-[#e1e8f1] p-2 font-extrabold">NRP</th>
                        <th className="border-b border-[#e1e8f1] p-2 font-extrabold">Nama</th>
                        <th className="border-b border-[#e1e8f1] p-2 font-extrabold">Departemen</th>
                        <th className="border-b border-[#e1e8f1] p-2 font-extrabold">Jabatan</th>
                        {dipilih.denganAkomodasi ? <th className="border-b border-[#e1e8f1] p-2 font-extrabold">Uang akomodasi</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {dipilih.karyawan.map((k) => (
                        <tr key={k.id}>
                          <td className="border-b border-[#eef2f7] px-2 py-2.5">{k.nrp}</td>
                          <td className="border-b border-[#eef2f7] px-2 py-2.5 font-extrabold">{k.nama}</td>
                          <td className="border-b border-[#eef2f7] px-2 py-2.5">{k.departemen}</td>
                          <td className="border-b border-[#eef2f7] px-2 py-2.5">{k.jabatan}</td>
                          {dipilih.denganAkomodasi ? (
                            <td className="whitespace-nowrap border-b border-[#eef2f7] px-2 py-2.5 font-extrabold">
                              {formatRupiah((k.uangPerjalananNominal ?? 0) + (k.akomodasiNominal ?? 0) + (k.laundryNominal ?? 0))}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {dipilih.status === "DITOLAK" && dipilih.alasanTolak ? (
                  <div className="rounded-xl bg-[#f1dcd9] px-4 py-3 text-[13px] font-bold text-[#7a1d16]">Alasan ditolak: {dipilih.alasanTolak}</div>
                ) : null}

                <div className="flex items-center gap-2.5 border-t border-[#e1e8f1] pt-4">
                  {bisaProses(dipilih) ? (
                    <>
                      <span className="flex-1 text-[12.5px] font-semibold text-[#4b5b72]">{teksSetelah(dipilih)}</span>
                      {tombolAksi(dipilih)}
                    </>
                  ) : (
                    <>
                      <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${keputusanSaya(dipilih).kelas}`}>{keputusanSaya(dipilih).teks}</span>
                      <span className="flex-1" />
                      <Link href={`/hc/tugas-dinas/${dipilih.id}`} className="text-[13px] font-extrabold !text-[#2457a8] no-underline">Buka detail surat</Link>
                    </>
                  )}
                </div>
              </section>
            ) : null}
          </div>

          {/* HP: kartu, yang dipilih terbuka */}
          <div className="flex flex-col gap-3 lg:hidden">
            {daftar.map((s) =>
              s.id === dipilihId ? (
                <div key={s.id} className="flex flex-col gap-3 rounded-[18px] bg-white p-4">
                  <div className="flex justify-between text-[11.5px] font-extrabold text-[#5b6b82]">
                    <span>{s.denganAkomodasi ? "STD Akomodasi" : "STD"} · {s.nomor}</span>
                    <span className="shrink-0 pl-2">{waktuKartu(s)}</span>
                  </div>
                  <div className="flex flex-col gap-[3px]">
                    <strong className="text-[17px] font-black">{judulKartu(s)}</strong>
                    <span className="text-[13px] font-bold text-[#4b5b72]">{infoSurat(s)}</span>
                    <span className="text-[13px] font-semibold text-[#4b5b72]">{s.keteranganTugas}</span>
                  </div>
                  <div className="flex flex-col gap-1.5 border-t border-[#eef2f7] pt-2.5 text-[13px] font-bold">
                    {s.karyawan.map((k) => (
                      <span key={k.id}>
                        {k.nama} · <span className="font-semibold text-[#5b6b82]">{k.jabatan}</span>
                      </span>
                    ))}
                  </div>
                  {barisTahap(s, true)}
                  {s.status === "DITOLAK" && s.alasanTolak ? (
                    <div className="rounded-xl bg-[#f1dcd9] px-3 py-2 text-xs font-bold text-[#7a1d16]">Alasan ditolak: {s.alasanTolak}</div>
                  ) : null}
                  {s.filePdf ? (
                    <a href={suratTugasApi.urlPdf(s.filePdf)} target="_blank" rel="noopener noreferrer" className="text-[13px] font-extrabold !text-[#2457a8] no-underline">
                      Lihat PDF surat
                    </a>
                  ) : null}
                  {bisaProses(s) ? (
                    <div className="flex gap-2.5">{tombolAksi(s, true)}</div>
                  ) : (
                    <span className={`self-start rounded-full px-3 py-1 text-xs font-extrabold ${keputusanSaya(s).kelas}`}>{keputusanSaya(s).teks}</span>
                  )}
                </div>
              ) : (
                <button key={s.id} type="button" onClick={() => setDipilihId(s.id)} className="flex flex-col gap-[3px] rounded-[18px] bg-white px-4 py-3.5 text-left">
                  <span className="flex w-full justify-between text-[11.5px] font-extrabold text-[#5b6b82]">
                    <span className={s.denganAkomodasi ? "text-[#6e4a00]" : ""}>{s.denganAkomodasi ? "STD Akomodasi" : "STD"}</span>
                    <span>{waktuKartu(s)}</span>
                  </span>
                  <strong className="text-[15px] font-black text-[#1a2638]">{judulKartu(s)}</strong>
                  <span className="text-[12.5px] font-semibold text-[#4b5b72]">
                    {rentangTanggalStd(s.tanggalMulai, s.tanggalSelesai)} · {s.karyawan.length} karyawan
                  </span>
                </button>
              ),
            )}
          </div>
        </>
      )}

      {dialogTolak && dipilih ? (
        <div
          className="fixed inset-0 z-[220] flex items-center justify-center bg-[#0f1724]/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !proses) setDialogTolak(false);
          }}
        >
          <div className="flex w-full max-w-md flex-col gap-3 rounded-3xl bg-white p-5 text-[#1a2638]">
            <h3 className="m-0 text-lg font-black">Tolak {dipilih.denganAkomodasi ? "STD Akomodasi" : "Surat Tugas Dinas"}</h3>
            <p className="m-0 text-[13px] font-semibold text-[#4b5b72]">{dipilih.nomor} · {dipilih.tujuanLokasi}</p>
            <label className="flex flex-col gap-1.5 text-xs font-extrabold text-[#4b5b72]">
              Alasan penolakan
              <textarea
                value={alasan}
                onChange={(e) => setAlasan(e.target.value)}
                rows={3}
                className="rounded-xl border-[1.5px] border-[#d6dfea] p-3 text-sm font-semibold text-[#1a2638] outline-none focus:border-[#2457a8]"
                placeholder="Contoh: tanggal tugas belum sesuai jadwal"
              />
            </label>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={proses}
                onClick={() => setDialogTolak(false)}
                className="h-11 rounded-xl bg-white px-4 !text-sm !font-extrabold !text-[#2457a8] shadow-[inset_0_0_0_1.5px_#c5d5ec]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={proses || alasan.trim().length < 3}
                onClick={() => void tolak(dipilih)}
                className="h-11 rounded-xl bg-[#7a1d16] px-5 !text-sm !font-black !text-white disabled:opacity-50"
              >
                {proses ? "Menyimpan..." : "Tolak surat"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
