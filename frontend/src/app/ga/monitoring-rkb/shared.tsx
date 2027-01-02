import { SATUAN_INVENTORY, type BarangRkb, type KeteranganRkb } from "@/lib/monitoring-rkb-api";
import { Camera, Image as ImageIcon } from "lucide-react";
import { useRef, useState } from "react";

export function PhotoSourcePicker({ onSelect, label = "Pilih foto", disabled = false }: { onSelect: (file: File) => void; label?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const select = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onSelect(file);
    event.target.value = "";
    setOpen(false);
  };
  return <span className="rkb-photo-picker">
    <button type="button" className="rkb-photo-trigger" disabled={disabled} onClick={() => setOpen((value) => !value)}>{label}</button>
    {open && <span className="rkb-photo-options" role="group" aria-label="Pilih sumber foto">
      <button type="button" onClick={() => cameraRef.current?.click()}><Camera size={16} /> Ambil foto</button>
      <button type="button" onClick={() => galleryRef.current?.click()}><ImageIcon size={16} /> Pilih dari galeri</button>
    </span>}
    <input ref={cameraRef} type="file" accept="image/*" capture="environment" onChange={select} />
    <input ref={galleryRef} type="file" accept="image/*" onChange={select} />
  </span>;
}
export const kondisi: Record<KeteranganRkb, string> = {
  SESUAI: "Sesuai",
  TIDAK_SESUAI: "Tidak sesuai",
  BARANG_TIDAK_ADA: "Barang tidak ada",
};
export function Stats({ items }: { items: [string, number, string?][] }) {
  return (
    <div className="stats">
      {items.map(([title, value, color]) => (
        <div key={title} className="stat">
          <small>{title}</small>
          <strong className={color}>{value}</strong>
        </div>
      ))}
    </div>
  );
}
export function jumlahKejadian(items: BarangRkb[], kondisiDicari: KeteranganRkb) {
  return items.reduce(
    (total, item) => total + (item.keterangan === kondisiDicari ? 1 : 0) + (item.riwayat ?? []).filter((entry) => entry.kondisi === kondisiDicari).length,
    0,
  );
}
function tanggalWita(value: string | Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Makassar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const p = Object.fromEntries(parts.map((item) => [item.type, item.value]));
  return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
}
export function umurBarangHari(item: BarangRkb, tanggalRkb?: string | Date, sekarang = new Date()) {
  const mulai = tanggalWita(tanggalRkb ?? item.createdAt ?? sekarang);
  const akhir = tanggalWita(item.closedAt ?? sekarang);
  return Math.max(0, Math.floor((akhir - mulai) / 86_400_000));
}
export function Riwayat({ item }: { item: BarangRkb }) {
  if (!item.riwayat?.length) return null;
  return (
    <details className="history">
      <summary>Riwayat ({item.riwayat.length})</summary>
      {item.riwayat
        .slice()
        .reverse()
        .map((entry, i) => (
          <div key={i}>
            <small>
              {entry.tanggal
                ? new Date(entry.tanggal).toLocaleString("id-ID", {
                    timeZone: "Asia/Makassar",
                    dateStyle: "medium",
                    timeStyle: "short",
                  }) + " WITA"
                : "Data awal"}
            </small>
            <b>{entry.kondisi ? kondisi[entry.kondisi] : "Belum diperiksa"}</b>
            {entry.catatan && <div>{entry.catatan}</div>}
          </div>
        ))}
    </details>
  );
}
type Row = BarangRkb & { fotoFile?: File | null };
export function BarangFields({
  b,
  i,
  ubah,
  remove,
  edit = false,
}: {
  b: Row;
  i: number;
  ubah: (i: number, k: keyof Row, v: string | File | null) => void;
  remove?: () => void;
  edit?: boolean;
}) {
  return (
    <div className="item-box">
      {!edit && (
        <div className="item-title">
          <strong>Barang {i + 1}</strong>
          {remove && (
            <button type="button" onClick={remove}>
              Hapus baris
            </button>
          )}
        </div>
      )}
      <div className="form-grid">
        <label>
          Nama barang
          <input required value={b.namaBarang} onChange={(e) => ubah(i, "namaBarang", e.target.value)} />
        </label>
        <label>
          Jumlah
          <input
            required
            type="number"
            step="0.01"
            min="0.01"
            value={b.qty || ""}
            onChange={(e) => ubah(i, "qty", e.target.value)}
          />
        </label>
        <label>
          Satuan
          <select required value={b.satuan} onChange={(e) => ubah(i, "satuan", e.target.value)}>
            {SATUAN_INVENTORY.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
        <label className="wide">
          Spesifikasi / keterangan
          <input value={b.spesifikasi ?? ""} onChange={(e) => ubah(i, "spesifikasi", e.target.value)} />
        </label>
        <label>
          Foto barang
          <span className="upload">
            <span>{b.fotoFile?.name || (b.fotoUrl ? "Ganti foto" : "＋ Pilih foto")}</span>
            <PhotoSourcePicker label={b.fotoUrl ? "Ganti foto" : "Pilih foto"} onSelect={(file) => ubah(i, "fotoFile", file)} />
          </span>
        </label>
        {b.fotoFile && (
          <button type="button" onClick={() => ubah(i, "fotoFile", null)}>
            Batal pilih foto
          </button>
        )}
        {!edit && (
          <>
            <label>
              Kondisi
              <select
                value={b.keterangan ?? ""}
                onChange={(e) => {
                  ubah(i, "keterangan", e.target.value || null);
                  ubah(i, "alasanKondisi", null);
                }}
              >
                <option value="">Pilih kondisi</option>
                {Object.entries(kondisi).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="wide">
              Status RKB
              <select
                value={b.status ?? "WAITING_APPROVAL"}
                onChange={(e) => ubah(i, "status", e.target.value)}
              >
                <option value="WAITING_APPROVAL">Waiting Approval</option>
                <option value="WAITING_SUPPLY">Waiting Supply</option>
                <option value="CLOSE">Close</option>
              </select>
            </label>
          </>
        )}
      </div>
    </div>
  );
}
