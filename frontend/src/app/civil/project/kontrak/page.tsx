"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, FileText, FolderOpen, Pencil, Plus, Trash2, X } from "lucide-react";
import { getStoredUser } from "@/lib/access-control";
import {
  epromApi,
  formatRupiah,
  formatTanggal,
  isEpromOwner,
  urlFileEprom,
  type Kontrak,
  type TenderProcess,
  type WaktuKontrak,
} from "@/lib/eprom-api";
import { FolderExplorer } from "@/components/civil-project/folder-explorer";
import { Modal } from "@/components/civil-project/modal";
import styles from "./kontrak.module.css";

export default function KontrakPage() {
  const boleh = isEpromOwner(getStoredUser());

  const [kontrakList, setKontrakList] = useState<Kontrak[]>([]);
  const [tenderSiap, setTenderSiap] = useState<TenderProcess[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [bulan, setBulan] = useState("");
  const [tahun, setTahun] = useState("");

  const [tenderId, setTenderId] = useState("");
  const [nomorKontrak, setNomorKontrak] = useState("");
  const [tanggalMulai, setTanggalMulai] = useState("");
  const [tanggalSelesai, setTanggalSelesai] = useState("");
  const [fileKontrakBaru, setFileKontrakBaru] = useState<File[]>([]);
  const [showKontrakForm, setShowKontrakForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [projectNames, setProjectNames] = useState<Record<number, string>>({});

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editNomor, setEditNomor] = useState("");
  const [editTanggalMulai, setEditTanggalMulai] = useState("");
  const [editTanggalSelesai, setEditTanggalSelesai] = useState("");
  const [editFile, setEditFile] = useState<File[]>([]);

  const [dokumenModal, setDokumenModal] = useState<Kontrak | null>(null);

  const [perpanjanganModal, setPerpanjanganModal] = useState<Kontrak | null>(null);
  const [tanggalPerpanjangan, setTanggalPerpanjangan] = useState("");
  const [keteranganPerpanjangan, setKeteranganPerpanjangan] = useState("");
  const [filePerpanjangan, setFilePerpanjangan] = useState<File[]>([]);
  const [prosesPerpanjangan, setProsesPerpanjangan] = useState(false);
  const [galatPerpanjangan, setGalatPerpanjangan] = useState<string | null>(null);

  function muatUlang() {
    epromApi.kontrak
      .daftar()
      .then((list) => {
        setKontrakList(list);
        // Segarkan isi dialog perpanjangan yang sedang terbuka.
        setPerpanjanganModal((buka) => (buka ? list.find((k) => k.id === buka.id) ?? null : null));
      })
      .catch(() => setKontrakList([]));
    epromApi.tender
      .daftar()
      .then((list) =>
        setTenderSiap(
          list.filter((t) => t.jenisTender === "VENDOR" && t.status === "SELESAI" && !t.kontrak),
        ),
      )
      .catch(() => setTenderSiap([]));
  }

  useEffect(muatUlang, []);

  const tenderTerpilih = tenderSiap.find((t) => String(t.id) === tenderId);

  const tahunTersedia = useMemo(() => {
    const sekarang = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, index) => sekarang - 5 + index);
  }, []);

  const kontrakTampil = useMemo(() => {
    if (!bulan && !tahun) {
      return kontrakList;
    }

    return kontrakList.filter((kontrak) => {
      const tanggal = new Date(kontrak.tanggalMulai);
      if (bulan && tanggal.getMonth() + 1 !== Number(bulan)) return false;
      if (tahun && tanggal.getFullYear() !== Number(tahun)) return false;
      return true;
    });
  }, [kontrakList, bulan, tahun]);

  function resetFilter() {
    setBulan("");
    setTahun("");
  }

  async function buatKontrak(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await epromApi.kontrak.buat(
        { tenderId: Number(tenderId), nomorKontrak, tanggalMulai, tanggalSelesai },
        fileKontrakBaru,
      );
      setNomorKontrak("");
      setTanggalMulai("");
      setTanggalSelesai("");
      setTenderId("");
      setFileKontrakBaru([]);
      setShowKontrakForm(false);
      muatUlang();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat kontrak");
    } finally {
      setSubmitting(false);
    }
  }

  function mulaiEdit(kontrak: Kontrak) {
    setEditingId(kontrak.id);
    setEditNomor(kontrak.nomorKontrak);
    setEditTanggalMulai(kontrak.tanggalMulai.slice(0, 10));
    setEditTanggalSelesai(kontrak.tanggalSelesai.slice(0, 10));
    setEditFile([]);
  }

  async function simpanEdit(id: number) {
    try {
      await epromApi.kontrak.ubah(
        id,
        { nomorKontrak: editNomor, tanggalMulai: editTanggalMulai, tanggalSelesai: editTanggalSelesai },
        editFile,
      );
      setEditingId(null);
      muatUlang();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah kontrak");
    }
  }

  async function hapusKontrak(kontrak: Kontrak) {
    if (!confirm(`Hapus kontrak "${kontrak.nomorKontrak}"?`)) return;
    try {
      await epromApi.kontrak.hapus(kontrak.id);
      muatUlang();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus kontrak");
    }
  }

  function bukaPerpanjangan(kontrak: Kontrak) {
    setPerpanjanganModal(kontrak);
    setTanggalPerpanjangan("");
    setKeteranganPerpanjangan("");
    setFilePerpanjangan([]);
    setGalatPerpanjangan(null);
  }

  async function simpanPerpanjangan(event: React.FormEvent) {
    event.preventDefault();
    if (!perpanjanganModal) return;
    if (filePerpanjangan.length === 0) {
      setGalatPerpanjangan("Upload dokumen perpanjangan terlebih dahulu");
      return;
    }
    setProsesPerpanjangan(true);
    setGalatPerpanjangan(null);
    try {
      await epromApi.kontrak.tambahPerpanjangan(
        perpanjanganModal.id,
        { tanggalSelesaiBaru: tanggalPerpanjangan, keterangan: keteranganPerpanjangan.trim() || undefined },
        filePerpanjangan,
      );
      setTanggalPerpanjangan("");
      setKeteranganPerpanjangan("");
      setFilePerpanjangan([]);
      muatUlang();
    } catch (err) {
      setGalatPerpanjangan(err instanceof Error ? err.message : "Gagal menyimpan perpanjangan");
    } finally {
      setProsesPerpanjangan(false);
    }
  }

  async function hapusPerpanjangan(kontrakId: number, perpanjanganId: number, urutan: number) {
    if (!confirm(`Hapus perpanjangan ke-${urutan}?`)) return;
    try {
      await epromApi.kontrak.hapusPerpanjangan(kontrakId, perpanjanganId);
      muatUlang();
    } catch (err) {
      setGalatPerpanjangan(err instanceof Error ? err.message : "Gagal menghapus perpanjangan");
    }
  }

  async function bukaProject(kontrakId: number, namaTenderFallback: string) {
    const nama = (projectNames[kontrakId] ?? namaTenderFallback).trim();
    if (!nama) {
      setError("Isi nama project terlebih dahulu");
      return;
    }
    try {
      await epromApi.kontrak.bukaProject(kontrakId, nama);
      muatUlang();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuka project");
    }
  }

  return (
    <div className={styles.page}>
      {error && <p className={styles.errorText}>{error}</p>}

      <section className={styles.section}>
        <div className={styles.headerRow}>
          <div>
            <h1>Kontrak</h1>
            <p>Pembuatan Kontrak dari Pemenang Tender.</p>
          </div>
          {boleh && tenderSiap.length > 0 && (
            <button type="button" className={styles.primaryButton} onClick={() => setShowKontrakForm((v) => !v)}>
              <Plus size={16} /> Kontrak Baru
            </button>
          )}
        </div>

        <div className={styles.filterRow}>
          <select value={bulan} onChange={(e) => setBulan(e.target.value)}>
            <option value="">Semua Bulan</option>
            {Array.from({ length: 12 }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {new Intl.DateTimeFormat("id-ID", { month: "long" }).format(new Date(2026, index, 1))}
              </option>
            ))}
          </select>

          <select value={tahun} onChange={(e) => setTahun(e.target.value)}>
            <option value="">Semua Tahun</option>
            {tahunTersedia.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <button type="button" className={styles.secondaryButton} onClick={resetFilter}>
            Reset
          </button>
        </div>

        {showKontrakForm && (
          <form className={styles.formCard} onSubmit={buatKontrak}>
            <label>
              Tender Pemenang
              <select value={tenderId} onChange={(e) => setTenderId(e.target.value)} required>
                <option value="">Pilih tender...</option>
                {tenderSiap.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.namaTender}
                  </option>
                ))}
              </select>
            </label>

            {tenderTerpilih && (
              <div className={styles.pemenangInfo}>
                <span>Vendor Pemenang</span>
                <strong>{tenderTerpilih.pemenang?.vendor.namaVendor ?? "-"}</strong>
              </div>
            )}

            <label>
              Nomor Kontrak
              <input value={nomorKontrak} onChange={(e) => setNomorKontrak(e.target.value)} required />
            </label>
            <label>
              Tanggal Mulai
              <input
                type="date"
                value={tanggalMulai}
                onChange={(e) => setTanggalMulai(e.target.value)}
                required
              />
            </label>
            <label>
              Tanggal Selesai
              <input
                type="date"
                value={tanggalSelesai}
                onChange={(e) => setTanggalSelesai(e.target.value)}
                min={tanggalMulai || undefined}
                required
              />
            </label>
            <label>
              File Kontrak
              <input
                type="file"
                multiple
                accept="*/*"
                onChange={(e) => setFileKontrakBaru(Array.from(e.target.files ?? []))}
              />
            </label>
            <button type="submit" className={styles.primaryButton} disabled={submitting}>
              {submitting ? "Menyimpan..." : "Simpan"}
            </button>
          </form>
        )}

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Nomor Kontrak</th>
                <th>Tender</th>
                <th>Vendor</th>
                <th>Tanggal Mulai</th>
                <th>Tanggal Selesai</th>
                <th>Status Waktu</th>
                <th>Dokumen</th>
                <th>Project</th>
                {boleh && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {kontrakTampil.map((kontrak) => (
                <tr key={kontrak.id}>
                  {editingId === kontrak.id ? (
                    <>
                      <td>
                        <input value={editNomor} onChange={(e) => setEditNomor(e.target.value)} />
                      </td>
                      <td>{kontrak.tender.namaTender}</td>
                      <td>{kontrak.vendor.namaVendor}</td>
                      <td>
                        <input
                          type="date"
                          value={editTanggalMulai}
                          onChange={(e) => setEditTanggalMulai(e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="date"
                          value={editTanggalSelesai}
                          onChange={(e) => setEditTanggalSelesai(e.target.value)}
                          min={editTanggalMulai || undefined}
                        />
                      </td>
                      <td>-</td>
                      <td>
                        <input
                          type="file"
                          multiple
                          accept="*/*"
                          onChange={(e) => setEditFile(Array.from(e.target.files ?? []))}
                        />
                      </td>
                      <td colSpan={boleh ? 2 : 1}>
                        <div className={styles.inlineForm}>
                          <button
                            type="button"
                            className={styles.secondaryButton}
                            onClick={() => simpanEdit(kontrak.id)}
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            className={styles.iconButton}
                            onClick={() => setEditingId(null)}
                            title="Batal"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td>{kontrak.nomorKontrak}</td>
                      <td>{kontrak.tender.namaTender}</td>
                      <td>{kontrak.vendor.namaVendor}</td>
                      <td>{formatTanggal(kontrak.tanggalMulai)}</td>
                      <td>
                        <div className={styles.stackedText}>
                          <span>{formatTanggal(kontrak.tanggalSelesai)}</span>
                          {kontrak.waktu && kontrak.waktu.jumlahPerpanjangan > 0 && (
                            <small className={styles.perpanjanganInfo}>
                              Diperpanjang s/d {formatTanggal(kontrak.waktu.batasSelesai)} (ke-{kontrak.waktu.jumlahPerpanjangan})
                            </small>
                          )}
                        </div>
                      </td>
                      <td>
                        <StatusWaktu waktu={kontrak.waktu} />
                        {boleh && kontrak.waktu?.status === "TERLAMBAT" && (
                          <button
                            type="button"
                            className={styles.linkPerpanjang}
                            onClick={() => bukaPerpanjangan(kontrak)}
                          >
                            <CalendarPlus size={13} /> Ajukan perpanjangan
                          </button>
                        )}
                      </td>
                      <td>
                        <div className={styles.stackedText}>
                          {(kontrak.fileKontrakFiles?.length
                            ? kontrak.fileKontrakFiles
                            : kontrak.fileKontrak
                              ? [kontrak.fileKontrak]
                              : []).map((file, index) => (
                            <a
                              key={`${file}-${index}`}
                              href={urlFileEprom(file)}
                              target="_blank"
                              rel="noreferrer"
                              className={styles.linkButton}
                            >
                              <FileText size={14} /> File Kontrak {index + 1}
                            </a>
                          ))}
                          {!kontrak.fileKontrak && !kontrak.fileKontrakFiles?.length && (
                            <small>Belum ada file kontrak</small>
                          )}
                          <button
                            type="button"
                            className={styles.linkButton}
                            onClick={() => setDokumenModal(kontrak)}
                          >
                            <FolderOpen size={14} /> Lihat Dokumen Tender
                          </button>
                        </div>
                      </td>
                      <td>
                        {kontrak.project.length > 0 ? (
                          kontrak.project.map((p) => p.namaProject).join(", ")
                        ) : boleh ? (
                          <div className={styles.inlineForm}>
                            <input
                              placeholder="Nama project"
                              value={projectNames[kontrak.id] ?? kontrak.tender.namaTender}
                              onChange={(e) =>
                                setProjectNames((cur) => ({ ...cur, [kontrak.id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className={styles.secondaryButton}
                              onClick={() => bukaProject(kontrak.id, kontrak.tender.namaTender)}
                            >
                              Buka Project
                            </button>
                          </div>
                        ) : (
                          "-"
                        )}
                      </td>
                      {boleh && (
                        <td>
                          <div className={`${styles.inlineForm} ${styles.aksiKontrak}`}>
                            <button
                              type="button"
                              className={styles.perpanjangButton}
                              onClick={() => bukaPerpanjangan(kontrak)}
                              title="Perpanjangan waktu"
                            >
                              <CalendarPlus size={14} /> Perpanjang
                            </button>
                            <button
                              type="button"
                              className={styles.iconButton}
                              onClick={() => mulaiEdit(kontrak)}
                              title="Edit kontrak"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className={styles.iconButtonDanger}
                              onClick={() => hapusKontrak(kontrak)}
                              disabled={kontrak.project.length > 0}
                              title={
                                kontrak.project.length > 0
                                  ? "Sudah membuka Project, tidak dapat dihapus"
                                  : "Hapus kontrak"
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      )}
                    </>
                  )}
                </tr>
              ))}
              {kontrakTampil.length === 0 && (
                <tr>
                  <td colSpan={boleh ? 9 : 8} className={styles.emptyText}>
                    Belum ada kontrak.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {perpanjanganModal && (
        <Modal
          title={`Perpanjangan Waktu - ${perpanjanganModal.nomorKontrak}`}
          onClose={() => setPerpanjanganModal(null)}
        >
          <div className={styles.perpanjanganBody}>
            <div className={styles.ringkasWaktu}>
              <div>
                <span>Tanggal selesai kontrak</span>
                <strong>{formatTanggal(perpanjanganModal.tanggalSelesai)}</strong>
              </div>
              <div>
                <span>Batas selesai saat ini</span>
                <strong>{formatTanggal(perpanjanganModal.waktu?.batasSelesai ?? perpanjanganModal.tanggalSelesai)}</strong>
              </div>
              <div>
                <span>Nilai project</span>
                <strong>{formatRupiah(perpanjanganModal.waktu?.nilaiProject ?? null)}</strong>
              </div>
              <div>
                <span>Denda per hari (nilai / 1000)</span>
                <strong>{formatRupiah(perpanjanganModal.waktu?.dendaPerHari ?? null)}</strong>
              </div>
            </div>

            <StatusWaktu waktu={perpanjanganModal.waktu} lengkap />

            <div className={styles.riwayatPerpanjangan}>
              <strong>Riwayat perpanjangan</strong>
              {(perpanjanganModal.perpanjangan ?? []).length === 0 ? (
                <small>Belum pernah diperpanjang.</small>
              ) : (
                (perpanjanganModal.perpanjangan ?? []).map((p, index, semua) => (
                  <div key={p.id} className={styles.itemPerpanjangan}>
                    <div>
                      <b>Perpanjangan ke-{p.urutan}</b>
                      <span>
                        {formatTanggal(p.tanggalSelesaiLama)} → {formatTanggal(p.tanggalSelesaiBaru)}
                      </span>
                      {p.keterangan && <small>{p.keterangan}</small>}
                      <div className={styles.fileList}>
                        {p.files.map((file, i) => (
                          <a key={file} href={urlFileEprom(file)} target="_blank" rel="noreferrer" className={styles.linkButton}>
                            <FileText size={14} /> Dokumen {i + 1}
                          </a>
                        ))}
                      </div>
                    </div>
                    {boleh && index === semua.length - 1 && (
                      <button
                        type="button"
                        className={styles.iconButtonDanger}
                        onClick={() => hapusPerpanjangan(perpanjanganModal.id, p.id, p.urutan)}
                        title="Hapus perpanjangan terakhir"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {boleh && (
              <form className={styles.formCard} onSubmit={simpanPerpanjangan}>
                <label>
                  Diperpanjang sampai tanggal
                  <input
                    type="date"
                    value={tanggalPerpanjangan}
                    onChange={(e) => setTanggalPerpanjangan(e.target.value)}
                    min={besokDari(perpanjanganModal.waktu?.batasSelesai ?? perpanjanganModal.tanggalSelesai)}
                    required
                  />
                </label>
                <label>
                  Keterangan / alasan
                  <input
                    value={keteranganPerpanjangan}
                    onChange={(e) => setKeteranganPerpanjangan(e.target.value)}
                    placeholder="Contoh: cuaca ekstrem, adendum no. ..."
                  />
                </label>
                <label>
                  Dokumen perpanjangan (wajib)
                  <input
                    type="file"
                    multiple
                    accept="*/*"
                    onChange={(e) => setFilePerpanjangan(Array.from(e.target.files ?? []))}
                  />
                </label>
                {galatPerpanjangan && <p className={styles.errorText}>{galatPerpanjangan}</p>}
                <button type="submit" className={styles.primaryButton} disabled={prosesPerpanjangan}>
                  <CalendarPlus size={16} />
                  {prosesPerpanjangan ? "Menyimpan..." : "Simpan perpanjangan"}
                </button>
              </form>
            )}
          </div>
        </Modal>
      )}

      {dokumenModal && (
        <Modal title={`Dokumen Tender - ${dokumenModal.tender.namaTender}`} onClose={() => setDokumenModal(null)}>
          <FolderExplorer scope="TENDER_DOKUMEN" tenderId={dokumenModal.tenderId} />
        </Modal>
      )}
    </div>
  );
}

/** Tanggal sehari setelah "YYYY-MM-DD" (batas minimal tanggal perpanjangan). */
function besokDari(tanggal: string) {
  const d = new Date(`${tanggal.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function StatusWaktu({ waktu, lengkap = false }: { waktu?: WaktuKontrak; lengkap?: boolean }) {
  if (!waktu) return <span>-</span>;
  const progres = waktu.progressPersen === null ? "Progres belum ada" : `Progres ${waktu.progressPersen}%`;
  const denda =
    waktu.totalDenda === null
      ? "Nilai project (SPH pemenang) belum diisi"
      : lengkap
        ? `Denda ${formatRupiah(waktu.totalDenda)} (${formatRupiah(waktu.dendaPerHari)}/hari)`
        : `Denda ${formatRupiah(waktu.totalDenda)}`;

  if (waktu.status === "BERJALAN") {
    return (
      <div className={styles.stackedText}>
        <span className={`${styles.chipWaktu} ${styles.chipBerjalan}`}>Sisa {waktu.sisaHari} hari</span>
        <small>{progres}</small>
      </div>
    );
  }
  if (waktu.status === "SELESAI") {
    return (
      <div className={styles.stackedText}>
        <span className={`${styles.chipWaktu} ${styles.chipSelesai}`}>Selesai 100%</span>
        {lengkap && waktu.tanggalSelesai100 && <small>Tercapai {formatTanggal(waktu.tanggalSelesai100)}</small>}
      </div>
    );
  }
  return (
    <div className={styles.stackedText}>
      <span className={`${styles.chipWaktu} ${styles.chipTerlambat}`}>
        {waktu.status === "SELESAI_TERLAMBAT" ? "Selesai, terlambat" : "Terlambat"} {waktu.hariTerlambat} hari
      </span>
      <small className={styles.teksDenda}>{denda}</small>
      {waktu.status === "TERLAMBAT" ? (
        <small>
          {progres}
          {lengkap && " · denda bertambah tiap hari sampai progres 100% atau kontrak diperpanjang"}
        </small>
      ) : (
        waktu.tanggalSelesai100 && <small>100% tercapai {formatTanggal(waktu.tanggalSelesai100)}</small>
      )}
    </div>
  );
}
