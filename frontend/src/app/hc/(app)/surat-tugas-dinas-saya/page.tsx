"use client";

import {
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  MapPin,
  RefreshCw,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  suratTugasKaryawanApi,
  type SuratTugasKaryawanSaya,
} from "@/lib/surat-tugas-dinas-karyawan-api";

import { formatTanggal as formatTanggalStandar } from "@/lib/format-tanggal";
import { Badge, KartuKpi, KepalaHalaman, Panel, Pesan, adminStyles, rentangPendek } from "@/components/deklarasi-ui/admin-ui";
const formatRupiah = (nilai: number) =>
  `Rp ${new Intl.NumberFormat("id-ID").format(nilai)}`;

const formatTanggal = (nilai: string) =>
  formatTanggalStandar(new Date(nilai), { timeZone: "UTC" });

export default function SuratTugasDinasSayaPage() {
  const [daftar, setDaftar] = useState<SuratTugasKaryawanSaya[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [popup, setPopup] = useState<SuratTugasKaryawanSaya | null>(null);
  const [memproses, setMemproses] = useState(false);
  const [detikPemberitahuan, setDetikPemberitahuan] = useState(5);

  useEffect(() => {
    if (!popup) return;
    setDetikPemberitahuan(5);
    const timer = window.setInterval(() => {
      setDetikPemberitahuan((nilai) => {
        if (nilai <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return nilai - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [popup]);

  useEffect(() => {
    void (async () => {
      try {
        const hasil = await suratTugasKaryawanApi.daftar();
        setDaftar(hasil);
        setPopup(hasil.find((item) => !item.advanceDikonfirmasiPada) ?? null);
      } catch (error) {
        setGalat((error as Error).message);
      } finally {
        setMemuat(false);
      }
    })();
  }, []);

  const jumlahMenunggu = useMemo(
    () => daftar.filter((item) => !item.advanceDikonfirmasiPada).length,
    [daftar],
  );

  async function konfirmasi() {
    if (!popup) return;
    setMemproses(true);
    setGalat(null);
    try {
      const hasil = await suratTugasKaryawanApi.konfirmasi(popup.id);
      const berikutnya = daftar.map((item) =>
        item.id === hasil.id ? hasil : item,
      );
      setDaftar(berikutnya);
      setPopup(
        berikutnya.find((item) => !item.advanceDikonfirmasiPada) ?? null,
      );
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemproses(false);
    }
  }

  const s = adminStyles;
  const totalAdvance = daftar.reduce((total, item) => total + Number(item.nominalAdvance || 0), 0);

  return (
    <div className={s.halaman}>
      <KepalaHalaman
        crumb="Deklarasi Dinas / Surat Tugas Dinas"
        judul="Surat Tugas Dinas Saya"
        sub="Periksa STD yang sudah disetujui lengkap dan konfirmasikan penerimaan advance Anda."
      />

      {galat ? <Pesan jenis="galat">{galat}</Pesan> : null}

      <div className={s.barisKpi}>
        <KartuKpi
          label="Total STD"
          nilai={daftar.length}
          ket="Sudah disetujui Section Head; tanda tangan PJO dilakukan manual"
          ikon={<FileCheck2 aria-hidden="true" />}
          nada="abu"
        />
        <KartuKpi
          label="Menunggu konfirmasi"
          nilai={jumlahMenunggu}
          ket="Perlu Anda setujui"
          ikon={<Clock aria-hidden="true" />}
          nada={jumlahMenunggu > 0 ? "kuning" : "hijau"}
        />
        <KartuKpi
          label="Total advance"
          nilai={formatRupiah(totalAdvance)}
          ket="Dari semua STD"
          ikon={<WalletCards aria-hidden="true" />}
          nada="biru"
        />
      </div>

      {memuat ? (
        <div className={s.kosong}>
          <RefreshCw className={s.putar} aria-hidden="true" />
          Memuat Surat Tugas Dinas...
        </div>
      ) : daftar.length === 0 ? (
        <Panel>
          <div className={s.kosong}>
            <FileCheck2 aria-hidden="true" />
            <strong>Belum ada Surat Tugas Dinas</strong>
            Surat Tugas Dinas yang sudah disetujui SH dan PJO akan muncul di sini.
          </div>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {daftar.map((item) => {
            const sudahKonfirmasi = Boolean(item.advanceDikonfirmasiPada);
            const fileStd = item.surat.suratTugasAsal?.filePdf ?? item.surat.filePdf;
            return (
              <article
                key={item.id}
                className="flex flex-col gap-4 rounded-2xl border border-[#d3dce7] bg-[#f3f6fa] p-4 text-[#172235] md:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-black tracking-wide text-[#2457a8]">{item.surat.nomor}</p>
                    <h2 className="mt-1 text-base font-black leading-snug md:text-lg">{item.surat.keteranganTugas}</h2>
                  </div>
                  <Badge nada={sudahKonfirmasi ? "hijau" : "kuning"}>
                    {sudahKonfirmasi ? "Sudah disetujui" : "Perlu disetujui"}
                  </Badge>
                </div>

                <div className="grid gap-2 text-sm text-[#2a3a52] sm:grid-cols-2">
                  <div className="flex items-start gap-2 rounded-xl bg-[#edf1f6] p-3">
                    <MapPin className="h-4 w-4 shrink-0 text-[#2457a8]" />
                    <span className="font-semibold">{item.surat.tujuanLokasi}</span>
                  </div>
                  <div className="flex items-start gap-2 rounded-xl bg-[#edf1f6] p-3">
                    <CalendarDays className="h-4 w-4 shrink-0 text-[#2457a8]" />
                    <span className="font-semibold">
                      {rentangPendek(item.surat.tanggalMulai, item.surat.tanggalSelesai)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#1d3456] p-4 text-[#eef3fa]">
                  <WalletCards className="h-6 w-6 shrink-0 text-[#a9bad3]" />
                  <div>
                    <div className="text-xs font-bold text-[#a9bad3]">Total advance Anda</div>
                    <div className="text-xl font-black">{formatRupiah(item.nominalAdvance)}</div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {fileStd ? (
                    <a
                      className={s.tombolSekunder}
                      href={suratTugasKaryawanApi.urlPdf(fileStd)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink aria-hidden="true" /> Lihat STD
                    </a>
                  ) : null}
                  {item.advanceFilePdf ? (
                    <a
                      className={s.tombol}
                      href={suratTugasKaryawanApi.urlPdf(item.advanceFilePdf)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink aria-hidden="true" /> Berita Acara Advance
                    </a>
                  ) : (
                    <button type="button" onClick={() => setPopup(item)} className={s.tombol}>
                      <CheckCircle2 aria-hidden="true" /> Periksa &amp; setujui
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {popup ? (
        <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-[#0f1a2b]/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-[#f3f6fa] text-[#172235] shadow-2xl sm:rounded-3xl">
            <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-[#d3dce7] bg-[#f3f6fa] px-5 py-4 md:px-6">
              <div>
                <p className="text-xs font-black text-[#2457a8]">Konfirmasi karyawan</p>
                <h2 className="mt-1 text-lg font-black md:text-xl">Berita Acara Pengambilan Advance</h2>
              </div>
              <button
                type="button"
                onClick={() => setPopup(null)}
                disabled={detikPemberitahuan > 0 || memproses}
                className="rounded-full p-2 text-[#4b5b72] hover:bg-[#dde5ee] disabled:opacity-40"
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4 p-5 md:p-6">
              <div className="grid gap-3 rounded-xl bg-[#edf1f6] p-4 text-sm sm:grid-cols-2">
                <div>
                  <div className="text-xs font-bold text-[#4b5b72]">Kegiatan</div>
                  <div className="mt-1 font-black">{popup.surat.keteranganTugas}</div>
                </div>
                <div>
                  <div className="text-xs font-bold text-[#4b5b72]">Nomor STD</div>
                  <div className="mt-1 font-black">{popup.surat.nomor}</div>
                </div>
                <div>
                  <div className="text-xs font-bold text-[#4b5b72]">Nominal advance</div>
                  <div className="mt-1 text-lg font-black text-[#2457a8]">{formatRupiah(popup.nominalAdvance)}</div>
                </div>
                <div>
                  <div className="text-xs font-bold text-[#4b5b72]">Tanggal berakhir</div>
                  <div className="mt-1 font-black">{formatTanggal(popup.surat.tanggalSelesai)}</div>
                </div>
              </div>

              <div className="rounded-xl border border-[#dccb9c] bg-[#ecdfbf] p-4 text-sm leading-6 text-[#4a3200]">
                <p className="font-black">
                  Dengan menyetujui, saya menyatakan akan melakukan deklarasi advance (Uang Muka) yang saya terima dengan ketentuan:
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>Melampirkan bukti transaksi asli atau jika tidak ada wajib membuat nota yang ditandatangani oleh pimpinan departemen.</li>
                  <li>Deklarasi diajukan maksimal 7 hari setelah tanggal berakhir kegiatan.</li>
                  <li>Apabila belum melakukan kewajiban deklarasi sampai batas waktu, saya bersedia dilakukan pemotongan gaji senilai nominal advance.</li>
                </ol>
              </div>

              <button
                type="button"
                disabled={memproses}
                onClick={() => void konfirmasi()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2457a8] px-5 py-3.5 font-black text-[#eef3fa] hover:bg-[#1d4a91] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <CheckCircle2 size={20} />
                {memproses
                  ? "Membuat Berita Acara..."
                  : detikPemberitahuan > 0
                    ? `Baca pemberitahuan (${detikPemberitahuan})`
                    : "Saya Setujui dan Buat Berita Acara"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
