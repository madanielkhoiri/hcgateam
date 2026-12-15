"use client";

import {
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { compressImage } from "@/lib/compress-image";
import { useStoredUser } from "@/lib/use-stored-user";
import { urlUploads } from "@/lib/uploads-url";
import { PaginationBar, hitungTotalHalaman } from "../pagination/pagination-bar";
import styles from "./inventory-crud.module.css";

import { formatTanggal } from "@/lib/format-tanggal";
const UKURAN_HALAMAN_TRANSAKSI = 20;

const ROLE_BOLEH_EDIT_STOK = ["ADMIN", "SUPER_ADMIN", "SECTION_HEAD"];

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:3001/api";

const units = [
  "BATANG",
  "BOTOL",
  "BUAH",
  "CM",
  "DERIJEN",
  "DUS",
  "KARUNG",
  "KG",
  "KOLI",
  "KOTAK",
  "LEMBAR",
  "LITER",
  "LUSI",
  "M2",
  "M3",
  "METER",
  "MM",
  "PAC",
  "PC",
  "RET",
  "RIM",
  "ROLL",
  "SAK",
  "SET",
  "TABUNG",
  "TUBE",
  "UNIT",
];

type Mode =
  | "items"
  | "stocks"
  | "stock-ins"
  | "stock-outs";

const categories = [
  "ATK",
  "HOUSEKEEPING",
  "BAJU",
  "ELEKTRONIK",
  "FURNITURE",
];

type LokasiGudang = "GUDANG_GA" | "GUDANG_ELEKTRIK";

const LOKASI_GUDANG: Record<LokasiGudang, { label: string; warna: string; latar: string }> = {
  GUDANG_GA: { label: "Gudang GA", warna: "#047857", latar: "#dcfce7" },
  GUDANG_ELEKTRIK: { label: "Gudang Elektrik", warna: "#7e22ce", latar: "#f3e8ff" },
};

/** Label lokasi gudang berwarna: hijau = Gudang GA, ungu = Gudang Elektrik. */
function LokasiBadge({ lokasi }: { lokasi?: LokasiGudang | null }) {
  if (!lokasi) return <span style={{ color: "#94a3b8" }}>-</span>;
  const info = LOKASI_GUDANG[lokasi];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        background: info.latar,
        color: info.warna,
        fontSize: 11,
        fontWeight: 800,
        whiteSpace: "nowrap",
      }}
    >
      <i style={{ width: 7, height: 7, borderRadius: 99, background: info.warna }} />
      {info.label}
    </span>
  );
}

type Item = {
  id: number;
  code: string;
  name: string;
  lokasiGudang?: LokasiGudang | null;
  category: "ATK" | "HOUSEKEEPING" | "BAJU" | "ELEKTRONIK" | "FURNITURE" | "BANGUNAN";
  unit: string;
  isActive: boolean;
  photoPath?: string | null;
  stock?: {
    id: number;
    quantity: number;
  } | null;
};

type Stock = {
  id: number;
  itemId: number;
  quantity: number;
  updatedAt: string;
  item: Item;
};

type Transaction = {
  id: number;
  date: string;
  itemId: number;
  category: string;
  quantity: number;
  unit: string;
  taker?: string;
  department?: string | null;
  description?: string | null;
  photoPath?: string | null;
  item: Item;
};

type BatchRow = {
  key: string;
  itemId: string;
  itemSearch: string;
  quantity: string;
  dropdownOpen: boolean;
};

type InventoryScope = "GENERAL" | "MESS" | "ELECTRIC";

type InventoryCrudProps = {
  mode: Mode;
  scope?: InventoryScope;
};

function getToken() {
  return (
    localStorage.getItem("hcga_access_token") ||
    sessionStorage.getItem("hcga_access_token")
  );
}

function categoryLabel(category: string) {
  if (category === "HOUSEKEEPING") {
    return "HOUSEKEEPING";
  }

  if (category === "BAJU") {
    return "BAJU";
  }

  if (category === "ELEKTRONIK") {
    return "ELEKTRONIK";
  }

  if (category === "FURNITURE") {
    return "FURNITURE";
  }

  if (category === "BANGUNAN") {
    return "Bangunan";
  }

  return "ATK";
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(value: string) {
  return formatTanggal(new Date(value), { timeZone: "UTC" });
}

function createBatchRow(): BatchRow {
  return {
    key: `${Date.now()}-${Math.random()}`,
    itemId: "",
    itemSearch: "",
    quantity: "",
    dropdownOpen: false,
  };
}

const PHOTO_FOLDERS = ["inventory-electric", "gudang-checkout"] as const;

type ElectricPhotoThumbnailProps = {
  filename: string;
  onZoom: (url: string) => void;
};

function ElectricPhotoThumbnail({
  filename,
  onZoom,
}: ElectricPhotoThumbnailProps) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [folderIndex, setFolderIndex] = useState(0);

  // Foto Barang Keluar bisa berasal dari dua alur: form Barang Keluar Electric
  // (uploads/inventory-electric) dan alur Gudang "Ambil Barang" (uploads/gudang-checkout).
  // Coba folder pertama; bila tidak ada, otomatis coba folder berikutnya.
  const baseUrl = urlUploads(`${PHOTO_FOLDERS[folderIndex]}/${encodeURIComponent(filename)}`);
  const src = attempt > 0 ? `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}r=${attempt}` : baseUrl;

  if (failed) {
    return (
      <button
        type="button"
        className={styles.photoUnavailable}
        onClick={() => {
          setFailed(false);
          setFolderIndex(0);
          setAttempt((current) => current + 1);
        }}
        title="Klik untuk coba muat ulang"
      >
        Gagal dimuat - coba lagi
      </button>
    );
  }

  return (
    <button
      type="button"
      className={styles.photoThumbnailButton}
      onClick={() => onZoom(src)}
      title="Klik untuk memperbesar foto"
    >
      <img
        src={src}
        alt="Dokumentasi barang keluar Electric"
        className={styles.photoThumbnail}
        onError={() => {
          if (folderIndex < PHOTO_FOLDERS.length - 1) {
            setFolderIndex((current) => current + 1);
          } else {
            setFailed(true);
          }
        }}
      />
    </button>
  );
}

