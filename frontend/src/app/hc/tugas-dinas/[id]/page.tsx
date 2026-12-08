"use client";

// ==================================================
// FILE: frontend/src/app/hc/tugas-dinas/[id]/page.tsx
// FUNGSI: Detail Surat Tugas Dinas - unduh PDF, setujui/tolak (PJO)
// ==================================================

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  FileText,
  MapPin,
  RefreshCw,
  UserRound,
  XCircle,
} from "lucide-react";
import {
  BadgeStatusSurat,
  Dialog,
  Field,
  Kosong,
  Memuat,
  Panel,
  Pesan,
} from "@/components/tugas-dinas/tugas-dinas-ui";
import { getStoredUser, refreshStoredUser, type PortalUser } from "@/lib/access-control";
import {
  durasiHariTugas,
  formatRupiah,
  formatTanggal,
  formatTanggalWaktu,
  suratTugasApi,
  type SuratTugasDinas,
} from "@/lib/surat-tugas-dinas-api";
import styles from "../tugas-dinas.module.css";

export default function DetailTugasDinasPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  // Role diambil ulang dari server: data login di browser bisa basi (role baru
  // diubah di Manajemen Akun) sehingga tombol approve SH/PJO tidak muncul.
  const [currentUser, setCurrentUser] = useState<PortalUser | null>(null);

  const [surat, setSurat] = useState<SuratTugasDinas | null>(null);
  const [pdfVersi, setPdfVersi] = useState(0);
  const [memuat, setMemuat] = useState(true);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);

  const [dialogTolak, setDialogTolak] = useState(false);
  const [alasanTolak, setAlasanTolak] = useState("");

  function terapkanSurat(data: SuratTugasDinas) {
    setSurat(data);
    setPdfVersi((nilai) => nilai + 1);
  }

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);

    try {
      const data = await suratTugasApi.ambil<SuratTugasDinas>(`/${params.id}`);
      terapkanSurat(data);
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setMemuat(false);
    }
  }, [params.id]);

  useEffect(() => {
    void muat();
  }, [muat]);

  useEffect(() => {
    let batal = false;
    void refreshStoredUser().then((terbaru) => {
      if (!batal) setCurrentUser(terbaru ?? getStoredUser());
    });
    return () => {
      batal = true;
    };
  }, []);

  const isAdmin =
    currentUser?.role === "ADMIN" || currentUser?.role === "SUPER_ADMIN";

  const bolehMemproses =
    surat &&
    currentUser &&
    (isAdmin ||
      (surat.status === "MENUNGGU_SH" && currentUser.role === "SECTION_HEAD") ||
      (surat.status === "MENUNGGU_PJO" && currentUser.role === "PJO")) &&
    (surat.status === "MENUNGGU_SH" || surat.status === "MENUNGGU_PJO");

  const labelSetujui =
    surat?.status === "MENUNGGU_SH"
      ? "Setujui sebagai SH"
      : "Setujui sebagai PJO";

  async function setujui() {
    if (!surat) return;
    setProses(true);
    setGalat(null);

    try {
      const hasil = await suratTugasApi.ubah<SuratTugasDinas>(
        `/${surat.id}/setujui`,
      );
      terapkanSurat(hasil);
      setSukses("Surat tugas dinas disetujui.");
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function cetakUlang() {
    if (!surat) return;
    setProses(true);
    setGalat(null);

    try {
      const hasil = await suratTugasApi.ubah<SuratTugasDinas>(
        `/${surat.id}/cetak-ulang`,
      );
      terapkanSurat(hasil);
      setSukses("PDF berhasil dicetak ulang dengan layout terbaru.");
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  async function tolak() {
    if (!surat) return;
    setProses(true);
    setGalat(null);

    try {
      const hasil = await suratTugasApi.ubah<SuratTugasDinas>(
        `/${surat.id}/tolak`,
        { alasan: alasanTolak.trim() },
      );
      terapkanSurat(hasil);
      setSukses("Surat tugas dinas ditolak.");
      setDialogTolak(false);
      setAlasanTolak("");
    } catch (error) {
      setGalat((error as Error).message);
    } finally {
      setProses(false);
    }
  }

  if (memuat) {
    return <Memuat />;
  }

  if (!surat) {
    return (
      <>
        <Link href="/hc/tugas-dinas" className={styles.backButton}>
          <ArrowLeft size={16} />
          Kembali
        </Link>

        {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
        <Kosong
          judul="Surat tidak ditemukan"
          keterangan="Surat mungkin sudah dihapus atau Anda tidak memiliki akses."
        />
      </>
    );
  }

  const laundryTersedia =
    durasiHariTugas(surat.tanggalMulai, surat.tanggalSelesai) >= 3;
  const penerimaMakan = surat.karyawan.filter(
    (item) => (item.uangPerjalananNominal ?? 0) > 0,
  ).length;
  const penerimaTransportasi = surat.karyawan.filter(
    (item) => (item.akomodasiNominal ?? 0) > 0,
  ).length;
  const penerimaLaundry = surat.karyawan.filter(
    (item) => (item.laundryNominal ?? 0) > 0,
  ).length;
  const totalMakan = surat.karyawan.reduce(
    (total, item) => total + (item.uangPerjalananNominal ?? 0),
    0,
  );
  const totalTransportasi = surat.karyawan.reduce(
    (total, item) => total + (item.akomodasiNominal ?? 0),
    0,
  );
  const totalLaundry = laundryTersedia
    ? surat.karyawan.reduce(
        (total, item) => total + (item.laundryNominal ?? 0),
        0,
      )
    : 0;
  const totalKeseluruhan = totalMakan + totalTransportasi + totalLaundry;

  return (
    <>
      <Link href="/hc/tugas-dinas" className={styles.backButton}>
        <ArrowLeft size={16} />
        Kembali
      </Link>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <FileText size={26} />
          </span>

          <div>
            <h1>{surat.nomor}</h1>
            <p>{surat.tujuanLokasi}</p>
          </div>
        </div>

        <div className={styles.headActions}>
          <button
            type="button"
            className={`${styles.tombol} ${styles.tombolNetral}`}
            onClick={() => router.push("/hc/tugas-dinas")}
          >
            <ArrowLeft size={15} />
            Daftar Surat
          </button>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}
      {sukses ? <Pesan jenis="sukses">{sukses}</Pesan> : null}

      <div className={styles.detailGrid}>
        <Panel judul="Informasi Surat">
          <div className={styles.detailMeta}>
            <span>
              <UserRound size={13} /> Dibuat oleh {surat.dibuatOleh.name}
            </span>
            <span>
              <MapPin size={13} /> {surat.tujuanLokasi}
            </span>
            <span>
              <Calendar size={13} /> {formatTanggal(surat.tanggalMulai)} -{" "}
              {formatTanggal(surat.tanggalSelesai)}
            </span>
          </div>

          <div className={styles.detailRow}>
            <span>Keterangan Tugas</span>
            <strong>{surat.keteranganTugas}</strong>
          </div>

          {surat.suratTugasAsal ? (
            <div className={styles.detailRow}>
              <span>Surat Tugas Dinas Asal</span>
              <strong>{surat.suratTugasAsal.nomor}</strong>
            </div>
          ) : null}

          <div
            style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap" }}
          >
            <BadgeStatusSurat nilai={surat.status} />
          </div>

          {surat.status === "DITOLAK" && surat.alasanTolak ? (
            <div style={{ marginTop: 12 }}>
              <Pesan jenis="error">Alasan ditolak: {surat.alasanTolak}</Pesan>
            </div>
          ) : null}

          {surat.filePdf ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <a
                className={styles.pdfTombol}
                href={`${suratTugasApi.urlPdf(surat.filePdf)}&v=${pdfVersi}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FileText size={14} />
                Lihat / Unduh PDF
              </a>

              <button
                type="button"
                className={styles.pdfTombol}
                onClick={() => void cetakUlang()}
                disabled={proses}
              >
                <RefreshCw size={14} />
                Cetak Ulang PDF
              </button>
            </div>
          ) : null}

          {bolehMemproses ? (
            <div style={{ marginTop: 18, display: "flex", gap: 9 }}>
              <button
                type="button"
                className={styles.tombol}
                onClick={() => void setujui()}
                disabled={proses}
              >
                <CheckCircle2 size={15} />
                {proses ? "Memproses..." : labelSetujui}
              </button>

              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolBahaya}`}
                onClick={() => setDialogTolak(true)}
                disabled={proses}
              >
                <XCircle size={15} />
                Tolak
              </button>
            </div>
          ) : null}
        </Panel>

        <Panel judul="Persetujuan">
          <div className={styles.detailRow}>
            <span>Dibuat Oleh</span>
            <strong>{surat.dibuatOleh.name}</strong>
          </div>
          <div className={styles.detailRow}>
            <span>Dibuat Oleh - SH (Singgieh Prananda)</span>
            <strong>
              {surat.disetujuiShOleh
                ? `Disetujui oleh ${surat.disetujuiShOleh.name} - ${formatTanggalWaktu(surat.disetujuiShPada)}`
                : "Menunggu persetujuan"}
            </strong>
          </div>
          <div className={styles.detailRow}>
            <span>Mengetahui - PJO (Wahyu Binuko)</span>
            <strong>
              {surat.disetujuiPjoOleh
                ? `Disetujui oleh ${surat.disetujuiPjoOleh.name} - ${formatTanggalWaktu(surat.disetujuiPjoPada)}`
                : "Menunggu persetujuan"}
            </strong>
          </div>
        </Panel>
      </div>

      <Panel
        judul="Diberikan Kepada"
        keterangan={`${surat.karyawan.length} karyawan`}
      >
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>No</th>
                <th>NRP</th>
                <th>Nama</th>
                <th>Departemen</th>
                <th>Jabatan</th>
              </tr>
            </thead>

            <tbody>
              {surat.karyawan.map((item) => (
                <tr key={item.id}>
                  <td>{item.urutan}</td>
                  <td>{item.nrp}</td>
                  <td>{item.nama}</td>
                  <td>{item.departemen}</td>
                  <td>{item.jabatan}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {surat.denganAkomodasi ? (
        <Panel judul="Akomodasi">
          <div className={styles.detailRow}>
            <span>Penginapan / Hotel</span>
            <strong>{surat.penginapanHotel || "-"}</strong>
          </div>
          <div className={styles.detailRow}>
            <span>Bantuan Transportasi</span>
            <strong>{surat.bantuanTransportasi || "-"}</strong>
          </div>
          <div className={styles.detailRow}>
            <span>Rute Perjalanan</span>
            <strong>{surat.rutePerjalanan || "-"}</strong>
          </div>
          <div className={styles.detailRow}>
            <span>Makan</span>
            <strong>
              {surat.uangPerjalananNominal != null
                ? `${formatRupiah(surat.uangPerjalananNominal)} / ${penerimaMakan} Orang / Lihat rincian per karyawan`
                : "-"}
            </strong>
          </div>
          <div className={styles.detailRow}>
            <span>Uang Perjalanan / Transportasi</span>
            <strong>
              {surat.akomodasiNominal != null
                ? `${formatRupiah(surat.akomodasiNominal)} / ${penerimaTransportasi} Orang / Lihat rincian per karyawan`
                : "-"}
            </strong>
          </div>
          {laundryTersedia ? (
            <div className={styles.detailRow}>
              <span>Laundry</span>
              <strong>
                {surat.laundryNominal != null
                  ? `${formatRupiah(surat.laundryNominal)} / ${penerimaLaundry} Orang / Laundry`
                  : "-"}
              </strong>
            </div>
          ) : null}
          <div className={styles.detailRow}>
            <span>Total Uang Akomodasi</span>
            <strong>{formatRupiah(surat.jumlahAkomodasi)}</strong>
          </div>
          <h3 style={{ marginTop: 18, marginBottom: 8 }}>
            Rincian per karyawan
          </h3>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Nama / NRP</th>
                  <th>Makan</th>
                  <th>Transportasi</th>
                  {laundryTersedia ? <th>Laundry</th> : null}
                  <th>Total per Karyawan</th>
                </tr>
              </thead>
              <tbody>
                {surat.karyawan.map((item) => {
                  const jumlah =
                    (item.uangPerjalananNominal ?? 0) +
                    (item.akomodasiNominal ?? 0) +
                    (laundryTersedia ? (item.laundryNominal ?? 0) : 0);
                  return (
                    <tr key={item.id}>
                      <td>
                        {item.nama}
                        <br />
                        <small>{item.nrp}</small>
                      </td>
                      <td>
                        {formatRupiah(item.uangPerjalananNominal)}
                        {item.frekuensiMakan ? (
                          <>
                            <br />
                            <small>
                              {formatRupiah(
                                Math.round(
                                  (item.uangPerjalananNominal ?? 0) /
                                    item.frekuensiMakan,
                                ),
                              )}
                              {`/makan / Uang Makan Selama Perjalanan (${item.frekuensiMakan}x)`}
                            </small>
                          </>
                        ) : null}
                      </td>
                      <td>
                        {formatRupiah(item.akomodasiNominal)}
                        {item.ruteTransportasiLokal ? (
                          <>
                            <br />
                            <small>{item.ruteTransportasiLokal}</small>
                          </>
                        ) : null}
                      </td>
                      {laundryTersedia ? (
                        <td>{formatRupiah(item.laundryNominal)}</td>
                      ) : null}
                      <td>{formatRupiah(jumlah)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: "#eef4f9", fontWeight: 700 }}>
                  <td>JUMLAH</td>
                  <td>{formatRupiah(totalMakan)}</td>
                  <td>{formatRupiah(totalTransportasi)}</td>
                  {laundryTersedia ? (
                    <td>{formatRupiah(totalLaundry)}</td>
                  ) : null}
                  <td>{formatRupiah(totalKeseluruhan)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>
      ) : null}

      {dialogTolak ? (
        <Dialog
          judul="Tolak Surat Tugas Dinas"
          keterangan="Berikan alasan penolakan."
          onTutup={() => setDialogTolak(false)}
          aksi={
            <>
              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolNetral}`}
                onClick={() => setDialogTolak(false)}
                disabled={proses}
              >
                Batal
              </button>

              <button
                type="button"
                className={`${styles.tombol} ${styles.tombolBahaya}`}
                onClick={() => void tolak()}
                disabled={proses || alasanTolak.trim().length < 3}
              >
                {proses ? "Menyimpan..." : "Tolak Surat"}
              </button>
            </>
          }
        >
          <Field label="Alasan Penolakan" lebar>
            <textarea
              className={styles.textarea}
              value={alasanTolak}
              onChange={(event) => setAlasanTolak(event.target.value)}
            />
          </Field>
        </Dialog>
      ) : null}
    </>
  );
}
