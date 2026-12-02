"use client";

// ==================================================
// Fatigue Test Activity Report - form digital (self reporting vendor,
// monitoring PPA). Isi sama dengan EProM_Fatigue_Test_V3.html: informasi
// kegiatan, rekap hasil pemeriksaan, detail temuan per orang, dokumentasi
// wajib (foto kegiatan & absensi masing-masing maks. 10). Draft disimpan di
// server per akun (termasuk foto), otomatis dihapus setelah laporan disubmit.
// PDF laporan dibuat otomatis oleh server.
// ==================================================

import { useEffect, useState } from "react";
import { epromApi, formatWaktuWITA, urlFileEprom } from "@/lib/eprom-api";
import { PemilihFoto } from "./EquipmentInspection";
import styles from "./eprom-digital-form.module.css";

type Keputusan = "" | "Diizinkan bekerja" | "Tidak diizinkan bekerja" | "Menunggu evaluasi";
type Temuan = { nama: string; nrp: string; jabatan: string; temuan: string; tindakan: string; keputusan: Keputusan; pemberiKeputusan: string; status: "Open" | "Closed"; catatanClosing: string };
type Isian = { tanggal: string; jam: string; lokasi: string; pengawas: string; pemateri: string; pemeriksa: string; materi: string; jumlahDiperiksa: string; jumlahTemuan: string; temuan: Temuan[] };

const temuanKosong = (): Temuan => ({ nama: "", nrp: "", jabatan: "", temuan: "", tindakan: "", keputusan: "", pemberiKeputusan: "", status: "Open", catatanClosing: "" });
const isianKosong = (): Isian => ({ tanggal: new Date().toLocaleDateString("en-CA"), jam: "", lokasi: "", pengawas: "", pemateri: "", pemeriksa: "", materi: "", jumlahDiperiksa: "", jumlahTemuan: "0", temuan: [] });
/** Ambil foto draft dari server sebagai File supaya bisa dihapus/ditambah & dikirim ulang. */
async function fotoDariServer(paths: string[] = []): Promise<File[]> {
  return Promise.all(paths.map(async (path, index) => {
    const blob = await (await fetch(urlFileEprom(path))).blob();
    return new File([blob], path.split("/").pop() || `foto-${index + 1}.jpg`, { type: blob.type || "image/jpeg" });
  }));
}