export default function InventoryCrud({
  mode,
  scope = "GENERAL",
}: InventoryCrudProps) {
  const user = useStoredUser();
  const bolehEditStok =
    !!user &&
    (ROLE_BOLEH_EDIT_STOK.includes(user.role) || (scope === "ELECTRIC" && user.role === "ELEKTRIK"));

  const [items, setItems] = useState<Item[]>([]);
  const [stocks, setStocks] = useState<Stock[]>([]);
  const [transactions, setTransactions] = useState<
    Transaction[]
  >([]);

  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [halamanTransaksi, setHalamanTransaksi] = useState(1);
  const [totalTransaksi, setTotalTransaksi] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<
    number | null
  >(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("ATK");
  const [unit, setUnit] = useState("PC");
  const [isActive, setIsActive] = useState(true);
  const [lokasiGudang, setLokasiGudang] = useState<LokasiGudang | "">("");
  const [lokasiFilter, setLokasiFilter] = useState("");
  // Lokasi gudang hanya dipakai Inventory Electric (GA MEP).
  const pakaiLokasi = scope === "ELECTRIC";
  const kategoriTersedia = scope === "GENERAL" ? [...categories, "BANGUNAN"] : categories;

  const [date, setDate] = useState(today());
  const [itemId, setItemId] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const [itemDropdownOpen, setItemDropdownOpen] =
    useState(false);
  const [quantity, setQuantity] = useState("");
  const [taker, setTaker] = useState("");
  const [department, setDepartment] = useState("");
  const [description, setDescription] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(
    null,
  );
  const [existingPhotoPath, setExistingPhotoPath] =
    useState("");
  const [photoInputKey, setPhotoInputKey] = useState(0);
  const [zoomImageUrl, setZoomImageUrl] = useState("");

  const [batchRows, setBatchRows] = useState<BatchRow[]>([
    createBatchRow(),
  ]);

  const availableYears = useMemo(() => {
    const current = new Date().getFullYear();

    return Array.from({ length: 7 }, (_, index) => current - 5 + index);
  }, []);

  const inventoryApiPath = `inventory-area/${scope}`;

  const isElectricStockOut =
    scope === "ELECTRIC" && mode === "stock-outs";

  const config = useMemo(() => {
    if (mode === "items") {
      return {
        title: "Master Barang",
        description:
          "Kelola kode, nama, jenis, satuan, dan status barang.",
        endpoint: "items",
        addLabel: "Tambah Barang",
      };
    }

    if (mode === "stocks") {
      return {
        title: "Stok Barang",
        description:
          "Lihat dan ubah jumlah stok seluruh barang.",
        endpoint: "stocks",
        addLabel: "",
      };
    }

    if (mode === "stock-ins") {
      return {
        title: "Barang Masuk",
        description:
          "Input beberapa barang sekaligus dan stok otomatis bertambah.",
        endpoint: "stock-ins",
        addLabel: "Tambah Barang Masuk",
      };
    }

    return {
      title: "Barang Keluar",
      description:
        "Input beberapa barang sekaligus dan stok otomatis berkurang.",
      endpoint: "stock-outs",
      addLabel: "Tambah Barang Keluar",
    };
  }, [mode]);

  const request = useCallback(
    async (
      endpoint: string,
      options?: RequestInit,
    ) => {
      const response = await fetch(
        `${API_URL}/${inventoryApiPath}/${endpoint}`,
        {
          ...options,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${getToken()}`,
            ...options?.headers,
          },
        },
      );

      const text = await response.text();

      let result: any = {};

      try {
        result = text ? JSON.parse(text) : {};
      } catch {
        result = {
          message: text || "Respons server tidak valid",
        };
      }

      if (!response.ok) {
        const apiMessage = Array.isArray(result.message)
          ? result.message[0]
          : result.message;

        throw new Error(
          apiMessage || "Permintaan gagal diproses",
        );
      }

      return result;
    },
    [inventoryApiPath],
  );

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const itemResult = await request("items");
      setItems(itemResult);

      if (mode === "stocks") {
        setStocks(await request("stocks"));
      }

      if (
        mode === "stock-ins" ||
        mode === "stock-outs"
      ) {
        const params = new URLSearchParams();

        params.set("halaman", String(halamanTransaksi));
        params.set("ukuranHalaman", String(UKURAN_HALAMAN_TRANSAKSI));

        if (searchDebounced.trim()) {
          params.set("cari", searchDebounced.trim());
        }

        if (month) {
          params.set("bulan", month);
        }

        if (year) {
          params.set("tahun", year);
        }

        const result = await request(
          `${config.endpoint}?${params.toString()}`,
        );

        setTransactions(Array.isArray(result?.data) ? result.data : []);
        setTotalTransaksi(
          typeof result?.total === "number" ? result.total : 0,
        );
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Data gagal dimuat",
      );
    } finally {
      setLoading(false);
    }
  }, [
    config.endpoint,
    mode,
    request,
    halamanTransaksi,
    searchDebounced,
    month,
    year,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchDebounced(search), 300);

    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setHalamanTransaksi(1);
  }, [searchDebounced, month, year]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setCategory("ATK");
    setUnit("PC");
    setIsActive(true);
    setLokasiGudang("");
    setDate(today());
    setItemId("");
    setItemSearch("");
    setItemDropdownOpen(false);
    setQuantity("");
    setTaker("");
    setDepartment("");
    setDescription("");
    setPhotoFile(null);
    setExistingPhotoPath("");
    setPhotoInputKey((current) => current + 1);
    setBatchRows([createBatchRow()]);
    setError("");
  }

  function openCreate() {
    resetForm();
    setModalOpen(true);
  }

  function openEditItem(item: Item) {
    resetForm();
    setEditingId(item.id);
    setName(item.name);
    setCategory(item.category);
    setUnit(item.unit);
    setIsActive(item.isActive);
    setLokasiGudang(item.lokasiGudang ?? "");
    setExistingPhotoPath(item.photoPath ?? "");
    setPhotoInputKey((current) => current + 1);
    setModalOpen(true);
  }

  async function ubahLokasiItem(item: Item, lokasi: LokasiGudang) {
    if (item.lokasiGudang === lokasi) return;
    const lama = item.lokasiGudang ?? null;
    setError("");
    setMessage("");
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, lokasiGudang: lokasi } : row)));

    try {
      await request(`items/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ lokasiGudang: lokasi }),
      });
      setMessage(`Lokasi ${item.code} dipindah ke ${LOKASI_GUDANG[lokasi].label}`);
    } catch (caught) {
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, lokasiGudang: lama } : row)));
      setError(caught instanceof Error ? caught.message : "Gagal mengubah lokasi gudang");
    }
  }

  function openEditStock(stock: Stock) {
    resetForm();
    setEditingId(stock.id);
    setItemId(String(stock.itemId));
    setQuantity(String(stock.quantity));
    setModalOpen(true);
  }

  function openEditTransaction(row: Transaction) {
    resetForm();
    setEditingId(row.id);
    setDate(row.date.slice(0, 10));
    setItemId(String(row.itemId));
    setItemSearch(`${row.item.code} - ${row.item.name}`);
    setQuantity(String(row.quantity));
    setTaker(row.taker ?? "");
    setDepartment(row.department ?? "");
    setDescription(row.description ?? "");
    setPhotoFile(null);
    setExistingPhotoPath(row.photoPath ?? "");
    setPhotoInputKey((current) => current + 1);
    setModalOpen(true);
  }

  function addBatchRow() {
    setBatchRows((current) => [
      ...current,
      createBatchRow(),
    ]);
  }

  function removeBatchRow(key: string) {
    setBatchRows((current) => {
      if (current.length === 1) {
        return current;
      }

      return current.filter((row) => row.key !== key);
    });
  }

  function updateBatchRow(
    key: string,
    patch: Partial<BatchRow>,
  ) {
    setBatchRows((current) =>
      current.map((row) =>
        row.key === key ? { ...row, ...patch } : row,
      ),
    );
  }

  function getSelectableItems(row: BatchRow) {
    const keyword = row.itemSearch
      .trim()
      .toLowerCase();

    return items
      .filter((item) => item.isActive)
      .filter((item) => {
        const alreadySelected = batchRows.some(
          (otherRow) =>
            otherRow.key !== row.key &&
            Number(otherRow.itemId) === item.id,
        );

        if (alreadySelected) {
          return false;
        }

        if (!keyword) {
          return true;
        }

        return `${item.code} ${item.name} ${item.category} ${item.unit}`
          .toLowerCase()
          .includes(keyword);
      })
      .slice(0, 20);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();

    try {
      setSaving(true);
      setError("");
      setMessage("");

      if (
        (mode === "stock-ins" ||
          mode === "stock-outs") &&
        editingId === null
      ) {
        const invalidRow = batchRows.find(
          (row) =>
            !row.itemId ||
            !row.quantity ||
            Number(row.quantity) <= 0,
        );

        if (invalidRow) {
          throw new Error(
            "Pilih barang dan isi jumlah pada seluruh baris",
          );
        }

        const duplicateIds = batchRows
          .map((row) => row.itemId)
          .filter(
            (value, index, array) =>
              array.indexOf(value) !== index,
          );

        if (duplicateIds.length > 0) {
          throw new Error(
            "Barang yang sama tidak boleh dipilih dua kali",
          );
        }

        const batchItems = batchRows.map((row) => ({
          itemId: Number(row.itemId),
          quantity: Number(row.quantity),
        }));

        if (isElectricStockOut) {
          if (!taker.trim()) {
            throw new Error("Pengambil wajib diisi");
          }

          if (!description.trim()) {
            throw new Error("Keterangan wajib diisi");
          }

          if (descriptionWordCount > 500) {
            throw new Error(
              "Keterangan maksimal 500 kata",
            );
          }

          if (!photoFile) {
            throw new Error(
              "Foto dokumentasi wajib diunggah",
            );
          }

          const formData = new FormData();

          formData.append("date", date);
          formData.append("taker", taker.trim());
          formData.append(
            "description",
            description.trim(),
          );
          formData.append(
            "items",
            JSON.stringify(batchItems),
          );
          formData.append("photo", photoFile);

          const response = await fetch(
            `${API_URL}/inventory-area/ELECTRIC/stock-outs/batch-upload`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${getToken()}`,
              },
              body: formData,
            },
          );

          const responseText = await response.text();

          let responseResult: any = {};

          try {
            responseResult = responseText
              ? JSON.parse(responseText)
              : {};
          } catch {
            responseResult = {
              message:
                responseText ||
                "Respons server tidak valid",
            };
          }

          if (response.status === 401) {
            localStorage.removeItem(
              "hcga_access_token",
            );
            sessionStorage.removeItem(
              "hcga_access_token",
            );
            localStorage.removeItem("access_token");
            sessionStorage.removeItem("access_token");

            window.location.href = "/login";

            throw new Error(
              "Sesi login berakhir. Silakan login kembali.",
            );
          }

          if (!response.ok) {
            const responseMessage = Array.isArray(
              responseResult.message,
            )
              ? responseResult.message[0]
              : responseResult.message;

            throw new Error(
              responseMessage ||
                "Barang keluar Electric gagal disimpan",
            );
          }
        } else {
          const payload = {
            date,
            items: batchItems,
            ...(mode === "stock-outs"
              ? {
                  taker,
                  department,
                }
              : {}),
          };

          await request(`${config.endpoint}/batch`, {
            method: "POST",
            body: JSON.stringify(payload),
          });
        }

        setModalOpen(false);
        setMessage(
          `${batchRows.length} barang berhasil disimpan`,
        );

        resetForm();
        await loadData();
        return;
      }

      if (
        isElectricStockOut &&
        editingId !== null
      ) {
        if (!itemId) {
          throw new Error("Barang wajib dipilih");
        }

        if (
          !quantity ||
          Number(quantity) <= 0
        ) {
          throw new Error(
            "Jumlah barang wajib lebih dari 0",
          );
        }

        if (!taker.trim()) {
          throw new Error("Pengambil wajib diisi");
        }

        if (!description.trim()) {
          throw new Error("Keterangan wajib diisi");
        }

        if (descriptionWordCount > 500) {
          throw new Error(
            "Keterangan maksimal 500 kata",
          );
        }

        const formData = new FormData();

        formData.append("date", date);
        formData.append("itemId", itemId);
        formData.append("quantity", quantity);
        formData.append("taker", taker.trim());
        formData.append(
          "description",
          description.trim(),
        );

        if (photoFile) {
          formData.append("photo", photoFile);
        }

        const response = await fetch(
          `${API_URL}/inventory-area/ELECTRIC/stock-outs/${editingId}/edit-upload`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${getToken()}`,
            },
            body: formData,
          },
        );

        const responseText = await response.text();

        let responseResult: {
          message?: string | string[];
        } = {};

        try {
          responseResult = responseText
            ? JSON.parse(responseText)
            : {};
        } catch {
          responseResult = {
            message:
              responseText ||
              "Respons server tidak valid",
          };
        }

        if (response.status === 401) {
          localStorage.removeItem(
            "hcga_access_token",
          );
          sessionStorage.removeItem(
            "hcga_access_token",
          );
          localStorage.removeItem("access_token");
          sessionStorage.removeItem("access_token");

          window.location.href = "/login";

          throw new Error(
            "Sesi login berakhir. Silakan login kembali.",
          );
        }

        if (!response.ok) {
          const responseMessage = Array.isArray(
            responseResult.message,
          )
            ? responseResult.message[0]
            : responseResult.message;

          throw new Error(
            responseMessage ||
              "Data Barang Keluar Electric gagal diperbarui",
          );
        }
      } else {
        let endpoint = config.endpoint;
        let payload: Record<string, unknown>;

        if (mode === "items") {
          if (pakaiLokasi && !lokasiGudang) {
            throw new Error("Pilih lokasi gudang: Gudang GA atau Gudang Elektrik");
          }

          payload = {
            name,
            category,
            unit,
            ...(pakaiLokasi ? { lokasiGudang } : {}),
            ...(editingId !== null
              ? { isActive }
              : {}),
          };
        } else if (mode === "stocks") {
          payload = {
            quantity: Number(quantity),
          };
        } else {
          payload = {
            date,
            itemId: Number(itemId),
            quantity: Number(quantity),
            ...(mode === "stock-outs"
              ? {
                  taker,
                  department,
                }
              : {}),
          };
        }

        if (editingId !== null) {
          endpoint = `${endpoint}/${editingId}`;
        }

        const savedItem = await request(endpoint, {
          method:
            editingId === null
              ? "POST"
              : "PATCH",
          body: JSON.stringify(payload),
        });

        if (mode === "items" && photoFile) {
          const targetId = editingId ?? savedItem?.id;

          if (targetId) {
            const photoForm = new FormData();
            photoForm.append("photo", photoFile);

            const photoResponse = await fetch(
              `${API_URL}/${inventoryApiPath}/items/${targetId}/photo`,
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${getToken()}`,
                },
                body: photoForm,
              },
            );

            if (!photoResponse.ok) {
              const photoResult = await photoResponse
                .json()
                .catch(() => ({}));

              throw new Error(
                photoResult.message ||
                  "Foto barang gagal diunggah",
              );
            }
          }
        }
      }

      setModalOpen(false);
      setMessage(
        editingId === null
          ? "Data berhasil ditambahkan"
          : "Data berhasil diperbarui",
      );

      resetForm();
      await loadData();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Data gagal disimpan",
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteData(id: number) {
    const approved = window.confirm(
      "Yakin ingin menghapus data ini?",
    );

    if (!approved) {
      return;
    }

    try {
      setError("");
      setMessage("");

      await request(`${config.endpoint}/${id}`, {
        method: "DELETE",
      });

      setMessage("Data berhasil dihapus");
      await loadData();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Data gagal dihapus",
      );
    }
  }

  const selectedItem = items.find(
    (item) => item.id === Number(itemId),
  );

  const descriptionWordCount = description
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const filteredSingleItems = items
    .filter((item) => item.isActive)
    .filter((item) => {
      const keyword = itemSearch
        .trim()
        .toLowerCase();

      if (!keyword) {
        return true;
      }

      return `${item.code} ${item.name} ${item.category} ${item.unit}`
        .toLowerCase()
        .includes(keyword);
    })
    .slice(0, 20);

  const keyword = search.trim().toLowerCase();

  const filteredItems = items
    .filter((item) =>
      `${item.code} ${item.name} ${item.category} ${item.unit}`
        .toLowerCase()
        .includes(keyword),
    )
    .filter((item) => !categoryFilter || item.category === categoryFilter)
    .filter((item) => !lokasiFilter || item.lokasiGudang === lokasiFilter)
    .filter((item) => {
      if (!statusFilter) {
        return true;
      }

      return statusFilter === "active"
        ? item.isActive
        : !item.isActive;
    });

  const filteredStocks = stocks
    .filter((stock) =>
      `${stock.item.code} ${stock.item.name} ${stock.item.category} ${stock.item.unit}`
        .toLowerCase()
        .includes(keyword),
    )
    .filter(
      (stock) =>
        !categoryFilter || stock.item.category === categoryFilter,
    )
    .filter((stock) => !lokasiFilter || stock.item.lokasiGudang === lokasiFilter);

  const filteredTransactions = transactions;

  function resetFilters() {
    setLokasiFilter("");
    setSearch("");
    setMonth("");
    setYear("");
    setCategoryFilter("");
    setStatusFilter("");
  }

  return (
    <main className={styles.page}>
      <div className={styles.heading}>
        <div>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>

        {mode !== "stocks" && (
          <button
            type="button"
            className={styles.addButton}
            onClick={openCreate}
          >
            <Plus size={18} />
            {config.addLabel}
          </button>
        )}
      </div>

      {message && (
        <div className={styles.successMessage}>
          {message}
        </div>
      )}

      {error && !modalOpen && (
        <div className={styles.errorMessage}>
          {error}
        </div>
      )}

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <div className={styles.search}>
            <Search size={18} />

            <input
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Cari data..."
            />
          </div>

          <div className={styles.filters}>
            {(mode === "stock-ins" ||
              mode === "stock-outs") && (
              <>
                <select
                  className={styles.filterSelect}
                  value={month}
                  onChange={(event) =>
                    setMonth(event.target.value)
                  }
                >
                  <option value="">Semua Bulan</option>
                  {Array.from({ length: 12 }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {new Intl.DateTimeFormat("id-ID", {
                        month: "long",
                      }).format(new Date(2026, index, 1))}
                    </option>
                  ))}
                </select>

                <select
                  className={styles.filterSelect}
                  value={year}
                  onChange={(event) =>
                    setYear(event.target.value)
                  }
                >
                  <option value="">Semua Tahun</option>
                  {availableYears.map((item) => (
                    <option value={item} key={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </>
            )}

            {(mode === "items" || mode === "stocks") && (
              <select
                className={styles.filterSelect}
                value={categoryFilter}
                onChange={(event) =>
                  setCategoryFilter(event.target.value)
                }
              >
                <option value="">Semua Jenis</option>
                {kategoriTersedia.map((item) => (
                  <option value={item} key={item}>
                    {categoryLabel(item)}
                  </option>
                ))}
              </select>
            )}

            {pakaiLokasi && (mode === "items" || mode === "stocks") && (
              <select
                className={styles.filterSelect}
                value={lokasiFilter}
                onChange={(event) => setLokasiFilter(event.target.value)}
                aria-label="Filter lokasi gudang"
              >
                <option value="">Semua Lokasi</option>
                <option value="GUDANG_GA">Gudang GA</option>
                <option value="GUDANG_ELEKTRIK">Gudang Elektrik</option>
              </select>
            )}

            {mode === "items" && (
              <select
                className={styles.filterSelect}
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value)
                }
              >
                <option value="">Semua Status</option>
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </select>
            )}

            <button
              type="button"
              className={styles.resetButton}
              onClick={resetFilters}
            >
              Reset
            </button>
          </div>

          <span className={styles.total}>
            {mode === "items" &&
              `${filteredItems.length} data`}
            {mode === "stocks" &&
              `${filteredStocks.length} data`}
            {(mode === "stock-ins" ||
              mode === "stock-outs") &&
              `${totalTransaksi} data, ditampilkan ${filteredTransactions.length} per halaman`}
          </span>
        </div>

        <div className={styles.tableWrapper}>
          {loading ? (
            <div className={styles.loading}>
              Memuat data...
            </div>
          ) : (
            <table className={styles.table} data-mode={mode}>
              {mode === "items" && (
                <>
                  <thead>
                    <tr>
                      <th>No</th>
                      <th>Kode Barang</th>
                      <th>Nama Barang</th>
                      {pakaiLokasi && <th style={{ width: 190, textAlign: "center" }}>Lokasi</th>}
                      <th>Jenis</th>
                      <th>Satuan</th>
                      <th>Status</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredItems.map(
                      (item, index) => (
                        <tr key={item.id}>
                          <td>{index + 1}</td>
                          <td>
                            <strong>{item.code}</strong>
                          </td>
                          <td>{item.name}</td>
                          {pakaiLokasi && (
                            <td>
                              {(() => {
                                const info = item.lokasiGudang ? LOKASI_GUDANG[item.lokasiGudang] : null;
                                return (
                                  <select
                                    value={item.lokasiGudang ?? ""}
                                    onChange={(event) => void ubahLokasiItem(item, event.target.value as LokasiGudang)}
                                    aria-label={`Lokasi gudang ${item.code}`}
                                    title="Pilih lokasi gudang"
                                    style={{
                                      display: "block",
                                      width: "100%",
                                      maxWidth: 162,
                                      height: 32,
                                      margin: "0 auto",
                                      boxSizing: "border-box",
                                      padding: "0 28px 0 12px",
                                      borderRadius: 999,
                                      border: `1.5px solid ${info ? info.warna : "#cbd5e1"}`,
                                      backgroundColor: info ? info.latar : "#fff",
                                      // Panah kustom berwarna sama dengan teks (appearance bawaan disembunyikan).
                                      backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='${encodeURIComponent(info ? info.warna : "#64748b")}' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
                                      backgroundRepeat: "no-repeat",
                                      backgroundPosition: "right 10px center",
                                      appearance: "none",
                                      WebkitAppearance: "none",
                                      color: info ? info.warna : "#64748b",
                                      fontFamily: "inherit",
                                      fontSize: 11.5,
                                      fontWeight: 800,
                                      textAlign: "left",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                      cursor: "pointer",
                                      outline: "none",
                                    }}
                                  >
                                    {!item.lokasiGudang && <option value="" disabled>Pilih lokasi</option>}
                                    <option value="GUDANG_GA">● Gudang GA</option>
                                    <option value="GUDANG_ELEKTRIK">● Gudang Elektrik</option>
                                  </select>
                                );
                              })()}
                            </td>
                          )}
                          <td>
                            {categoryLabel(
                              item.category,
                            )}
                          </td>
                          <td>{item.unit}</td>
                          <td>
                            <span
                              className={
                                item.isActive
                                  ? styles.active
                                  : styles.inactive
                              }
                            >
                              {item.isActive
                                ? "Aktif"
                                : "Nonaktif"}
                            </span>
                          </td>
                          <td>
                            <div className={styles.actions}>
                              <button
                                type="button"
                                onClick={() =>
                                  openEditItem(item)
                                }
                              >
                                <Pencil size={16} />
                              </button>

                              <button
                                type="button"
                                className={
                                  styles.deleteButton
                                }
                                onClick={() =>
                                  deleteData(item.id)
                                }
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </>
              )}

              {mode === "stocks" && (
                <>
                  <thead>
                    <tr>
                      <th>No</th>
                      <th>Kode Barang</th>
                      <th>Nama Barang</th>
                      {pakaiLokasi && <th style={{ width: 190, textAlign: "center" }}>Lokasi</th>}
                      <th>Jenis</th>
                      <th>Jumlah Stok</th>
                      <th>Satuan</th>
                      <th>Diperbarui</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredStocks.map(
                      (stock, index) => (
                        <tr key={stock.id}>
                          <td>{index + 1}</td>
                          <td>
                            <strong>
                              {stock.item.code}
                            </strong>
                          </td>
                          <td>{stock.item.name}</td>
                          {pakaiLokasi && <td><LokasiBadge lokasi={stock.item.lokasiGudang} /></td>}
                          <td>
                            {categoryLabel(
                              stock.item.category,
                            )}
                          </td>
                          <td>{stock.quantity}</td>
                          <td>{stock.item.unit}</td>
                          <td>
                            {formatDate(
                              stock.updatedAt,
                            )}
                          </td>
                          <td>
                            <div className={styles.actions}>
                              {bolehEditStok ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openEditStock(stock)
                                  }
                                >
                                  <Pencil size={16} />
                                </button>
                              ) : (
                                <span
                                  style={{ color: "#b7c2cf", fontSize: 12 }}
                                  title="Hanya Admin/Section Head yang boleh mengubah stok"
                                >
                                  —
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </>
              )}

              {(mode === "stock-ins" ||
                mode === "stock-outs") && (
                <>
                  <thead>
                    <tr>
                      <th>No</th>
                      <th>Tanggal</th>
                      <th>Kode Barang</th>
                      <th>Nama Barang</th>
                      <th>Jumlah</th>
                      <th>Satuan</th>

                      {mode === "stock-outs" && (
                        <>
                          <th>Pengambil</th>

                          {isElectricStockOut ? (
                            <>
                              <th>Keterangan</th>
                              <th>Foto</th>
                            </>
                          ) : (
                            <th>Departemen</th>
                          )}
                        </>
                      )}

                      <th>Aksi</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredTransactions.map(
                      (row, index) => (
                        <tr key={row.id}>
                          <td>{index + 1}</td>
                          <td>
                            {formatDate(row.date)}
                          </td>
                          <td>
                            <strong>
                              {row.item.code}
                            </strong>
                          </td>
                          <td>
                            {row.item.name}
                            {pakaiLokasi && row.item.lokasiGudang && (
                              <div style={{ marginTop: 4 }}><LokasiBadge lokasi={row.item.lokasiGudang} /></div>
                            )}
                          </td>
                          <td>{row.quantity}</td>
                          <td>{row.unit}</td>

                          {mode === "stock-outs" && (
                            <>
                              <td>{row.taker}</td>

                              {isElectricStockOut ? (
                                <>
                                  <td
                                    className={
                                      styles.descriptionCell
                                    }
                                    title={
                                      row.description ?? ""
                                    }
                                  >
                                    {row.description || "-"}
                                  </td>

                                  <td>
                                    {row.photoPath ? (
                                      <ElectricPhotoThumbnail
                                        filename={
                                          row.photoPath
                                        }
                                        onZoom={
                                          setZoomImageUrl
                                        }
                                      />
                                    ) : (
                                      <span
                                        className={
                                          styles.noPhoto
                                        }
                                      >
                                        Tidak ada
                                      </span>
                                    )}
                                  </td>
                                </>
                              ) : (
                                <td>
                                  {row.department}
                                </td>
                              )}
                            </>
                          )}

                          <td>
                            <div className={styles.actions}>
                              <button
  type="button"
  onClick={() => openEditTransaction(row)}
  aria-label="Edit data"
  title="Edit data"
>
  <Pencil size={16} />
</button>

                              <button
                                type="button"
                                className={
                                  styles.deleteButton
                                }
                                onClick={() =>
                                  deleteData(row.id)
                                }
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </>
              )}
            </table>
          )}
        </div>

        {(mode === "stock-ins" || mode === "stock-outs") && (
          <PaginationBar
            halaman={halamanTransaksi}
            totalHalaman={hitungTotalHalaman(
              totalTransaksi,
              UKURAN_HALAMAN_TRANSAKSI,
            )}
            onGanti={setHalamanTransaksi}
          />
        )}
      </section>

      {modalOpen && (
        <div className={styles.modalOverlay}>
          <section
            className={`${styles.modal} ${
              editingId === null &&
              (mode === "stock-ins" ||
                mode === "stock-outs")
                ? styles.batchModal
                : ""
            }`}
          >
            <div className={styles.modalHeader}>
              <div>
                <h2>
                  {mode === "stocks"
                    ? "Edit Stok Barang"
                    : editingId === null
                      ? config.addLabel
                      : `Edit ${config.title}`}
                </h2>

                <p>
                  Lengkapi data pada formulir berikut.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>

            <form
              className={styles.form}
              onSubmit={submit}
            >
              {error && (
                <div className={styles.errorMessage}>
                  {error}
                </div>
              )}

              {mode === "items" && (
                <>
                  <label className={styles.fullField}>
                    <span>Nama Barang</span>
                    <input
                      value={name}
                      onChange={(event) =>
                        setName(event.target.value)
                      }
                      required
                    />
                  </label>

                  {pakaiLokasi && (
                    <div className={styles.fullField}>
                      <span style={{ color: "#526a86", fontSize: 10, fontWeight: 700 }}>Lokasi Gudang <b style={{ color: "#dc2626" }}>*</b></span>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 6 }}>
                        {(Object.keys(LOKASI_GUDANG) as LokasiGudang[]).map((kunci) => {
                          const info = LOKASI_GUDANG[kunci];
                          const aktif = lokasiGudang === kunci;
                          return (
                            <button
                              key={kunci}
                              type="button"
                              onClick={() => setLokasiGudang(kunci)}
                              aria-pressed={aktif}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                padding: "12px 14px",
                                borderRadius: 12,
                                border: `2px solid ${aktif ? info.warna : "#d9e2ec"}`,
                                background: aktif ? info.latar : "#fff",
                                color: aktif ? info.warna : "#475569",
                                fontWeight: 800,
                                fontSize: 13,
                                cursor: "pointer",
                                fontFamily: "inherit",
                                boxShadow: aktif ? "0 6px 16px rgba(15,23,42,.08)" : "none",
                              }}
                            >
                              <i style={{ width: 12, height: 12, borderRadius: 99, background: info.warna, flexShrink: 0 }} />
                              {info.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <label>
                    <span>Jenis Barang</span>
                    <select
                      value={category}
                      onChange={(event) =>
                        setCategory(
                          event.target.value,
                        )
                      }
                    >
                      <option value="ATK">ATK</option>
                      <option value="HOUSEKEEPING">
                        HOUSEKEEPING
                      </option>
                      <option value="BAJU">
                        BAJU
                      </option>
                      <option value="ELEKTRONIK">
                        ELEKTRONIK
                      </option>
                      <option value="FURNITURE">
                        FURNITURE
                      </option>
                      {scope === "GENERAL" && (
                        <option value="BANGUNAN">BANGUNAN</option>
                      )}
                    </select>
                  </label>

                  <label>
                    <span>Satuan</span>
                    <select
                      value={unit}
                      onChange={(event) =>
                        setUnit(event.target.value)
                      }
                    >
                      {units.map((itemUnit) => (
                        <option
                          key={itemUnit}
                          value={itemUnit}
                        >
                          {itemUnit}
                        </option>
                      ))}
                    </select>
                  </label>

                  {editingId !== null && (
                    <label
                      className={
                        styles.checkboxField
                      }
                    >
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(event) =>
                          setIsActive(
                            event.target.checked,
                          )
                        }
                      />
                      <span>Barang aktif</span>
                    </label>
                  )}

                  <div className={styles.fullField}>
                    <span className={styles.fileFieldTitle}>
                      Foto Barang (opsional)
                    </span>

                    {existingPhotoPath && !photoFile && (
                      <div className={styles.currentPhotoSection}>
                        <span className={styles.currentPhotoLabel}>
                          Foto saat ini
                        </span>
                        <img loading="lazy" decoding="async"
                          src={urlUploads(`items/${existingPhotoPath}`)}
                          alt="Foto barang"
                          style={{
                            width: 72,
                            height: 72,
                            objectFit: "cover",
                            borderRadius: 12,
                          }}
                        />
                      </div>
                    )}

                    {photoFile && (
                      <div className={styles.newPhotoInformation}>
                        Foto baru:
                        <strong>{photoFile.name}</strong>
                      </div>
                    )}

                    <input
                      key={photoInputKey}
                      id="item-photo-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className={styles.hiddenFileInput}
                      onChange={async (event) => {
                        const selectedFile =
                          event.target.files?.[0] ?? null;

                        if (!selectedFile) {
                          setPhotoFile(null);
                          return;
                        }

                        const compressedFile = await compressImage(
                          selectedFile,
                        ).catch(() => selectedFile);

                        if (compressedFile.size > 5 * 1024 * 1024) {
                          setError("Ukuran foto maksimal 5 MB");
                          event.target.value = "";
                          setPhotoFile(null);
                          return;
                        }

                        setError("");
                        setPhotoFile(compressedFile);
                      }}
                    />

                    <div className={styles.customFileField}>
                      <label
                        htmlFor="item-photo-input"
                        className={styles.chooseFileButton}
                      >
                        {existingPhotoPath ? "Ganti Foto" : "Pilih Foto"}
                      </label>

                      <span
                        className={styles.selectedFileName}
                        title={
                          photoFile?.name ??
                          (existingPhotoPath
                            ? "Foto lama tetap digunakan"
                            : "Belum ada foto dipilih")
                        }
                      >
                        {photoFile
                          ? photoFile.name
                          : existingPhotoPath
                            ? "Foto lama tetap digunakan"
                            : "Belum ada foto dipilih"}
                      </span>

                      {photoFile && (
                        <button
                          type="button"
                          className={styles.clearFileButton}
                          onClick={() => {
                            setPhotoFile(null);
                            setPhotoInputKey((current) => current + 1);
                          }}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}

              {mode === "stocks" && (
                <label className={styles.fullField}>
                  <span>Jumlah Stok</span>
                  <input
                    type="number"
                    min="0"
                    value={quantity}
                    onChange={(event) =>
                      setQuantity(event.target.value)
                    }
                    required
                  />
                </label>
              )}

              {(mode === "stock-ins" ||
                mode === "stock-outs") &&
                editingId === null && (
                  <>
                    <label className={styles.fullField}>
                      <span>Tanggal</span>
                      <input
                        type="date"
                        value={date}
                        onChange={(event) =>
                          setDate(event.target.value)
                        }
                        required
                      />
                    </label>

                    <div className={styles.fullField}>
                      <div className={styles.batchHeading}>
                        <div>
                          <strong>Daftar Barang</strong>
                          <span>
                            Satuan otomatis mengikuti
                            Master Barang
                          </span>
                        </div>

                        <button
                          type="button"
                          className={
                            styles.addBatchButton
                          }
                          onClick={addBatchRow}
                        >
                          <Plus size={16} />
                          Tambah Barang
                        </button>
                      </div>

                      <div className={styles.batchRows}>
                        {batchRows.map(
                          (row, rowIndex) => {
                            const selected =
                              items.find(
                                (item) =>
                                  item.id ===
                                  Number(row.itemId),
                              );

                            const selectableItems =
                              getSelectableItems(row);

                            return (
                              <div
                                className={
                                  styles.batchRow
                                }
                                key={row.key}
                              >
                                <div
                                  className={
                                    styles.batchNumber
                                  }
                                >
                                  {rowIndex + 1}
                                </div>

                                <div
                                  className={
                                    styles.batchItemField
                                  }
                                >
                                  <span>Barang</span>

                                  <div
                                    className={
                                      styles.searchableSelect
                                    }
                                    onBlur={() => {
                                      window.setTimeout(
                                        () => {
                                          updateBatchRow(
                                            row.key,
                                            {
                                              dropdownOpen:
                                                false,
                                            },
                                          );
                                        },
                                        150,
                                      );
                                    }}
                                  >
                                    <div
                                      className={
                                        styles.itemSearchInput
                                      }
                                    >
                                      <Search size={16} />

                                      <input
                                        value={
                                          row.itemSearch
                                        }
                                        placeholder="Ketik kode atau nama..."
                                        onFocus={() =>
                                          updateBatchRow(
                                            row.key,
                                            {
                                              dropdownOpen:
                                                true,
                                            },
                                          )
                                        }
                                        onChange={(
                                          event,
                                        ) =>
                                          updateBatchRow(
                                            row.key,
                                            {
                                              itemSearch:
                                                event.target
                                                  .value,
                                              itemId: "",
                                              dropdownOpen:
                                                true,
                                            },
                                          )
                                        }
                                      />

                                      {row.itemSearch && (
                                        <button
                                          type="button"
                                          className={
                                            styles.clearItemButton
                                          }
                                          onMouseDown={(
                                            event,
                                          ) =>
                                            event.preventDefault()
                                          }
                                          onClick={() =>
                                            updateBatchRow(
                                              row.key,
                                              {
                                                itemId: "",
                                                itemSearch:
                                                  "",
                                                dropdownOpen:
                                                  true,
                                              },
                                            )
                                          }
                                        >
                                          <X size={15} />
                                        </button>
                                      )}
                                    </div>

                                    {row.dropdownOpen && (
                                      <div
                                        className={
                                          styles.itemDropdown
                                        }
                                      >
                                        {selectableItems.length >
                                        0 ? (
                                          selectableItems.map(
                                            (item) => (
                                              <button
                                                type="button"
                                                className={
                                                  styles.itemOption
                                                }
                                                key={
                                                  item.id
                                                }
                                                onMouseDown={(
                                                  event,
                                                ) =>
                                                  event.preventDefault()
                                                }
                                                onClick={() =>
                                                  updateBatchRow(
                                                    row.key,
                                                    {
                                                      itemId:
                                                        String(
                                                          item.id,
                                                        ),
                                                      itemSearch: `${item.code} - ${item.name}`,
                                                      dropdownOpen:
                                                        false,
                                                    },
                                                  )
                                                }
                                              >
                                                <div>
                                                  <strong>
                                                    {
                                                      item.code
                                                    }
                                                  </strong>
                                                  <span>
                                                    {
                                                      item.name
                                                    }
                                                  </span>
                                                </div>

                                                <div
                                                  className={
                                                    styles.itemOptionInformation
                                                  }
                                                >
                                                  <span>
                                                    {
                                                      item.unit
                                                    }
                                                  </span>
                                                  <span>
                                                    Stok:{" "}
                                                    {item
                                                      .stock
                                                      ?.quantity ??
                                                      0}
                                                  </span>
                                                </div>
                                              </button>
                                            ),
                                          )
                                        ) : (
                                          <div
                                            className={
                                              styles.itemNotFound
                                            }
                                          >
                                            Barang tidak
                                            ditemukan
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <label
                                  className={
                                    styles.batchQuantity
                                  }
                                >
                                  <span>QTY</span>
                                  <input
                                    type="number"
                                    min="1"
                                    value={row.quantity}
                                    onChange={(event) =>
                                      updateBatchRow(
                                        row.key,
                                        {
                                          quantity:
                                            event.target
                                              .value,
                                        },
                                      )
                                    }
                                    required
                                  />
                                </label>

                                <div
                                  className={
                                    styles.batchUnit
                                  }
                                >
                                  <span>Satuan</span>
                                  <strong>
                                    {selected?.unit ?? "-"}
                                  </strong>
                                </div>

                                <div
                                  className={
                                    styles.batchStock
                                  }
                                >
                                  <span>Stok</span>
                                  <strong>
                                    {selected?.stock
                                      ?.quantity ?? 0}
                                  </strong>
                                </div>

                                <button
                                  type="button"
                                  className={
                                    styles.removeBatchButton
                                  }
                                  onClick={() =>
                                    removeBatchRow(
                                      row.key,
                                    )
                                  }
                                  disabled={
                                    batchRows.length === 1
                                  }
                                >
                                  <Trash2 size={17} />
                                </button>
                              </div>
                            );
                          },
                        )}
                      </div>
                    </div>

                    {mode === "stock-outs" && (
                      <>
                        <label
                          className={
                            isElectricStockOut
                              ? styles.fullField
                              : undefined
                          }
                        >
                          <span>Pengambil</span>
                          <input
                            value={taker}
                            onChange={(event) =>
                              setTaker(
                                event.target.value,
                              )
                            }
                            required
                          />
                        </label>

                        {isElectricStockOut ? (
                          <>
                            <label
                              className={
                                styles.fullField
                              }
                            >
                              <span>Keterangan</span>

                              <textarea
                                value={description}
                                rows={5}
                                placeholder="Tuliskan keterangan penggunaan atau pekerjaan maksimal 500 kata..."
                                onChange={(event) => {
                                  const nextValue =
                                    event.target.value;

                                  const nextWordCount =
                                    nextValue
                                      .trim()
                                      .split(/\s+/)
                                      .filter(Boolean)
                                      .length;

                                  if (
                                    nextWordCount <= 500
                                  ) {
                                    setDescription(
                                      nextValue,
                                    );
                                  }
                                }}
                                required
                              />

                              <small
                                className={
                                  descriptionWordCount >=
                                  480
                                    ? styles.wordCountWarning
                                    : styles.wordCount
                                }
                              >
                                {descriptionWordCount} /
                                500 kata
                              </small>
                            </label>

                            <label
                              className={
                                styles.fullField
                              }
                            >
                              <span>
                                Foto Dokumentasi
                              </span>

                              <input
                                key={photoInputKey}
                                id="electric-create-photo"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className={
                                  styles.hiddenFileInput
                                }
                                onChange={async (event) => {
                                  const selectedFile =
                                    event.target
                                      .files?.[0] ??
                                    null;

                                  if (!selectedFile) {
                                    setPhotoFile(null);
                                    return;
                                  }

                                  const compressedFile =
                                    await compressImage(
                                      selectedFile,
                                    ).catch(
                                      () => selectedFile,
                                    );

                                  if (
                                    compressedFile.size >
                                    5 * 1024 * 1024
                                  ) {
                                    setError(
                                      "Ukuran foto maksimal 5 MB",
                                    );
                                    event.target.value =
                                      "";
                                    setPhotoFile(null);
                                    return;
                                  }

                                  setError("");
                                  setPhotoFile(
                                    compressedFile,
                                  );
                                }}
                                required
                              />

                              <div
                                className={
                                  styles.customFileField
                                }
                              >
                                <label
                                  htmlFor="electric-create-photo"
                                  className={
                                    styles.chooseFileButton
                                  }
                                >
                                  Pilih Foto
                                </label>

                                <span
                                  className={
                                    styles.selectedFileName
                                  }
                                  title={
                                    photoFile?.name ??
                                    "Belum ada foto dipilih"
                                  }
                                >
                                  {photoFile
                                    ? photoFile.name
                                    : "Belum ada foto dipilih"}
                                </span>

                                {photoFile && (
                                  <button
                                    type="button"
                                    className={
                                      styles.clearFileButton
                                    }
                                    onClick={() => {
                                      setPhotoFile(null);
                                      setPhotoInputKey(
                                        (current) =>
                                          current + 1,
                                      );
                                    }}
                                    aria-label="Hapus foto terpilih"
                                  >
                                    <X size={16} />
                                  </button>
                                )}
                              </div>

                              <small
                                className={
                                  styles.fileInformation
                                }
                              >
                                Format JPG, PNG, atau WEBP.
                                Foto otomatis dikompres 75%.
                              </small>
                            </label>
                          </>
                        ) : (
                          <label>
                            <span>Departemen</span>
                            <input
                              value={department}
                              onChange={(event) =>
                                setDepartment(
                                  event.target.value,
                                )
                              }
                              required
                            />
                          </label>
                        )}
                      </>
                    )}
                  </>
                )}

              {(mode === "stock-ins" ||
                mode === "stock-outs") &&
                editingId !== null && (
                  <>
                    <label>
                      <span>Tanggal</span>
                      <input
                        type="date"
                        value={date}
                        onChange={(event) =>
                          setDate(event.target.value)
                        }
                        required
                      />
                    </label>

                    <div className={styles.fullField}>
                      <label>
                        <span>Barang</span>

                        <div
                          className={
                            styles.searchableSelect
                          }
                        >
                          <div
                            className={
                              styles.itemSearchInput
                            }
                          >
                            <Search size={16} />
                            <input
                              value={itemSearch}
                              onFocus={() =>
                                setItemDropdownOpen(true)
                              }
                              onChange={(event) => {
                                setItemSearch(
                                  event.target.value,
                                );
                                setItemId("");
                                setItemDropdownOpen(
                                  true,
                                );
                              }}
                            />
                          </div>

                          {itemDropdownOpen && (
                            <div
                              className={
                                styles.itemDropdown
                              }
                            >
                              {filteredSingleItems.map(
                                (item) => (
                                  <button
                                    type="button"
                                    className={
                                      styles.itemOption
                                    }
                                    key={item.id}
                                    onMouseDown={(
                                      event,
                                    ) =>
                                      event.preventDefault()
                                    }
                                    onClick={() => {
                                      setItemId(
                                        String(item.id),
                                      );
                                      setItemSearch(
                                        `${item.code} - ${item.name}`,
                                      );
                                      setItemDropdownOpen(
                                        false,
                                      );
                                    }}
                                  >
                                    <div>
                                      <strong>
                                        {item.code}
                                      </strong>
                                      <span>
                                        {item.name}
                                      </span>
                                    </div>
                                  </button>
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      </label>
                    </div>

                    <label>
                      <span>Jumlah</span>
                      <input
                        type="number"
                        min="1"
                        value={quantity}
                        onChange={(event) =>
                          setQuantity(
                            event.target.value,
                          )
                        }
                        required
                      />
                    </label>

                    {mode === "stock-outs" && (
  <>
    <label>
      <span>Pengambil</span>
      <input
        value={taker}
        onChange={(event) =>
          setTaker(event.target.value)
        }
        required
      />
    </label>

    {isElectricStockOut ? (
      <>
        <label className={styles.fullField}>
          <span>Keterangan</span>

          <textarea
            value={description}
            rows={5}
            placeholder="Tuliskan keterangan maksimal 500 kata..."
            onChange={(event) => {
              const nextValue = event.target.value;

              const nextWordCount = nextValue
                .trim()
                .split(/\s+/)
                .filter(Boolean).length;

              if (nextWordCount <= 500) {
                setDescription(nextValue);
              }
            }}
            required
          />

          <small
            className={
              descriptionWordCount >= 480
                ? styles.wordCountWarning
                : styles.wordCount
            }
          >
            {descriptionWordCount} / 500 kata
          </small>
        </label>

        <div className={styles.fullField}>
          <span className={styles.fileFieldTitle}>
            Foto Dokumentasi
          </span>

          {existingPhotoPath && !photoFile && (
            <div className={styles.currentPhotoSection}>
              <span className={styles.currentPhotoLabel}>
                Foto saat ini
              </span>

              <ElectricPhotoThumbnail
                filename={existingPhotoPath}
                onZoom={setZoomImageUrl}
              />
            </div>
          )}

          {photoFile && (
            <div className={styles.newPhotoInformation}>
              Foto pengganti:
              <strong>{photoFile.name}</strong>
            </div>
          )}

          <input
            key={photoInputKey}
            id="electric-edit-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className={styles.hiddenFileInput}
            onChange={async (event) => {
              const selectedFile =
                event.target.files?.[0] ?? null;

              if (!selectedFile) {
                setPhotoFile(null);
                return;
              }

              const compressedFile = await compressImage(
                selectedFile,
              ).catch(() => selectedFile);

              if (
                compressedFile.size > 5 * 1024 * 1024
              ) {
                setError(
                  "Ukuran foto maksimal 5 MB",
                );
                event.target.value = "";
                setPhotoFile(null);
                return;
              }

              setError("");
              setPhotoFile(compressedFile);
            }}
          />

          <div className={styles.customFileField}>
            <label
              htmlFor="electric-edit-photo"
              className={styles.chooseFileButton}
            >
              {existingPhotoPath
                ? "Ganti Foto"
                : "Pilih Foto"}
            </label>

            <span
              className={styles.selectedFileName}
              title={
                photoFile?.name ??
                (existingPhotoPath
                  ? "Foto lama tetap digunakan"
                  : "Belum ada foto dipilih")
              }
            >
              {photoFile
                ? photoFile.name
                : existingPhotoPath
                  ? "Foto lama tetap digunakan"
                  : "Belum ada foto dipilih"}
            </span>

            {photoFile && (
              <button
                type="button"
                className={styles.clearFileButton}
                onClick={() => {
                  setPhotoFile(null);
                  setPhotoInputKey(
                    (current) => current + 1,
                  );
                }}
                aria-label="Batalkan foto pengganti"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <small className={styles.fileInformation}>
            JPG, PNG, atau WEBP. Foto otomatis dikompres 75%.
            Tanpa memilih foto baru, foto lama tetap
            digunakan.
          </small>
        </div>
      </>
    ) : (
      <label>
        <span>Departemen</span>
        <input
          value={department}
          onChange={(event) =>
            setDepartment(event.target.value)
          }
          required
        />
      </label>
    )}
  </>
)}
                  </>
                )}

              <div className={styles.formActions}>
                <button
                  type="button"
                  className={styles.cancelButton}
                  onClick={() =>
                    setModalOpen(false)
                  }
                >
                  Batal
                </button>

                <button
                  type="submit"
                  className={styles.saveButton}
                  disabled={saving}
                >
                  {saving
                    ? "Menyimpan..."
                    : editingId === null &&
                        (mode === "stock-ins" ||
                          mode === "stock-outs")
                      ? "Simpan Semua"
                      : "Simpan"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {zoomImageUrl && (
        <div
          className={styles.imageZoomOverlay}
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto dokumentasi"
          onClick={() => setZoomImageUrl("")}
        >
          <div
            className={styles.imageZoomContent}
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <button
              type="button"
              className={styles.imageZoomClose}
              onClick={() => setZoomImageUrl("")}
              aria-label="Tutup foto"
            >
              <X size={22} />
            </button>

            <img loading="lazy" decoding="async"
              src={zoomImageUrl}
              alt="Foto dokumentasi barang keluar Electric"
              className={styles.imageZoomPhoto}
            />
          </div>
        </div>
      )}
    </main>
  );
}
