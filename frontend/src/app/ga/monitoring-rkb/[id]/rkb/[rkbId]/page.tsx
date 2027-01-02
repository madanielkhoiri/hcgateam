"use client";
import { useParams } from "next/navigation";
import { Stats, BarangFields, PhotoSourcePicker, Riwayat, jumlahKejadian, umurBarangHari } from "../../../shared";
import Link from "next/link";
import { BellRing, Edit3, Plus, Search, Send, Star, Trash2, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  monitoringRkbApi,
  type BarangRkb,
  type KeteranganRkb,
  type MonitoringRkb,
  type StatusRkb,
  type AkunReminderRkb,
  type KontakReminderRkb,
} from "@/lib/monitoring-rkb-api";
import styles from "../../../monitoring-rkb.module.css";
import { urlUploads } from "@/lib/uploads-url";

import { formatTanggal } from "@/lib/format-tanggal";
type BarangForm = BarangRkb & { fotoFile?: File | null };
const kosong = (): BarangForm => ({
  namaBarang: "",
  qty: 1,
  satuan: "UNIT",
  keterangan: null,
  fotoFile: null,
});
const label: Record<StatusRkb, string> = {
  WAITING_APPROVAL: "Waiting Approval",
  WAITING_SUPPLY: "Waiting Supply",
  CLOSE: "Close",
};
const statusClass: Record<StatusRkb, string> = {
  WAITING_APPROVAL: "waitingApproval",
  WAITING_SUPPLY: "waitingSupply",
  CLOSE: "close",
};

