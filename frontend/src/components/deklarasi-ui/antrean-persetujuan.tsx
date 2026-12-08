"use client";

// ==================================================
// Antrean approval Deklarasi Dinas untuk penyetuju bertingkat
// (Group Leader R&D / Section Head / PJO) di halaman Deklarasi Dinas.
// Alur: Admin HC -> GL R&D -> Section Head -> PJO -> FA.
// ==================================================

import Link from "next/link";
import { useEffect, useState } from "react";
import { ambilJson, apiDeklarasi, tokenDanPengguna } from "@/lib/deklarasi-notifikasi";
import { Panel, adminStyles as s } from "@/components/deklarasi-ui/admin-ui";

type DeklarasiAntrean = {
  id: number;
  kode_deklarasi: string;
  nama_pengguna: string;
  nrp: string;
  lokasi: string;
  tanggal_kegiatan: string;
  total_nominal: string | number;
  status: string;
  diperbarui_pada: string;
};

const TAHAP: Record<string, { status: string; judul: string }> = {
  GRUP_LEADER_RND: { status: "MENUNGGU_GL", judul: "Menunggu approval Anda (Group Leader R&D)" },
  SECTION_HEAD: { status: "MENUNGGU_SH", judul: "Menunggu approval Anda (Section Head)" },
  PJO: { status: "MENUNGGU_PJO", judul: "Menunggu approval Anda (Project Manager)" },
};

const rupiah = (nilai: unknown) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(
    Number(nilai) || 0,
  );

const tanggal = (nilai: string) => {
  const t = new Date(nilai);
  return Number.isNaN(t.getTime())
    ? "-"
    : new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(t);
};

const tengah = { textAlign: "center" as const };

export function AntreanPersetujuanDeklarasi({ role }: { role?: string | null }) {
  const tahap = role ? TAHAP[role] : undefined;
  const [daftar, setDaftar] = useState<DeklarasiAntrean[] | null>(null);

  useEffect(() => {
    if (!tahap) return;
    const { token } = tokenDanPengguna();
    if (!token) return;
    let batal = false;
    void ambilJson<DeklarasiAntrean[]>(`${apiDeklarasi()}/deklarasi`, token).then((hasil) => {
      if (batal) return;
      const semua = Array.isArray(hasil) ? hasil : [];
      setDaftar(
        semua
          .filter((d) => d.status === tahap.status)
          .sort((a, b) => new Date(a.diperbarui_pada).getTime() - new Date(b.diperbarui_pada).getTime()),
      );
    });
    return () => {
      batal = true;
    };
  }, [tahap]);

  if (!tahap) return null;

  return (
    <Panel
      judul={tahap.judul}
      sub="Deklarasi yang sudah lolos tahap sebelumnya dan perlu Anda approve atau tolak."
      className="mb-5"
    >
      {daftar === null ? (
        <p style={tengah}>Memuat antrean...</p>
      ) : daftar.length === 0 ? (
        <p style={tengah}>Tidak ada deklarasi yang menunggu approval Anda.</p>
      ) : (
        <div className={s.tabelBungkus}>
          <table className={s.tabel}>
            <thead>
              <tr>
                <th style={tengah}>Kode</th>
                <th style={tengah}>Karyawan</th>
                <th style={tengah}>Kegiatan</th>
                <th style={tengah}>Total</th>
                <th style={tengah}>Masuk tahap ini</th>
                <th style={tengah}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {daftar.map((d) => (
                <tr key={d.id}>
                  <td style={tengah}>{d.kode_deklarasi}</td>
                  <td style={tengah}>
                    <div>{d.nama_pengguna}</div>
                    <small>{d.nrp}</small>
                  </td>
                  <td style={tengah}>
                    <div>{d.lokasi}</div>
                    <small>{tanggal(d.tanggal_kegiatan)}</small>
                  </td>
                  <td style={tengah}>{rupiah(d.total_nominal)}</td>
                  <td style={tengah}>{tanggal(d.diperbarui_pada)}</td>
                  <td style={tengah}>
                    <Link href={`/hc/deklarasi/detail/${d.id}`}>Periksa &amp; approve</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
