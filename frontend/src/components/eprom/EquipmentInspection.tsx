"use client";

// ==================================================
// Inspeksi Peralatan Konstruksi (Functionality & Safety) - form digital.
// Isi sama dengan EProM_Inspeksi_V3.html: informasi inspeksi, checklist
// fungsi & safety per template alat, dokumentasi aktual (maks. 5 foto),
// kesimpulan otomatis. Temuan "Tidak Baik" = NOT READY TO USE (Open) dan
// di-closing pengawas vendor (tindakan perbaikan + foto setelah perbaikan).
// Owner hanya memantau. PDF laporan dibuat otomatis oleh server.
// ==================================================

import { Camera, CheckCircle2, ChevronDown, CircleAlert, ImagePlus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { epromApi, urlFileEprom, type ProgressItem } from "@/lib/eprom-api";
import { KATALOG_INSPEKSI_PERALATAN, checklistPeralatan } from "./equipment-inspection-catalog";
import styles from "./eprom-digital-form.module.css";

type Hasil = "" | "Baik" | "Tidak Baik" | "N/A";
type BarisIsian = { hasil: Hasil; catatan: string };

const hariIni = () => new Date().toLocaleDateString("en-CA");
const SEMUA_ALAT = Object.keys(KATALOG_INSPEKSI_PERALATAN);
const MAKS_FOTO = 5;

/** URL pratinjau untuk daftar File (dibersihkan otomatis saat berubah). */
export function usePratinjau(files: File[]) {
  const urls = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls]);
  return urls;
}