export default function DetailRkb() {
  const [filter, setFilter] = useState("");
  const p = useParams<{ id: string; rkbId: string }>(),
    rkbId = Number(p.rkbId);
  const [rkb, setRkb] = useState<MonitoringRkb | null>(null),
    [rows, setRows] = useState<BarangForm[]>([kosong()]),
    [modal, setModal] = useState(false),
    [editId, setEditId] = useState<number | null>(null),
    [error, setError] = useState(""),
    [errorForm, setErrorForm] = useState(""),
    [menyimpan, setMenyimpan] = useState(false),
    [statusDiproses, setStatusDiproses] = useState<number | null>(null),
    [fotoCloseDiproses, setFotoCloseDiproses] = useState<number | null>(null),
    [keteranganDiproses, setKeteranganDiproses] = useState<number | null>(null),
    [alasanDialog, setAlasanDialog] = useState<{
      id: number;
      keterangan: KeteranganRkb;
      alasan: string;
    } | null>(null);
  const [reminderOpen, setReminderOpen] = useState(false),
    [reminderAccounts, setReminderAccounts] = useState<AkunReminderRkb[]>([]),
    [reminderContacts, setReminderContacts] = useState<KontakReminderRkb[]>([]),
    [selectedAccounts, setSelectedAccounts] = useState<number[]>([]),
    [selectedContacts, setSelectedContacts] = useState<number[]>([]),
    [searchAccounts, setSearchAccounts] = useState(""),
    [manualName, setManualName] = useState(""),
    [manualPhone, setManualPhone] = useState(""),
    [manualGender, setManualGender] = useState<"" | "LAKI_LAKI" | "PEREMPUAN">(""),
    [reminderLoading, setReminderLoading] = useState(false),
    [reminderSending, setReminderSending] = useState(false),
    [reminderMessage, setReminderMessage] = useState("");
  const [fotoBesar, setFotoBesar] = useState<{ src: string; alt: string } | null>(null);
  const load = useCallback(async () => {
    try {
      setRkb(await monitoringRkbApi.detail(rkbId));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "RKB gagal dimuat");
    }
  }, [rkbId]);
  useEffect(() => {
    void load();
  }, [load]);
  function tambah() {
    setErrorForm("");
    setEditId(null);
    setRows([kosong()]);
    setModal(true);
  }
  function edit(b: BarangRkb) {
    setErrorForm("");
    setEditId(b.id!);
    setRows([{ ...b, qty: Number(b.qty) }]);
    setModal(true);
  }
  function ubah(i: number, k: keyof BarangForm, v: string | File | null) {
    setRows((x) => x.map((b, n) => (n === i ? { ...b, [k]: k === "qty" ? Number(v) : v } : b)));
  }
  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    // Kirim hanya kolom yang boleh diubah. Data barang dari server juga
    // membawa rkbId/urutan/dll - bila ikut terkirim, server menolak (400)
    // sehingga edit tidak pernah tersimpan.
    const payload: BarangRkb[] = rows.map((item) => ({
      namaBarang: item.namaBarang,
      qty: Number(item.qty),
      satuan: item.satuan,
      spesifikasi: item.spesifikasi ?? "",
      catatanUpdate: item.catatanUpdate ?? "",
      ...(editId
        ? {}
        : { keterangan: item.keterangan, alasanKondisi: item.alasanKondisi, status: item.status }),
    }));
    setMenyimpan(true);
    setErrorForm("");
    try {
      if (editId) {
        await monitoringRkbApi.ubahBarang(rkbId, editId, payload[0]);
        if (rows[0].fotoFile) await monitoringRkbApi.unggahFotoBarang(rkbId, editId, rows[0].fotoFile);
      } else {
        const hasil = await monitoringRkbApi.tambahBarang(rkbId, payload);
        const itemBaru = hasil.barang.slice(-rows.length);
        await Promise.all(
          rows.map((item, index) =>
            item.fotoFile && itemBaru[index]?.id
              ? monitoringRkbApi.unggahFotoBarang(rkbId, itemBaru[index].id!, item.fotoFile)
              : Promise.resolve(),
          ),
        );
      }
      setModal(false);
      await load();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : "Barang gagal disimpan");
    } finally {
      setMenyimpan(false);
    }
  }
  async function hapus(b: BarangRkb) {
    if (!b.id || !confirm(`Hapus ${b.namaBarang}?`)) return;
    await monitoringRkbApi.hapusBarang(rkbId, b.id);
    await load();
  }
  async function setStatusBarang(barangId: number, status: StatusRkb) {
    setStatusDiproses(barangId);
    setError("");
    try {
      setRkb(await monitoringRkbApi.ubahStatusBarang(rkbId, barangId, status));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status barang gagal diubah");
    } finally {
      setStatusDiproses(null);
    }
  }
  async function unggahFotoClose(barangId: number, foto: File) {
    setFotoCloseDiproses(barangId);
    setError("");
    try {
      await monitoringRkbApi.unggahFotoCloseBarang(rkbId, barangId, foto);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Foto Close gagal diunggah");
    } finally {
      setFotoCloseDiproses(null);
    }
  }
  async function setKeteranganBarang(
    barangId: number,
    keterangan: KeteranganRkb | null,
    alasanKondisi?: string,
  ) {
    setKeteranganDiproses(barangId);
    setError("");
    try {
      setRkb(await monitoringRkbApi.ubahKeteranganBarang(rkbId, barangId, keterangan, alasanKondisi));
      setAlasanDialog(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Keterangan barang gagal diubah");
    } finally {
      setKeteranganDiproses(null);
    }
  }
  function pilihKeterangan(b: BarangRkb, keterangan: KeteranganRkb | null) {
    if (!b.id) return;
    if (
      keterangan === "TIDAK_SESUAI" ||
      keterangan === "BARANG_TIDAK_ADA" ||
      (keterangan === "SESUAI" && b.keterangan)
    ) {
      setAlasanDialog({
        id: b.id,
        keterangan,
        alasan: b.keterangan === keterangan ? (b.alasanKondisi ?? "") : "",
      });
    } else void setKeteranganBarang(b.id, keterangan);
  }
  async function bukaReminder() {
    setReminderOpen(true);
    setReminderLoading(true);
    setReminderMessage("");
    try {
      const [accounts, contacts] = await Promise.all([
        monitoringRkbApi.daftarAkunReminder(),
        monitoringRkbApi.daftarKontakReminder(),
      ]);
      setReminderAccounts(accounts);
      setReminderContacts(contacts);
    } catch (e) {
      setReminderMessage(e instanceof Error ? e.message : "Daftar penerima gagal dimuat");
    } finally {
      setReminderLoading(false);
    }
  }
  function pilihAkun(accountId: number) {
    setSelectedAccounts((current) => current.includes(accountId)
      ? current.filter((id) => id !== accountId)
      : [...current, accountId]);
  }
  function pilihKontak(contactId: number) {
    setSelectedContacts((current) => current.includes(contactId)
      ? current.filter((id) => id !== contactId)
      : [...current, contactId]);
  }
  async function toggleFavorit(account: AkunReminderRkb) {
    const favorite = reminderContacts.find((contact) => contact.accountId === account.id);
    try {
      if (favorite) {
        await monitoringRkbApi.hapusKontakReminder(favorite.id);
        setReminderContacts((current) => current.filter((contact) => contact.id !== favorite.id));
        setSelectedContacts((current) => current.filter((id) => id !== favorite.id));
      } else {
        const saved = await monitoringRkbApi.favoritkanAkunReminder(account.id);
        setReminderContacts((current) => [...current, saved]);
      }
    } catch (e) {
      setReminderMessage(e instanceof Error ? e.message : "Favorit gagal diperbarui");
    }
  }
  async function tambahKontakManual(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (!manualGender) {
        setReminderMessage("Pilih gender penerima untuk menentukan sapaan WhatsApp.");
        return;
      }
      const saved = await monitoringRkbApi.tambahKontakReminder(manualName, manualPhone, manualGender);
      setReminderContacts((current) => [...current.filter((contact) => contact.id !== saved.id), saved]);
      setSelectedContacts((current) => current.includes(saved.id) ? current : [...current, saved.id]);
      setManualName("");
      setManualPhone("");
      setManualGender("");
      setReminderMessage("Kontak tersimpan sebagai favorit dan dipilih untuk reminder ini.");
    } catch (e) {
      setReminderMessage(e instanceof Error ? e.message : "Kontak gagal ditambahkan");
    }
  }
  async function kirimReminder() {
    setReminderSending(true);
    setReminderMessage("");
    try {
      const hasil = await monitoringRkbApi.kirimReminder(rkbId, selectedAccounts, selectedContacts);
      setReminderMessage(hasil.gagal.length
        ? `Terkirim ke ${hasil.terkirim} dari ${hasil.total} penerima. Gagal: ${hasil.gagal.join(", ")}.`
        : `Reminder ${hasil.barang} barang Open berhasil dikirim ke ${hasil.terkirim} penerima.`);
    } catch (e) {
      setReminderMessage(e instanceof Error ? e.message : "Reminder gagal dikirim");
    } finally {
      setReminderSending(false);
    }
  }
  return (
    <main className={styles.page}>
      {error && <div className={styles.error}>{error}</div>}
      {rkb && (
        <>
          <nav className="breadcrumbs">
            <Link href="/ga/monitoring-rkb">Daftar RKB</Link> /{" "}
            <Link href={"/ga/monitoring-rkb/" + p.id}>{rkb.project?.namaProject}</Link> / Detail RKB
          </nav>
          <header className="detail-bar">
            <button className="primary" onClick={tambah}>
              ＋ Tambah Barang
            </button>
            <span>
              {rkb.project?.kategori} · {rkb.project?.namaProject}
            </span>
            <h1>{rkb.nomorRkb}</h1>
            <span>
              {formatTanggal(new Date(rkb.tanggal))} · {rkb.barang.length} barang
            </span>
          </header>
          <Stats
            items={[
              ["Total barang", rkb.barang.length, "blue"],
              ["Sesuai", rkb.barang.filter((b) => b.keterangan === "SESUAI").length],
              ["Tidak sesuai", jumlahKejadian(rkb.barang, "TIDAK_SESUAI"), "amber"],
              ["Barang tidak ada", jumlahKejadian(rkb.barang, "BARANG_TIDAK_ADA"), "red"],
            ]}
          />
          <section className="detail-card">
            <div className="detail-head">
              <div>
                <h2>Daftar Barang</h2>
                <p>Pilih kondisi setiap barang langsung dari tabel.</p>
              </div>
              <div className={styles.reminderTools}>
                <button
                  type="button"
                  className={styles.reminderButton}
                  onClick={() => void bukaReminder()}
                  disabled={!rkb.barang.some((barang) => barang.status !== "CLOSE")}
                  title="Kirim reminder untuk semua barang yang belum Close"
                >
                  <BellRing size={15} /> Reminder WhatsApp
                  <span>{rkb.barang.filter((barang) => barang.status !== "CLOSE").length}</span>
                </button>
                <label className={styles.reminderSearch}>
                  <Search size={15} />
                  <input placeholder="Cari barang" value={filter} onChange={(e) => setFilter(e.target.value)} />
                </label>
              </div>
            </div>
            <div className="table-wrap">
              <table className={styles.centeredTable}>
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Nama Barang</th>
                    <th>Update Barang</th>
                    <th>QTY</th>
                    <th>Satuan</th>
                    <th>Kondisi</th>
                    <th>Foto Barang</th>
                    <th>Foto Close</th>
                    <th>Status</th>
                    <th>Durasi</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rkb.barang
                    .filter((b) => b.namaBarang.toLowerCase().includes(filter.toLowerCase()))
                    .map((b, i) => (
                      <tr id={"barang-" + b.id} key={b.id}>
                        <td data-label="No">{i + 1}</td>
                        <td data-label="Nama barang">
                          <strong>{b.namaBarang}</strong>
                          <small>{b.spesifikasi}</small>
                          <Riwayat item={b} />
                        </td>
                        <td data-label="Update barang">
                          {b.catatanUpdate ? (
                            <div className={styles.itemUpdateNote}>
                              <span>{b.catatanUpdate}</span>
                              {b.catatanUpdateAt && <small>{formatTanggal(new Date(b.catatanUpdateAt))}</small>}
                            </div>
                          ) : <span className={styles.noPhoto}>Belum ada update</span>}
                        </td>
                        <td data-label="Jumlah">{Number(b.qty).toLocaleString("id-ID")}</td>
                        <td data-label="Satuan">{b.satuan}</td>
                        <td data-label="Kondisi">
                          <select
                            className={
                              "condition " +
                              (b.keterangan === "SESUAI"
                                ? "ok"
                                : b.keterangan === "TIDAK_SESUAI"
                                  ? "bad"
                                  : b.keterangan
                                    ? "missing"
                                    : "")
                            }
                            value={b.keterangan ?? ""}
                            disabled={keteranganDiproses === b.id}
                            onChange={(e) =>
                              pilihKeterangan(b, e.target.value ? (e.target.value as KeteranganRkb) : null)
                            }
                          >
                            <option value="">Pilih kondisi</option>
                            <option value="SESUAI">Sesuai</option>
                            <option value="TIDAK_SESUAI">Tidak Sesuai</option>
                            <option value="BARANG_TIDAK_ADA">Barang Tidak Ada</option>
                          </select>
                          {b.alasanKondisi && (
                            <button
                              type="button"
                              className={styles.reasonLink}
                              onClick={() => pilihKeterangan(b, b.keterangan ?? null)}
                              title="Edit alasan"
                            >
                              {b.alasanKondisi}
                            </button>
                          )}
                        </td>
                        <td data-label="Foto barang">
                          {b.fotoUrl ? (
                            <button type="button" className={styles.photoPreviewButton} onClick={() => setFotoBesar({ src: urlUploads(b.fotoUrl!), alt: `Foto barang ${b.namaBarang}` })} aria-label={`Lihat foto barang ${b.namaBarang}`}>
                              <img loading="lazy" decoding="async" className={styles.itemPhoto} src={urlUploads(b.fotoUrl)} alt={`Foto barang ${b.namaBarang}`} />
                            </button>
                          ) : <span className={styles.noPhoto}>Belum ada</span>}
                        </td>
                        <td data-label="Foto Close">
                          <div className={styles.photoSlot}>
                            {b.fotoCloseUrl ? (
                              <button type="button" className={styles.photoPreviewButton} onClick={() => setFotoBesar({ src: urlUploads(b.fotoCloseUrl!), alt: `Foto Close ${b.namaBarang}` })} aria-label={`Lihat foto Close ${b.namaBarang}`}>
                                <img loading="lazy" decoding="async" className={styles.itemPhoto} src={urlUploads(b.fotoCloseUrl)} alt={`Foto Close ${b.namaBarang}`} />
                              </button>
                            ) : <span className={styles.noPhoto}>Belum ada</span>}
                            {b.status === "CLOSE" && <PhotoSourcePicker
                              label={fotoCloseDiproses === b.id ? "Mengunggah…" : b.fotoCloseUrl ? "Ganti foto" : "Tambah foto"}
                              disabled={fotoCloseDiproses === b.id}
                              onSelect={(file) => { if (b.id) void unggahFotoClose(b.id, file); }}
                            />}
                          </div>
                        </td>
                        <td data-label="Status">
                          <select
                            className={`${styles.statusSelect} ${styles[statusClass[b.status ?? "WAITING_APPROVAL"]]}`}
                            value={b.status ?? "WAITING_APPROVAL"}
                            disabled={statusDiproses === b.id}
                            onChange={(e) => void setStatusBarang(b.id!, e.target.value as StatusRkb)}
                          >
                            {Object.entries(label).map(([value, text]) => (
                              <option key={value} value={value}>
                                {text}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td data-label="Durasi">
                          {(() => {
                            const hari = umurBarangHari(b, rkb.tanggal);
                            const warna = hari >= 14 ? styles.ageDanger : hari >= 7 ? styles.ageWarning : styles.ageNormal;
                            return <span className={`${styles.ageBadge} ${warna}`}>
                              {b.status === "CLOSE" ? `Close · ${hari} hari` : `${hari} hari berjalan`}
                            </span>;
                          })()}
                        </td>
                        <td data-label="Aksi">
                          <div className={styles.actions}>
                            <button className={styles.iconButton} onClick={() => edit(b)}>
                              <Edit3 size={15} />
                            </button>
                            <button className={styles.danger} onClick={() => void hapus(b)}>
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {rkb.barang.length === 0 && <div className={styles.empty}>Belum ada barang.</div>}
          </section>
        </>
      )}
      {modal && (
        <div className={styles.overlay}>
          <section className={styles.modal}>
            <header className={styles.modalHeader}>
              <h2>{editId ? "Edit Barang" : "Tambah Barang"}</h2>
              <button className={styles.closeButton} onClick={() => setModal(false)}>
                <X size={18} />
              </button>
            </header>
            <form className={styles.form} onSubmit={simpan}>
              <div className={styles.itemsHeader}>
                <h3>Barang ({rows.length})</h3>
                {!editId && (
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => setRows((v) => [...v, kosong()])}
                  >
                    <Plus size={14} /> Tambah Baris
                  </button>
                )}
              </div>
              {rows.map((b, i) => (
                <div key={i}>
                  <BarangFields
                    b={b}
                    i={i}
                    ubah={ubah}
                    edit={!!editId}
                    remove={rows.length > 1 ? () => setRows((v) => v.filter((_, n) => n !== i)) : undefined}
                  />
                  {editId && (
                    <label className={styles.reasonField}>
                      <span>Keterangan / update barang (opsional)</span>
                      <textarea
                        value={b.catatanUpdate ?? ""}
                        onChange={(e) => ubah(i, "catatanUpdate", e.target.value)}
                        placeholder="Contoh: barang sudah dikirim, estimasi tiba 5 Januari, atau menunggu konfirmasi vendor"
                      />
                    </label>
                  )}
                  {!editId && (b.keterangan === "TIDAK_SESUAI" || b.keterangan === "BARANG_TIDAK_ADA") && (
                    <label className={styles.reasonField}>
                      <span>Alasan / keterangan *</span>
                      <textarea
                        required
                        value={b.alasanKondisi ?? ""}
                        onChange={(e) => ubah(i, "alasanKondisi", e.target.value)}
                        placeholder={
                          b.keterangan === "BARANG_TIDAK_ADA"
                            ? "Contoh: ada di surat jalan, tetapi barang tidak ditemukan"
                            : "Contoh: jumlah barang yang datang kurang"
                        }
                      />
                    </label>
                  )}
                </div>
              ))}
              {errorForm && <div className={styles.error}>{errorForm}</div>}
              <footer className={styles.footer}>
                <button type="button" className={styles.secondary} onClick={() => setModal(false)}>
                  Batal
                </button>
                <button className={styles.primary} disabled={menyimpan}>
                  {menyimpan ? "Menyimpan..." : "Simpan Barang"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
      {reminderOpen && (
        <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) setReminderOpen(false); }}>
          <section className={`${styles.modal} ${styles.reminderModal}`}>
            <header className={styles.modalHeader}>
              <div>
                <h2><BellRing size={19} /> Reminder WhatsApp RKB</h2>
                <p>{rkb?.nomorRkb} · semua barang yang belum Close akan dimasukkan ke pesan.</p>
              </div>
              <button type="button" className={styles.closeButton} onClick={() => setReminderOpen(false)} aria-label="Tutup"><X size={18} /></button>
            </header>
            <div className={styles.reminderBody}>
              <section className={styles.reminderSection}>
                <header><div><h3>Kontak favorit</h3><p>Pilih penerima tersimpan, atau hapus dari favorit.</p></div></header>
                {reminderLoading ? <p className={styles.reminderEmpty}>Memuat penerima…</p> : reminderContacts.length ? (
                  <div className={styles.reminderFavoriteList}>
                    {reminderContacts.map((contact) => (
                      <label className={styles.reminderContact} key={contact.id}>
                        <input type="checkbox" checked={selectedContacts.includes(contact.id)} onChange={() => pilihKontak(contact.id)} />
                        <span><strong>{contact.nama}</strong><small>{contact.nomorWa} · {contact.gender === "LAKI_LAKI" ? "Bapak" : contact.gender === "PEREMPUAN" ? "Ibu" : "Sapaan umum"} · {contact.accountId ? "Akun database" : "Kontak manual"}</small></span>
                        <button type="button" title="Hapus favorit" onClick={(event) => {
                          event.preventDefault();
                          void monitoringRkbApi.hapusKontakReminder(contact.id).then(() => {
                            setReminderContacts((current) => current.filter((item) => item.id !== contact.id));
                            setSelectedContacts((current) => current.filter((id) => id !== contact.id));
                          }).catch((e) => setReminderMessage(e instanceof Error ? e.message : "Favorit gagal dihapus"));
                        }}><Trash2 size={14} /></button>
                      </label>
                    ))}
                  </div>
                ) : <p className={styles.reminderEmpty}>Belum ada kontak favorit.</p>}
              </section>
              <section className={styles.reminderSection}>
                <header><div><h3>Pilih dari database</h3><p>Akun tanpa nomor WhatsApp tidak ditampilkan.</p></div></header>
                <label className={styles.reminderDirectorySearch}><Search size={15} /><input value={searchAccounts} onChange={(event) => setSearchAccounts(event.target.value)} placeholder="Cari nama, NRP, departemen…" /></label>
                <div className={styles.reminderDirectory}>
                  {reminderAccounts.filter((account) => `${account.name} ${account.nrp ?? ""} ${account.departemen ?? ""} ${account.jabatan ?? ""}`.toLowerCase().includes(searchAccounts.toLowerCase())).map((account) => {
                    const favorite = reminderContacts.some((contact) => contact.accountId === account.id);
                    return <div className={styles.reminderContact} key={account.id}>
                      <input aria-label={`Pilih ${account.name}`} type="checkbox" checked={selectedAccounts.includes(account.id)} onChange={() => pilihAkun(account.id)} />
                      <span><strong>{account.name}</strong><small>{[account.nrp, account.departemen, account.jabatan, account.phoneNumber].filter(Boolean).join(" · ")}</small></span>
                      <button type="button" className={favorite ? styles.reminderStarActive : styles.reminderStar} title={favorite ? "Hapus dari favorit" : "Jadikan favorit"} onClick={() => void toggleFavorit(account)}><Star size={15} fill={favorite ? "currentColor" : "none"} /></button>
                    </div>;
                  })}
                  {!reminderLoading && !reminderAccounts.some((account) => `${account.name} ${account.nrp ?? ""} ${account.departemen ?? ""} ${account.jabatan ?? ""}`.toLowerCase().includes(searchAccounts.toLowerCase())) && <p className={styles.reminderEmpty}>Akun tidak ditemukan.</p>}
                </div>
              </section>
              <form className={styles.reminderManual} onSubmit={(event) => void tambahKontakManual(event)}>
                <h3><UserPlus size={16} /> Tambah penerima manual</h3>
                <div>
                  <input required value={manualName} onChange={(event) => setManualName(event.target.value)} placeholder="Nama penerima" />
                  <input required value={manualPhone} onChange={(event) => setManualPhone(event.target.value)} placeholder="Nomor WhatsApp, contoh 08…" inputMode="tel" />
                  <select required value={manualGender} onChange={(event) => setManualGender(event.target.value as "" | "LAKI_LAKI" | "PEREMPUAN")} aria-label="Gender penerima">
                    <option value="">Pilih gender untuk sapaan</option>
                    <option value="LAKI_LAKI">Bapak</option>
                    <option value="PEREMPUAN">Ibu</option>
                  </select>
                  <button type="submit" className={styles.reminderAdd}><Star size={14} /> Simpan favorit</button>
                </div>
              </form>
              {reminderMessage && <p className={styles.reminderMessage} role="status">{reminderMessage}</p>}
              <footer className={styles.reminderFooter}>
                <span>{selectedAccounts.length + selectedContacts.length} penerima dipilih</span>
                <button type="button" className={styles.secondary} onClick={() => setReminderOpen(false)}>Tutup</button>
                <button type="button" className={styles.reminderButton} disabled={reminderSending || (!selectedAccounts.length && !selectedContacts.length)} onClick={() => void kirimReminder()}>
                  <Send size={15} /> {reminderSending ? "Mengirim…" : "Kirim Reminder"}
                </button>
              </footer>
            </div>
          </section>
        </div>
      )}
      {alasanDialog && (
        <div className={styles.overlay}>
          <section className={styles.modalSmall}>
            <header className={styles.modalHeader}>
              <h2>
                {alasanDialog.keterangan === "SESUAI"
                  ? "Barang sudah sesuai"
                  : alasanDialog.keterangan === "BARANG_TIDAK_ADA"
                    ? "Barang Tidak Ada"
                    : "Barang Tidak Sesuai"}
              </h2>
              <button type="button" className={styles.closeButton} onClick={() => setAlasanDialog(null)}>
                <X size={18} />
              </button>
            </header>
            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                void setKeteranganBarang(alasanDialog.id, alasanDialog.keterangan, alasanDialog.alasan);
              }}
            >
              <label className={styles.reasonField}>
                <span>
                  {alasanDialog.keterangan === "SESUAI"
                    ? "Catatan penggantian (opsional)"
                    : "Alasan / keterangan *"}
                </span>
                <textarea
                  required={alasanDialog.keterangan !== "SESUAI"}
                  autoFocus
                  value={alasanDialog.alasan}
                  onChange={(e) => setAlasanDialog({ ...alasanDialog, alasan: e.target.value })}
                  placeholder={
                    alasanDialog.keterangan === "SESUAI"
                      ? "Contoh: vendor mengganti barang dan jumlah sudah lengkap"
                      : alasanDialog.keterangan === "BARANG_TIDAK_ADA"
                        ? "Contoh: tercantum di surat jalan, tetapi barang tidak ada"
                        : "Contoh: jumlah yang datang kurang"
                  }
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <footer className={styles.footer}>
                <button type="button" className={styles.secondary} onClick={() => setAlasanDialog(null)}>
                  Batal
                </button>
                <button type="submit" className={styles.primary} disabled={keteranganDiproses !== null}>
                  Simpan Keterangan
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
      {fotoBesar && <div className={styles.photoPreviewOverlay} role="dialog" aria-modal="true" aria-label={fotoBesar.alt} onClick={() => setFotoBesar(null)}><div className={styles.photoPreviewModal} onClick={(event) => event.stopPropagation()}><header><strong>{fotoBesar.alt}</strong><button type="button" onClick={() => setFotoBesar(null)} aria-label="Tutup"><X size={19} /></button></header><img src={fotoBesar.src} alt={fotoBesar.alt} /></div></div>}
    </main>
  );
}