export function FatigueTestForm({ projectId, projectName, vendorName, onSaved }: { projectId: number; projectName: string; vendorName: string; onSaved: () => void }) {
  const [isian, setIsian] = useState<Isian>(isianKosong);
  const [fotoKegiatan, setFotoKegiatan] = useState<File[]>([]);
  const [fotoAbsensi, setFotoAbsensi] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [memuatDraft, setMemuatDraft] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  // Lanjutkan draft tersimpan di server (isian + foto) bila ada.
  useEffect(() => {
    let aktif = true;
    epromApi.safetyMeeting.ambilDraftFatigue(projectId)
      .then(async ({ draft }) => {
        if (!draft || !aktif) return;
        setIsian({ ...isianKosong(), ...(draft.formData as Partial<Isian>) });
        const [kegiatan, absensi] = await Promise.all([fotoDariServer(draft.fotoPaths?.kegiatan), fotoDariServer(draft.fotoPaths?.absensi)]);
        if (!aktif) return;
        setFotoKegiatan(kegiatan);
        setFotoAbsensi(absensi);
        setInfo(`Draft tersimpan ${formatWaktuWITA(draft.updatedAt)} dimuat, termasuk ${kegiatan.length + absensi.length} foto.`);
      })
      .catch(() => undefined)
      .finally(() => { if (aktif) setMemuatDraft(false); });
    return () => { aktif = false; };
  }, [projectId]);

  const total = Number(isian.jumlahDiperiksa) || 0;
  const jumlah = Number(isian.jumlahTemuan) || 0;
  const field = (kunci: keyof Isian, nilai: string) => setIsian((v) => ({ ...v, [kunci]: nilai }));
  const ubahJumlahTemuan = (nilai: string) => {
    const n = Math.max(0, Math.min(1000, Math.floor(Number(nilai) || 0)));
    setIsian((v) => ({
      ...v,
      jumlahTemuan: nilai,
      // Detail temuan mengikuti jumlah orang dengan temuan.
      temuan: n > v.temuan.length ? [...v.temuan, ...Array.from({ length: n - v.temuan.length }, temuanKosong)] : v.temuan.slice(0, n),
    }));
  };
  const ubahTemuan = (index: number, patch: Partial<Temuan>) =>
    setIsian((v) => ({ ...v, temuan: v.temuan.map((t, i) => (i === index ? { ...t, ...patch } : t)) }));

  async function simpanDraft() {
    setError(""); setInfo("");
    setSaving(true);
    try {
      await epromApi.safetyMeeting.simpanDraftFatigue(projectId, isian, fotoKegiatan, fotoAbsensi);
      setInfo(`Draft tersimpan di server, termasuk ${fotoKegiatan.length + fotoAbsensi.length} foto. Bisa dilanjutkan kapan saja, juga dari perangkat lain.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan draft");
    } finally {
      setSaving(false);
    }
  }

  async function submit() {
    setError(""); setInfo("");
    const wajib: Array<[keyof Isian, string]> = [["tanggal", "Tanggal kegiatan"], ["jam", "Jam kegiatan"], ["lokasi", "Lokasi"], ["pengawas", "Nama pengawas"], ["pemateri", "Nama pemateri"], ["pemeriksa", "Petugas pemeriksa"], ["materi", "Materi kegiatan"]];
    const kosong = wajib.find(([k]) => !String(isian[k]).trim());
    if (kosong) return setError(`${kosong[1]} wajib diisi.`);
    if (!Number.isInteger(total) || total < 1) return setError("Jumlah orang diperiksa minimal 1.");
    if (!Number.isInteger(jumlah) || jumlah < 0 || jumlah > total) return setError("Jumlah temuan tidak boleh melebihi jumlah diperiksa.");
    for (const [i, t] of isian.temuan.entries()) {
      if (!t.nama.trim() || !t.temuan.trim() || !t.tindakan.trim() || !t.keputusan || !t.pemberiKeputusan.trim()) return setError(`Lengkapi Temuan ${i + 1}: nama, temuan, tindakan, keputusan bekerja, dan petugas pemberi keputusan.`);
      if (t.status === "Closed" && (!t.catatanClosing.trim() || t.keputusan === "Menunggu evaluasi")) return setError(`Temuan ${i + 1}: closing wajib memiliki keterangan dan keputusan final.`);
    }
    if (!fotoKegiatan.length || !fotoAbsensi.length) return setError("Kedua jenis dokumentasi wajib diunggah.");
    setSaving(true);
    try {
      await epromApi.safetyMeeting.buatFatigueForm(projectId, { ...isian, jumlahDiperiksa: total, jumlahTemuan: jumlah }, fotoKegiatan, fotoAbsensi);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengirim laporan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.form}>
      <p className={styles.notice}>Digital reporting · self reporting vendor · monitoring PPA. Laporan PDF dibuat otomatis setelah submit.</p>

      <section className={styles.card}>
        <div className={styles.cardHead}><span className={styles.step}>1</span><h3>Informasi kegiatan</h3></div>
        <div className={styles.grid}>
          <label className={styles.field}>Nama Vendor<input readOnly value={vendorName} /></label>
          <label className={styles.field}>Project<input readOnly value={projectName} /></label>
          <label className={styles.field}><span>Tanggal kegiatan <span className={styles.wajib}>*</span></span><input type="date" value={isian.tanggal} onChange={(e) => field("tanggal", e.target.value)} /></label>
          <label className={styles.field}><span>Jam kegiatan <span className={styles.wajib}>*</span></span><input type="time" value={isian.jam} onChange={(e) => field("jam", e.target.value)} /></label>
          <label className={styles.field}><span>Lokasi <span className={styles.wajib}>*</span></span><input value={isian.lokasi} onChange={(e) => field("lokasi", e.target.value)} /></label>
          <label className={styles.field}><span>Nama pengawas <span className={styles.wajib}>*</span></span><input value={isian.pengawas} onChange={(e) => field("pengawas", e.target.value)} /></label>
          <label className={styles.field}><span>Nama pemateri <span className={styles.wajib}>*</span></span><input value={isian.pemateri} onChange={(e) => field("pemateri", e.target.value)} /></label>
          <label className={styles.field}><span>Petugas pemeriksa <span className={styles.wajib}>*</span></span><input value={isian.pemeriksa} onChange={(e) => field("pemeriksa", e.target.value)} /></label>
        </div>
        <label className={styles.field}><span>Materi kegiatan <span className={styles.wajib}>*</span></span><textarea value={isian.materi} onChange={(e) => field("materi", e.target.value)} /></label>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}><span className={styles.step}>2</span><h3>Rekap hasil pemeriksaan</h3></div>
        <div className={styles.grid}>
          <label className={styles.field}><span>Jumlah orang diperiksa <span className={styles.wajib}>*</span></span><input type="number" min={1} max={10000} value={isian.jumlahDiperiksa} onChange={(e) => field("jumlahDiperiksa", e.target.value)} /></label>
          <label className={styles.field}><span>Jumlah orang dengan temuan <span className={styles.wajib}>*</span></span><input type="number" min={0} max={10000} value={isian.jumlahTemuan} onChange={(e) => ubahJumlahTemuan(e.target.value)} /></label>
        </div>
        <div className={styles.stats}>
          <div className={styles.stat}><small>Diperiksa</small><strong>{total}</strong></div>
          <div className={styles.stat}><small>Tanpa temuan</small><strong>{Math.max(0, total - jumlah)}</strong></div>
          <div className={`${styles.stat} ${jumlah ? styles.statBad : ""}`}><small>Dengan temuan</small><strong>{jumlah}</strong></div>
          <div className={styles.stat}><small>Persentase temuan</small><strong>{total ? `${((jumlah / total) * 100).toFixed(1)}%` : "0%"}</strong></div>
        </div>
        {jumlah > total && <p className={styles.error}>Jumlah temuan tidak boleh melebihi jumlah diperiksa.</p>}
        <p className={styles.muted}>Tanpa temuan bukan penetapan otomatis fit to work.</p>
      </section>

      {isian.temuan.length > 0 && (
        <section className={styles.card}>
          <div className={styles.cardHead}><span className={styles.step}>3</span><h3>Detail temuan</h3><small>hanya peserta dengan temuan</small></div>
          {isian.temuan.map((t, i) => (
            <div key={i} className={styles.finding}>
              <h4>Temuan {i + 1}</h4>
              <div className={styles.grid}>
                <label className={styles.field}><span>Nama karyawan <span className={styles.wajib}>*</span></span><input value={t.nama} onChange={(e) => ubahTemuan(i, { nama: e.target.value })} /></label>
                <label className={styles.field}>NRP / ID<input value={t.nrp} onChange={(e) => ubahTemuan(i, { nrp: e.target.value })} /></label>
                <label className={styles.field}>Jabatan<input value={t.jabatan} onChange={(e) => ubahTemuan(i, { jabatan: e.target.value })} /></label>
                <label className={styles.field}><span>Petugas pemberi keputusan <span className={styles.wajib}>*</span></span><input value={t.pemberiKeputusan} onChange={(e) => ubahTemuan(i, { pemberiKeputusan: e.target.value })} /></label>
              </div>
              <div className={styles.grid}>
                <label className={styles.field}><span>Temuan <span className={styles.wajib}>*</span></span><textarea value={t.temuan} onChange={(e) => ubahTemuan(i, { temuan: e.target.value })} /></label>
                <label className={styles.field}><span>Tindakan penanganan <span className={styles.wajib}>*</span></span><textarea value={t.tindakan} onChange={(e) => ubahTemuan(i, { tindakan: e.target.value })} /></label>
              </div>
              <div className={styles.field}><span>
                Keputusan bekerja <span className={styles.wajib}>*</span></span>
                <div className={styles.segmented}>
                  {([["Diizinkan bekerja", styles.segBaik], ["Tidak diizinkan bekerja", styles.segTidak], ["Menunggu evaluasi", styles.segNa]] as const).map(([k, kelas]) => (
                    <button key={k} type="button" aria-pressed={t.keputusan === k} className={`${styles.seg} ${t.keputusan === k ? kelas : ""}`} onClick={() => ubahTemuan(i, { keputusan: k })}>{k}</button>
                  ))}
                </div>
              </div>
              <div className={styles.field}>
                Status tindak lanjut
                <div className={styles.segmented}>
                  {(["Open", "Closed"] as const).map((st) => (
                    <button key={st} type="button" aria-pressed={t.status === st} className={`${styles.seg} ${t.status === st ? styles.segOn : ""}`} onClick={() => ubahTemuan(i, { status: st })}>{st}</button>
                  ))}
                </div>
              </div>
              <label className={styles.field}><span>Keterangan closing{t.status === "Closed" && <span className={styles.wajib}> *</span>}</span><textarea value={t.catatanClosing} onChange={(e) => ubahTemuan(i, { catatanClosing: e.target.value })} /></label>
            </div>
          ))}
        </section>
      )}

      <section className={styles.card}>
        <div className={styles.cardHead}><span className={styles.step}>{isian.temuan.length ? 4 : 3}</span><h3>Dokumentasi wajib</h3></div>
        <div className={styles.grid}>
          <div className={styles.field}><span>Foto kegiatan <span className={styles.wajib}>*</span></span><PemilihFoto files={fotoKegiatan} onChange={setFotoKegiatan} maks={10} label="Tambah foto kegiatan" /></div>
          <div className={styles.field}><span>Foto absensi <span className={styles.wajib}>*</span></span><PemilihFoto files={fotoAbsensi} onChange={setFotoAbsensi} maks={10} label="Tambah foto absensi" /></div>
        </div>
      </section>

      {info && <p className={styles.info}>{info}</p>}
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.footer}>
        <button type="button" className={styles.secondary} onClick={() => void simpanDraft()} disabled={saving || memuatDraft}>{memuatDraft ? "Memuat draft..." : "Simpan Draft"}</button>
        <button type="button" className={styles.primary} onClick={() => void submit()} disabled={saving}>{saving ? "Mengirim & membuat PDF..." : "Submit Laporan"}</button>
      </div>
    </div>
  );
}

type RingkasanFatigue = { tanggal?: string; jam?: string; lokasi?: string; jumlahDiperiksa?: number; jumlahTemuan?: number; temuan?: Array<{ nama: string; keputusan: string; status: string }> };

/** Ringkasan laporan di daftar (Monitoring Owner). */
export function FatigueTestSummary({ formData }: { formData: Record<string, unknown> | null | undefined }) {
  const d = (formData ?? {}) as RingkasanFatigue;
  const temuan = d.temuan ?? [];
  const open = temuan.filter((t) => t.status !== "Closed").length;
  const tidakDiizinkan = temuan.filter((t) => t.keputusan === "Tidak diizinkan bekerja").length;
  return (
    <div className={styles.detail}>
      <div className={styles.metaLine}>
        <span>{d.tanggal ?? "-"}{d.jam ? ` · ${d.jam}` : ""}</span>
        {d.lokasi && <span>{d.lokasi}</span>}
      </div>
      <div className={styles.detailHead}>
        <span className={`${styles.badge} ${styles.badgeInfo}`}>Diperiksa: {d.jumlahDiperiksa ?? 0}</span>
        <span className={`${styles.badge} ${d.jumlahTemuan ? styles.badgeWarn : styles.badgeOk}`}>Temuan: {d.jumlahTemuan ?? 0}</span>
        <span className={`${styles.badge} ${open ? styles.badgeBad : styles.badgeOk}`}>Open: {open}</span>
        <span className={`${styles.badge} ${tidakDiizinkan ? styles.badgeBad : styles.badgeOk}`}>Tidak diizinkan: {tidakDiizinkan}</span>
      </div>
      {temuan.length > 0 && (
        <ul className={styles.findingList}>
          {temuan.map((t, i) => <li key={i}>{t.nama} — {t.keputusan} ({t.status})</li>)}
        </ul>
      )}
    </div>
  );
}