/** Pemilih foto dengan thumbnail, tombol hapus, dan pratinjau besar. */
export function PemilihFoto({ files, onChange, maks, label = "Tambah foto" }: { files: File[]; onChange: (files: File[]) => void; maks: number; label?: string }) {
  const urls = usePratinjau(files);
  const [besar, setBesar] = useState<string | null>(null);
  const penuh = files.length >= maks;
  return (
    <>
      <div className={styles.photos}>
        {urls.map((url, index) => (
          <div key={url} className={styles.thumb}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`Foto ${index + 1}`} onClick={() => setBesar(url)} />
            <button type="button" className={styles.thumbRemove} aria-label={`Hapus foto ${index + 1}`} onClick={() => onChange(files.filter((_, i) => i !== index))}>
              <X size={15} />
            </button>
          </div>
        ))}
        <label className={`${styles.addPhoto} ${penuh ? styles.addPhotoDisabled : ""}`}>
          <ImagePlus size={20} />
          {penuh ? "Maksimal tercapai" : label}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={penuh}
            onChange={(event) => {
              const baru = Array.from(event.target.files ?? []);
              onChange([...files, ...baru].slice(0, maks));
              event.target.value = "";
            }}
          />
        </label>
      </div>
      <p className={styles.muted}>{files.length}/{maks} foto · Pilih beberapa foto sekaligus atau tambah bertahap.</p>
      {besar && (
        <div className={styles.lightbox} role="dialog" aria-label="Pratinjau foto" onClick={() => setBesar(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={besar} alt="Pratinjau foto" />
        </div>
      )}
    </>
  );
}

/**
 * Dropdown jenis peralatan yang bisa diketik untuk mencari (combobox).
 * Panah atas/bawah + Enter untuk memilih, Esc untuk menutup.
 */
function PilihAlat({ nilai, onPilih }: { nilai: string; onPilih: (nama: string) => void }) {
  const [buka, setBuka] = useState(false);
  const [kata, setKata] = useState("");
  const [sorot, setSorot] = useState(0);
  const wadah = useRef<HTMLDivElement>(null);
  const daftar = useRef<HTMLUListElement>(null);

  const hasil = useMemo(() => {
    const q = kata.trim().toLowerCase();
    return SEMUA_ALAT
      .filter((nama) => !q || nama.toLowerCase().includes(q))
      .sort((a, b) => {
        // Yang diawali kata kunci tampil lebih dulu.
        const awalA = Number(!a.toLowerCase().startsWith(q));
        const awalB = Number(!b.toLowerCase().startsWith(q));
        return awalA - awalB || a.localeCompare(b);
      });
  }, [kata]);

  useEffect(() => {
    if (!buka) return;
    const tutup = (event: MouseEvent) => {
      if (!wadah.current?.contains(event.target as Node)) setBuka(false);
    };
    document.addEventListener("mousedown", tutup);
    return () => document.removeEventListener("mousedown", tutup);
  }, [buka]);

  useEffect(() => {
    daftar.current?.querySelector<HTMLElement>(`[data-index="${sorot}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sorot]);

  const pilih = (nama: string) => {
    onPilih(nama);
    setKata("");
    setBuka(false);
  };

  return (
    <div ref={wadah} className={styles.combo}>
      <Search size={15} className={styles.comboIcon} aria-hidden="true" />
      <input
        className={styles.input}
        role="combobox"
        aria-expanded={buka}
        aria-controls="daftar-jenis-peralatan"
        aria-label="Jenis peralatan"
        value={buka ? kata : nilai}
        placeholder={nilai || "Ketik atau pilih alat… (mis. gerinda, genset, scaffolding)"}
        onFocus={() => { setBuka(true); setKata(""); setSorot(0); }}
        onClick={() => setBuka(true)}
        onChange={(e) => { setKata(e.target.value); setBuka(true); setSorot(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setBuka(true); setSorot((i) => Math.min(i + 1, hasil.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setSorot((i) => Math.max(i - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); if (buka && hasil[sorot]) pilih(hasil[sorot]); }
          else if (e.key === "Escape") { setBuka(false); }
        }}
      />
      <button type="button" className={styles.comboToggle} aria-label="Tampilkan daftar alat" tabIndex={-1} onClick={() => setBuka((x) => !x)}>
        <ChevronDown size={16} />
      </button>
      {buka && (
        <ul ref={daftar} id="daftar-jenis-peralatan" role="listbox" className={styles.comboList}>
          {hasil.map((nama, index) => (
            <li
              key={nama}
              role="option"
              data-index={index}
              aria-selected={nama === nilai}
              className={`${styles.comboOption} ${index === sorot ? styles.comboOptionAktif : ""} ${nama === nilai ? styles.comboOptionTerpilih : ""}`}
              onMouseEnter={() => setSorot(index)}
              onMouseDown={(e) => { e.preventDefault(); pilih(nama); }}
            >
              <span>{nama}</span>
              <small>{checklistPeralatan(nama)?.length ?? 0} item</small>
            </li>
          ))}
          {!hasil.length && <li className={styles.comboKosong}>Alat &quot;{kata}&quot; tidak ditemukan.</li>}
        </ul>
      )}
    </div>
  );
}

function TombolHasil({ nilai, onPilih }: { nilai: Hasil; onPilih: (hasil: Hasil) => void }) {
  const opsi: Array<[Exclude<Hasil, "">, string]> = [["Baik", styles.segBaik], ["Tidak Baik", styles.segTidak], ["N/A", styles.segNa]];
  return (
    <div className={styles.segmented} role="radiogroup" aria-label="Hasil pemeriksaan">
      {opsi.map(([hasil, kelasAktif]) => (
        <button key={hasil} type="button" role="radio" aria-checked={nilai === hasil} className={`${styles.seg} ${nilai === hasil ? kelasAktif : ""}`} onClick={() => onPilih(hasil)}>
          {hasil}
        </button>
      ))}
    </div>
  );
}

export function EquipmentInspectionForm({ projectId, projectName, vendorName, disabled, onSaved }: {
  projectId: number;
  projectName: string;
  vendorName: string;
  disabled: boolean;
  onSaved: () => void;
}) {
  const [pengawas, setPengawas] = useState("");
  const [tanggal, setTanggal] = useState(hariIni);
  const [alat, setAlat] = useState("");
  const [merk, setMerk] = useState("");
  const [nomorUnit, setNomorUnit] = useState("");
  const [jenisInspeksi, setJenisInspeksi] = useState<"Awal" | "Berkala" | "Ulang">("Awal");
  const [isian, setIsian] = useState<BarisIsian[]>([]);
  const [foto, setFoto] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const checklist = alat ? checklistPeralatan(alat) : null;

  const pilihAlat = (nama: string) => {
    setAlat(nama);
    const daftar = checklistPeralatan(nama);
    setIsian(daftar ? daftar.map(() => ({ hasil: "", catatan: "" })) : []);
    setError("");
  };
  const ubahBaris = (index: number, patch: Partial<BarisIsian>) =>
    setIsian((semua) => semua.map((baris, i) => (i === index ? { ...baris, ...patch } : baris)));

  const terisi = isian.filter((baris) => baris.hasil).length;
  const adaTemuan = isian.some((baris) => baris.hasil === "Tidak Baik");
  const lengkap = Boolean(checklist) && isian.length > 0 && terisi === isian.length;
  const status = adaTemuan
    ? { kelas: styles.bannerBad, teks: "NOT READY TO USE — Temuan OPEN", ikon: <CircleAlert size={18} /> }
    : lengkap
      ? { kelas: isian.every((b) => b.hasil === "Baik") ? styles.bannerOk : "", teks: "Checklist lengkap — pengawas memastikan kelayakan dan persyaratan N/A", ikon: <CheckCircle2 size={18} /> }
      : { kelas: "", teks: "INCOMPLETE — Checklist belum lengkap", ikon: <CircleAlert size={18} /> };

  async function submit() {
    setError("");
    if (!pengawas.trim() || !nomorUnit.trim() || !tanggal) return setError("Lengkapi nama pengawas, tanggal, dan nomor unit / No. KIP.");
    if (!checklist) return setError(alat ? "Checklist khusus untuk alat ini belum tersedia — inspeksi tidak dapat disubmit." : "Pilih jenis peralatan.");
    if (!lengkap) return setError("Pilih hasil untuk semua item pemeriksaan.");
    const kurang = checklist.find((item, i) => isian[i].hasil !== "Baik" && !isian[i].catatan.trim());
    if (kurang) return setError(`Isi temuan / alasan N/A untuk "${kurang.item}".`);
    if (!foto.length) return setError("Tambahkan minimal 1 foto dokumentasi aktual.");
    setSaving(true);
    try {
      await epromApi.progress.buatForm("inspeksi-peralatan", projectId, {
        tanggal, pengawas: pengawas.trim(), jenisPeralatan: alat, merk: merk.trim(), nomorUnit: nomorUnit.trim(), jenisInspeksi,
        checklist: checklist.map((item, i) => ({ ...item, hasil: isian[i].hasil, catatan: isian[i].catatan.trim() })),
      }, foto);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan inspeksi");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.form}>
      <p className={styles.notice}>
        Isi langsung di sini, tidak perlu upload PDF. Laporan PDF dibuat otomatis. Keputusan kelayakan alat tetap
        menjadi tanggung jawab pengawas yang memeriksa.
      </p>

      <section className={styles.card}>
        <div className={styles.cardHead}><span className={styles.step}>1</span><h3>Informasi inspeksi</h3></div>
        <div className={styles.grid}>
          <label className={styles.field}>Vendor<input readOnly value={vendorName} /></label>
          <label className={styles.field}>Nama Project<input readOnly value={projectName} /></label>
          <label className={styles.field}><span>Nama pengawas <span className={styles.wajib}>*</span></span><input value={pengawas} onChange={(e) => setPengawas(e.target.value)} /></label>
          <label className={styles.field}><span>Tanggal <span className={styles.wajib}>*</span></span><input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} /></label>
          <label className={styles.field}>Merk / tipe<input value={merk} onChange={(e) => setMerk(e.target.value)} /></label>
          <label className={styles.field}><span>Nomor Unit / No. KIP <span className={styles.wajib}>*</span></span><input value={nomorUnit} onChange={(e) => setNomorUnit(e.target.value)} placeholder="Masukkan nomor unit atau KIP" /></label>
        </div>
        <div className={styles.field}>
          Jenis inspeksi
          <div className={styles.segmented}>
            {(["Awal", "Berkala", "Ulang"] as const).map((jenis) => (
              <button key={jenis} type="button" className={`${styles.seg} ${jenisInspeksi === jenis ? styles.segOn : ""}`} aria-pressed={jenisInspeksi === jenis} onClick={() => setJenisInspeksi(jenis)}>{jenis}</button>
            ))}
          </div>
        </div>
        <div className={styles.picker}>
          <span className={styles.field}><span>Jenis peralatan <span className={styles.wajib}>*</span></span></span>
          <PilihAlat nilai={alat} onPilih={pilihAlat} />
          <p className={styles.muted}>{SEMUA_ALAT.length} jenis alat, masing-masing dengan checklist fungsi &amp; safety. Ketik untuk mencari.</p>
        </div>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <span className={styles.step}>2</span><h3>Checklist fungsi &amp; safety</h3>
          {checklist && <small>{terisi}/{checklist.length} terisi</small>}
        </div>
        {!alat && <div className={styles.empty}>Pilih jenis peralatan di langkah 1 untuk menampilkan checklist.</div>}
        {alat && !checklist && <div className={`${styles.empty} ${styles.emptyBad}`}>Checklist khusus untuk <b>{alat}</b> belum tersedia — inspeksi tidak dapat disubmit.</div>}
        {checklist && (
          <>
            <div className={styles.progress} aria-hidden="true"><span style={{ width: `${(terisi / checklist.length) * 100}%` }} /></div>
            {(["Fungsi", "Safety"] as const).map((aspek) => (
              <div key={aspek}>
                <p className={styles.groupTitle}>{aspek === "Fungsi" ? "A. PEMERIKSAAN FUNGSI" : "B. PEMERIKSAAN SAFETY"}</p>
                {checklist.map((item, index) => item.aspek !== aspek ? null : (
                  <div key={item.item} className={styles.checkRow}>
                    <span className={styles.checkItem}>{item.item}<small>{item.aspek}</small></span>
                    <TombolHasil nilai={isian[index]?.hasil ?? ""} onPilih={(hasil) => ubahBaris(index, { hasil })} />
                    {/* Sama seperti HTML: kolom keterangan selalu ada; wajib untuk Tidak Baik / N/A. */}
                    <input
                      className={`${styles.input} ${styles.checkNote}`}
                      value={isian[index]?.catatan ?? ""}
                      onChange={(e) => ubahBaris(index, { catatan: e.target.value })}
                      placeholder={isian[index]?.hasil === "N/A" ? "Alasan N/A (wajib)" : isian[index]?.hasil === "Tidak Baik" ? "Temuan (wajib)" : "Keterangan (opsional)"}
                      aria-label={`Keterangan ${item.item}`}
                    />
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}><span className={styles.step}>3</span><h3>Dokumentasi aktual</h3><small><Camera size={13} style={{ verticalAlign: "-2px" }} /> wajib, maks. {MAKS_FOTO}</small></div>
        <PemilihFoto files={foto} onChange={setFoto} maks={MAKS_FOTO} />
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}><span className={styles.step}>4</span><h3>Kesimpulan otomatis</h3></div>
        <div className={`${styles.banner} ${status.kelas}`}>{status.ikon}{status.teks}</div>
        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.footer}>
          <button type="button" className={styles.primary} onClick={() => void submit()} disabled={disabled || saving || !checklist}>
            {saving ? "Menyimpan & membuat PDF..." : "Submit inspeksi"}
          </button>
        </div>
      </section>
    </div>
  );
}

type IsianTersimpan = {
  tanggal?: string; pengawas?: string; jenisPeralatan?: string; merk?: string; nomorUnit?: string; jenisInspeksi?: string;
  checklist?: Array<{ item: string; aspek: string; hasil: string; catatan: string }>;
  kesimpulan?: string; statusTindakLanjut?: "Open" | "Closed" | null;
  fileUrls?: string[]; closeFileUrls?: string[]; catatanClosing?: string; closedAt?: string; ditutupOleh?: string;
};

/** Ringkasan inspeksi di daftar (monitoring) + closing temuan oleh pengawas vendor. */
export function EquipmentInspectionDetail({ item, bolehClosing, onChanged }: { item: ProgressItem; bolehClosing: boolean; onChanged: () => void }) {
  const data = (item.formData ?? {}) as IsianTersimpan;
  const [buka, setBuka] = useState(false);
  const [catatan, setCatatan] = useState("");
  const [fotoSesudah, setFotoSesudah] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const temuan = (data.checklist ?? []).filter((baris) => baris.hasil === "Tidak Baik");
  const na = (data.checklist ?? []).filter((baris) => baris.hasil === "N/A");
  const open = data.statusTindakLanjut === "Open";

  async function closing() {
    setError("");
    if (!catatan.trim() || !fotoSesudah.length) return setError("Isi hasil pemeriksaan ulang dan foto after.");
    setSaving(true);
    try {
      await epromApi.progress.ubahStatusTindakLanjut("inspeksi-peralatan", item.id, "Closed", fotoSesudah, catatan.trim());
      setBuka(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal closing temuan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.detail}>
      <div className={styles.detailHead}>
        <strong>{data.jenisPeralatan ?? "Inspeksi Peralatan"} · {data.nomorUnit ?? "-"}</strong>
        {open ? <span className={`${styles.badge} ${styles.badgeBad}`}>OPEN · NOT READY</span>
          : data.statusTindakLanjut === "Closed" ? <span className={`${styles.badge} ${styles.badgeOk}`}>CLOSED</span>
            : <span className={`${styles.badge} ${styles.badgeOk}`}>Tanpa temuan</span>}
        {data.jenisInspeksi && <span className={`${styles.badge} ${styles.badgeInfo}`}>{data.jenisInspeksi}</span>}
      </div>
      <div className={styles.metaLine}>
        <span>Pengawas: {data.pengawas ?? "-"}</span>
        <span>Tanggal: {data.tanggal ?? "-"}</span>
        {data.merk && <span>Merk: {data.merk}</span>}
      </div>
      {temuan.length > 0 && (
        <ul className={styles.findingList}>
          {temuan.map((baris) => <li key={baris.item}><b>{baris.item}:</b> {baris.catatan}</li>)}
        </ul>
      )}
      {na.length > 0 && <p className={styles.muted}>N/A: {na.map((baris) => `${baris.item} (${baris.catatan})`).join("; ")}</p>}
      {Boolean(data.fileUrls?.length) && (
        <div className={styles.miniPhotos}>
          {data.fileUrls!.map((url, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <a key={url} href={urlFileEprom(url)} target="_blank" rel="noreferrer" title={`Foto ${i + 1}`}><img src={urlFileEprom(url)} alt={`Foto ${i + 1}`} /></a>
          ))}
        </div>
      )}
      {data.statusTindakLanjut === "Closed" && (
        <>
          <div className={styles.closedNote}>
            <b>CLOSED:</b> {data.catatanClosing} {data.ditutupOleh ? `· oleh ${data.ditutupOleh}` : ""}
          </div>
          {Boolean(data.closeFileUrls?.length) && (
            <div className={styles.miniPhotos}>
              {data.closeFileUrls!.map((url, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <a key={url} href={urlFileEprom(url)} target="_blank" rel="noreferrer" title={`Foto after ${i + 1}`}><img src={urlFileEprom(url)} alt={`Foto after ${i + 1}`} /></a>
              ))}
            </div>
          )}
        </>
      )}
      {open && bolehClosing && !buka && (
        <div><button type="button" className={styles.secondary} onClick={() => setBuka(true)}>Closing oleh pengawas</button></div>
      )}
      {open && !bolehClosing && <p className={styles.muted}>Owner: monitoring saja. Closing dilakukan pengawas vendor.</p>}
      {open && bolehClosing && buka && (
        <div className={styles.closingBox}>
          <label className={styles.field}><span>Tindakan perbaikan dan hasil inspeksi ulang <span className={styles.wajib}>*</span></span>
            <textarea value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Contoh: safety guard diganti baru, uji putar ulang normal" />
          </label>
          <span className={styles.field}><span>Foto after <span className={styles.wajib}>*</span></span></span>
          <PemilihFoto files={fotoSesudah} onChange={setFotoSesudah} maks={MAKS_FOTO} label="Tambah foto after" />
          {error && <p className={styles.error}>{error}</p>}
          <div className={styles.footer}>
            <button type="button" className={styles.secondary} onClick={() => setBuka(false)} disabled={saving}>Batal</button>
            <button type="button" className={styles.primary} onClick={() => void closing()} disabled={saving}>{saving ? "Menyimpan..." : "Closing temuan"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
