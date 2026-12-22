"use client";

import {
  ChangeEvent,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import styles from "./jobs.module.css";
import { compressImages } from "@/lib/compress-image";
import { urlUploads } from "@/lib/uploads-url";
import { PaginationBar, hitungTotalHalaman } from "../pagination/pagination-bar";

import { formatTanggal } from "@/lib/format-tanggal";
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const UKURAN_HALAMAN = 10;

type WorkOrderStatus = "OPEN" | "ON_PROGRESS" | "CLOSE";

type WorkOrderPriority = "P1" | "P2";

type WorkOrderPic = "GA_INFRAS" | "GA_ELECTRIC";

type StatusApprovalWorkOrder =
  | "MENUNGGU_GL"
  | "MENUNGGU_SH"
  | "DISETUJUI"
  | "DITOLAK";

type LoginUser = {
  id: number;
  name: string;
  username: string;
  role: string;
};

type WorkOrder = {
  id: number;
  workOrderNumber: string;
  workOrderName: string;
  department: string;
  position: string | null;
  pic: WorkOrderPic;
  jobType: string;
  userDepartmentName: string;
  description: string;
  location: string | null;
  requestedAt: string;
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  closedAt: string | null;
  closedDurationDays: number | null;
  workDurationDays?: number | null;
  imagePaths: string[];
  statusApproval: StatusApprovalWorkOrder;
  alasanTolakApproval?: string | null;
  handover?: {
    id: number;
    stpNumber: string;
  } | null;
};

type WorkOrderForm = {
  workOrderName: string;
  department: string;
  applicantName: string;
  position: string;
  description: string;
  requestedAt: string;
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  pic: WorkOrderPic;
  workDurationDays: string;
};

/** Urgent = prioritas P1 dan belum Close: baris merah dan selalu di atas. */
function bisaUrgent(row: { priority: WorkOrderPriority; status: WorkOrderStatus }): boolean {
  return row.priority === "P1" && row.status !== "CLOSE";
}

/**
 * Keterlambatan pekerjaan: bila Durasi Pekerjaan (hari, manual) sudah tercapai/terlewati
 * dihitung sejak tanggal WO sampai hari ini (WITA) dan WO belum Close, kembalikan
 * selisih hari (0 = tepat jatuh tempo). Selain itu null.
 */
function hariTerlambat(row: {
  status: WorkOrderStatus;
  requestedAt: string;
  workDurationDays?: number | null;
}): number | null {
  if (row.status === "CLOSE") return null;
  if (row.workDurationDays === null || row.workDurationDays === undefined) return null;

  const mulai = new Date(row.requestedAt.slice(0, 10) + "T00:00:00Z").getTime();
  const wita = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const hariIni = Date.UTC(wita.getUTCFullYear(), wita.getUTCMonth(), wita.getUTCDate());
  if (Number.isNaN(mulai)) return null;

  const berjalan = Math.max(0, Math.floor((hariIni - mulai) / 86400000));
  return berjalan >= row.workDurationDays ? berjalan - row.workDurationDays : null;
}

/**
 * Durasi WO dalam hari (tanggal WO masuk -> hari ini WITA; bila Close pakai durasi
 * tersimpan sampai tanggal Close, beku). `terlambat` = hari melewati target
 * Durasi Pekerjaan yang diinput (null bila tanpa target / belum lewat).
 * Contoh: target 3 hari, Close di hari ke-8 -> hari 8, terlambat 5.
 */
function durasiWo(row: {
  status: WorkOrderStatus;
  requestedAt: string;
  closedDurationDays: number | null;
  workDurationDays?: number | null;
}): { hari: number; terlambat: number | null } {
  let hari: number;
  if (row.status === "CLOSE") {
    hari = Math.max(1, row.closedDurationDays ?? 0);
  } else {
    const mulai = new Date(row.requestedAt.slice(0, 10) + "T00:00:00Z").getTime();
    const wita = new Date(Date.now() + 8 * 60 * 60 * 1000);
    const hariIni = Date.UTC(wita.getUTCFullYear(), wita.getUTCMonth(), wita.getUTCDate());
    hari = Number.isNaN(mulai) ? row.closedDurationDays ?? 0 : Math.max(0, Math.floor((hariIni - mulai) / 86400000));
  }
  const target = row.workDurationDays;
  const terlambat = target === null || target === undefined || hari <= target ? null : hari - target;
  return { hari, terlambat };
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function initialForm(): WorkOrderForm {
  return {
    workOrderName: "",
    department: "",
    applicantName: "",
    position: "",
    description: "",
    requestedAt: today(),
    status: "OPEN",
    priority: "P2",
    pic: "GA_INFRAS",
    workDurationDays: "",
  };
}

function getToken(): string {
  return (
    localStorage.getItem("hcga_access_token") ??
    sessionStorage.getItem("hcga_access_token") ??
    localStorage.getItem("access_token") ??
    sessionStorage.getItem("access_token") ??
    ""
  );
}

function getCurrentUser(): LoginUser | null {
  const raw =
    localStorage.getItem("hcga_user") || sessionStorage.getItem("hcga_user");

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as LoginUser;
  } catch {
    return null;
  }
}

function approvalLabel(status: StatusApprovalWorkOrder): string {
  if (status === "MENUNGGU_GL") return "Menunggu Approval GL";
  if (status === "MENUNGGU_SH") return "Menunggu Approval SH";
  if (status === "DISETUJUI") return "Disetujui";
  return "Ditolak";
}

function bisaMenyetujuiTahap(row: WorkOrder, user: LoginUser | null): boolean {
  if (!user) return false;
  if (row.statusApproval === "DISETUJUI" || row.statusApproval === "DITOLAK") return false;
  if (user.role === "ADMIN" || user.role === "SUPER_ADMIN") return true;
  if (row.statusApproval === "MENUNGGU_GL") return user.role === "GRUP_LEADER" || user.role === "GRUP_LEADER_GA";
  if (row.statusApproval === "MENUNGGU_SH") return user.role === "SECTION_HEAD";
  return false;
}

function formatDate(value: string | null): string {
  if (!value) {
    return "-";
  }

  return formatTanggal(new Date(value));
}

function statusLabel(status: WorkOrderStatus): string {
  if (status === "ON_PROGRESS") {
    return "On Progress";
  }

  if (status === "CLOSE") {
    return "Close";
  }

  return "Open";
}

function photoUrl(filename: string): string {
  const cleanFilename =
    filename.replace(/\\/g, "/").split("/").pop() ?? filename;

  return urlUploads(`work-orders/${encodeURIComponent(cleanFilename)}`);
}

export default function WorkOrdersPage() {
  const [rows, setRows] = useState<WorkOrder[]>([]);
  const [form, setForm] = useState<WorkOrderForm>(initialForm());

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingApprovalStatus, setEditingApprovalStatus] =
    useState<StatusApprovalWorkOrder>("DISETUJUI");

  const [existingImages, setExistingImages] = useState<string[]>([]);

  const [newFiles, setNewFiles] = useState<File[]>([]);

  const [previewUrls, setPreviewUrls] = useState<string[]>([]);

  const [zoomImage, setZoomImage] = useState<string | null>(null);

  const [stpPhotoPrompt, setStpPhotoPrompt] = useState<{
    id: number;
    stpNumber: string;
  } | null>(null);
  const [stpPhotoFiles, setStpPhotoFiles] = useState<File[]>([]);
  const [stpPhotoBusy, setStpPhotoBusy] = useState(false);
  const [stpPhotoError, setStpPhotoError] = useState("");

  const [modalOpen, setModalOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [picFilter, setPicFilter] = useState("");
  const [halaman, setHalaman] = useState(1);
  const [totalRows, setTotalRows] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [message, setMessage] = useState("");
  const [user, setUser] = useState<LoginUser | null>(null);
  // Admin Dept: departemen akun (WO otomatis ke departemen ini, tidak bisa diganti).
  const [departemenTerkunci, setDepartemenTerkunci] = useState<string | null>(null);

  const request = useCallback(
    async (endpoint: string, options: RequestInit = {}) => {
      const response = await fetch(`${API_URL}/${endpoint}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${getToken()}`,
          ...(options.headers ?? {}),
        },
      });

      const text = await response.text();

      let result: any = {};

      try {
        result = text ? JSON.parse(text) : {};
      } catch {
        result = {
          message: text || "Respons server tidak valid",
        };
      }

      if (response.status === 401) {
        localStorage.removeItem("hcga_access_token");
        sessionStorage.removeItem("hcga_access_token");
        localStorage.removeItem("access_token");
        sessionStorage.removeItem("access_token");

        window.location.href = "/login";

        throw new Error("Sesi login berakhir. Silakan login kembali.");
      }

      if (!response.ok) {
        const responseMessage = Array.isArray(result.message)
          ? result.message[0]
          : result.message;

        throw new Error(responseMessage || "Permintaan gagal diproses");
      }

      return result;
    },
    [],
  );

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const parameter = new URLSearchParams({
        halaman: String(halaman),
        ukuranHalaman: String(UKURAN_HALAMAN),
      });

      if (searchDebounced) parameter.set("cari", searchDebounced);
      if (month) parameter.set("bulan", month);
      if (year) parameter.set("tahun", year);
      if (statusFilter) parameter.set("status", statusFilter);
      if (priorityFilter) parameter.set("priority", priorityFilter);
      if (picFilter) parameter.set("pic", picFilter);

      const result = await request(`work-orders?${parameter.toString()}`);

      setRows(Array.isArray(result?.data) ? result.data : []);
      setTotalRows(typeof result?.total === "number" ? result.total : 0);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Data Work Order gagal dimuat",
      );
    } finally {
      setLoading(false);
    }
  }, [request, searchDebounced, month, year, statusFilter, priorityFilter, picFilter, halaman]);

  useEffect(() => {
    setUser(getCurrentUser());
  }, []);

  useEffect(() => {
    if (user?.role !== "ADMIN_DEPT") return;
    request("work-orders/lingkup")
      .then((hasil: { departemen?: string | null }) => setDepartemenTerkunci(hasil?.departemen ?? null))
      .catch(() => setDepartemenTerkunci(null));
  }, [user, request]);

  // Debounce pencarian teks supaya tidak fetch tiap ketikan huruf.
  useEffect(() => {
    const timer = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  // Balik ke halaman 1 tiap kali pencarian/filter berubah.
  useEffect(() => {
    setHalaman(1);
  }, [searchDebounced, month, year, statusFilter, priorityFilter, picFilter]);

  useEffect(() => {
    const urls = newFiles.map((file) => URL.createObjectURL(file));

    setPreviewUrls(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [newFiles]);

  const availableYears = useMemo(() => {
    const current = new Date().getFullYear();

    return Array.from({ length: 7 }, (_, index) => current - 5 + index);
  }, []);

  function resetFilters() {
    setSearch("");
    setMonth("");
    setYear("");
    setStatusFilter("");
    setPriorityFilter("");
    setPicFilter("");
  }

  function resetModalState() {
    setForm(initialForm());
    setEditingId(null);
    setEditingApprovalStatus("DISETUJUI");
    setExistingImages([]);
    setNewFiles([]);
    setError("");
  }

  function closeModal() {
    setModalOpen(false);
    resetModalState();
  }

  function openCreate() {
    resetModalState();
    if (departemenTerkunci) setForm((current) => ({ ...current, department: departemenTerkunci }));
    setMessage("");
    setModalOpen(true);
  }
  async function updateQuickField(
    row: WorkOrder,
    field: "pic" | "status" | "priority",
    value: string,
  ) {
    setError("");
    setSuccess("");

    const previousValue = row[field];

    setRows((currentRows) =>
      currentRows.map((currentRow) =>
        currentRow.id === row.id
          ? {
              ...currentRow,
              [field]: value,
            }
          : currentRow,
      ),
    );

    try {
      const response = await fetch(`${API_URL}/work-orders/${row.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({
          [field]: value,
        }),
      });

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));

        const responseMessage = Array.isArray(result.message)
          ? result.message[0]
          : result.message;

        throw new Error(responseMessage || "Work Order gagal diperbarui");
      }

      const updatedRow = (await response.json().catch(() => null)) as WorkOrder | null;

      const fieldLabel =
        field === "pic" ? "PIC" : field === "status" ? "Status" : "Prioritas";

      // WO urgent (P1 yang belum Close) naik ke baris teratas (urutan stabil).
      if (field === "priority" || field === "status") {
        setRows((currentRows) =>
          [...currentRows].sort((a, b) => {
            const urgentA = bisaUrgent(a);
            const urgentB = bisaUrgent(b);
            return urgentA === urgentB ? 0 : urgentA ? -1 : 1;
          }),
        );
      }

      setSuccess(`${fieldLabel} berhasil diperbarui`);

      if (
        field === "status" &&
        value === "CLOSE" &&
        previousValue !== "CLOSE" &&
        updatedRow?.handover?.id
      ) {
        setStpPhotoFiles([]);
        setStpPhotoError("");
        setStpPhotoPrompt({
          id: updatedRow.handover.id,
          stpNumber: updatedRow.handover.stpNumber,
        });
      }
    } catch (updateError) {
      setRows((currentRows) =>
        currentRows.map((currentRow) =>
          currentRow.id === row.id
            ? {
                ...currentRow,
                [field]: previousValue,
              }
            : currentRow,
        ),
      );

      setError(
        updateError instanceof Error
          ? updateError.message
          : "Work Order gagal diperbarui",
      );
    }
  }

  function openEdit(row: WorkOrder) {
    setEditingId(row.id);
    setEditingApprovalStatus(row.statusApproval === "DITOLAK" ? "DISETUJUI" : row.statusApproval);

    setForm({
      workOrderName: row.workOrderName,
      department: row.department,
      applicantName: row.userDepartmentName ?? "",
      position: row.position ?? "",
      description: row.description,
      requestedAt: row.requestedAt.slice(0, 10),
      status: row.status,
      priority: row.priority,
      pic: row.pic,
      workDurationDays:
        row.workDurationDays === null || row.workDurationDays === undefined
          ? ""
          : String(row.workDurationDays),
    });

    setExistingImages(row.imagePaths ?? []);
    setNewFiles([]);
    setError("");
    setMessage("");
    setModalOpen(true);
  }

  async function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(event.target.files ?? []);

    event.target.value = "";

    if (selectedFiles.length === 0) {
      return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    const imageFiles = selectedFiles.filter((file) =>
      allowedTypes.includes(file.type),
    );

    if (imageFiles.length !== selectedFiles.length) {
      setError("Foto hanya boleh berformat JPG, PNG, atau WEBP");
    } else {
      setError("");
    }

    if (imageFiles.length === 0) {
      return;
    }

    setCompressing(true);

    try {
      const compressedFiles = await compressImages(imageFiles);

      setNewFiles((current) => [...current, ...compressedFiles]);
    } catch (compressionError) {
      setError(
        compressionError instanceof Error
          ? compressionError.message
          : "Foto gagal dikompres",
      );
    } finally {
      setCompressing(false);
    }
  }

  function removeNewFile(index: number) {
    setNewFiles((current) =>
      current.filter((_file, fileIndex) => fileIndex !== index),
    );
  }

  async function removeExistingImage(filename: string) {
    if (editingId === null) {
      return;
    }

    const confirmed = window.confirm("Hapus foto ini dari Work Order?");

    if (!confirmed) {
      return;
    }

    setError("");

    try {
      await request(
        `work-orders/${editingId}/images/${encodeURIComponent(filename)}`,
        {
          method: "DELETE",
        },
      );

      setExistingImages((current) =>
        current.filter((image) => image !== filename),
      );

      setMessage("Foto berhasil dihapus");
      await loadRows();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Foto gagal dihapus",
      );
    }
  }

  async function uploadImages(workOrderId: number) {
    if (newFiles.length === 0) {
      return;
    }

    const formData = new FormData();

    newFiles.forEach((file) => {
      formData.append("images", file);
    });

    await request(`work-orders/${workOrderId}/images`, {
      method: "POST",
      body: formData,
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const previousStatus = editingId === null
        ? null
        : rows.find((row) => row.id === editingId)?.status ?? null;
      const justClosed = form.status === "CLOSE" && previousStatus !== "CLOSE";
      const payload = {
        workOrderName: form.workOrderName.trim(),
        department: form.department.trim(),
        position: form.position.trim() || undefined,
        pic: form.pic,

        jobType: "PERMINTAAN PEKERJAAN",

        userDepartmentName: form.applicantName.trim() || form.department.trim(),

        description: form.description.trim(),

        location: undefined,
        requestedAt: form.requestedAt,
        status: form.status,
        ...(bolehDihapus() ? { statusApproval: editingApprovalStatus } : {}),
        priority: form.priority,
        // Durasi pekerjaan (hari) diinput manual; kosong saat edit = hapus nilai.
        workDurationDays:
          form.workDurationDays.trim() === ""
            ? editingId === null
              ? undefined
              : null
            : Number(form.workDurationDays),
      };

      const result = await request(
        editingId === null ? "work-orders" : `work-orders/${editingId}`,
        {
          method: editingId === null ? "POST" : "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      const workOrderId = editingId ?? Number(result.id);

      if (!Number.isInteger(workOrderId) || workOrderId <= 0) {
        throw new Error("ID Work Order tidak ditemukan setelah penyimpanan");
      }

      await uploadImages(workOrderId);

      const handover = result.handover as WorkOrder["handover"] | undefined;

      closeModal();

      setMessage(
        editingId === null
          ? "Work Order dan foto berhasil ditambahkan"
          : "Work Order berhasil diperbarui",
      );

      await loadRows();
      if (justClosed && handover?.id) {
        setStpPhotoFiles([]);
        setStpPhotoError("");
        setStpPhotoPrompt({ id: handover.id, stpNumber: handover.stpNumber });
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Work Order gagal disimpan",
      );
    } finally {
      setSaving(false);
    }
  }

  async function selectStpPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setStpPhotoBusy(true);
    setStpPhotoError("");
    try {
      const compressed = await compressImages(files);
      setStpPhotoFiles((current) => [...current, ...compressed]);
    } catch (selectionError) {
      setStpPhotoError(
        selectionError instanceof Error
          ? selectionError.message
          : "Foto STP gagal diproses",
      );
    } finally {
      setStpPhotoBusy(false);
    }
  }

  async function uploadStpPhotos() {
    if (!stpPhotoPrompt || stpPhotoFiles.length === 0) return;
    setStpPhotoBusy(true);
    setStpPhotoError("");
    try {
      const formData = new FormData();
      stpPhotoFiles.forEach((file) => formData.append("images", file));
      const response = await fetch(
        `${API_URL}/handovers/${stpPhotoPrompt.id}/images`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${getToken()}` },
          body: formData,
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          Array.isArray(result.message)
            ? result.message[0]
            : result.message || "Foto STP gagal diunggah",
        );
      }
      setStpPhotoPrompt(null);
      setStpPhotoFiles([]);
      setSuccess("Foto dokumentasi berhasil ditambahkan ke STP");
      await loadRows();
    } catch (uploadError) {
      setStpPhotoError(
        uploadError instanceof Error
          ? uploadError.message
          : "Foto STP gagal diunggah",
      );
    } finally {
      setStpPhotoBusy(false);
    }
  }

  async function openPdf(row: WorkOrder) {
    setError("");

    try {
      const response = await fetch(`${API_URL}/work-orders/${row.id}/pdf`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${getToken()}`,
        },
      });

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));

        const responseMessage = Array.isArray(result.message)
          ? result.message[0]
          : result.message;

        throw new Error(responseMessage || "PDF Work Order gagal dibuat");
      }

      const blob = await response.blob();

      const pdfBlob = new Blob([blob], {
        type: "application/pdf",
      });

      const pdfUrl = URL.createObjectURL(pdfBlob);

      const link = document.createElement("a");
      link.href = pdfUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.style.display = "none";

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(pdfUrl);
      }, 120000);
    } catch (pdfError) {
      setError(
        pdfError instanceof Error
          ? pdfError.message
          : "PDF Work Order gagal dibuka",
      );
    }
  }
  async function setujuiWorkOrder(row: WorkOrder) {
    const confirmed = window.confirm(
      `Setujui Work Order ${row.workOrderNumber} pada tahap ${approvalLabel(row.statusApproval)}?`,
    );

    if (!confirmed) {
      return;
    }

    setError("");
    setMessage("");

    try {
      await request(`work-orders/${row.id}/setujui`, {
        method: "PATCH",
      });

      setMessage("Work Order berhasil disetujui");
      await loadRows();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Approval Work Order gagal",
      );
    }
  }

  async function tolakWorkOrder(row: WorkOrder) {
    const alasan = window.prompt("Masukkan alasan penolakan:");

    if (!alasan?.trim()) {
      return;
    }

    setError("");
    setMessage("");

    try {
      await request(`work-orders/${row.id}/tolak`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ alasan }),
      });

      setMessage("Work Order ditolak");
      await loadRows();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Penolakan Work Order gagal",
      );
    }
  }

  // Hanya Admin / Admin HC yang boleh menghapus Work Order (selaras dengan backend).
  function bolehDihapus() {
    return user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";
  }

  async function remove(row: WorkOrder) {
    if (!bolehDihapus()) {
      setError("Hanya Admin yang dapat menghapus Work Order");
      return;
    }

    const peringatanTambahan =
      row.statusApproval === "DISETUJUI" || row.handover
        ? "\n\nPERHATIAN: WO ini sudah disetujui" +
          (row.handover ? " dan sudah memiliki Serah Terima (ikut terhapus)" : "") +
          "."
        : "";

    const confirmed = window.confirm(
      `Yakin ingin menghapus Work Order ${row.workOrderNumber}? Data yang dihapus tidak bisa dikembalikan.${peringatanTambahan}`,
    );

    if (!confirmed) {
      return;
    }

    setError("");
    setMessage("");

    try {
      await request(`work-orders/${row.id}`, {
        method: "DELETE",
      });

      setMessage("Work Order berhasil dihapus");

      await loadRows();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Work Order gagal dihapus",
      );
    }
  }

  return (
    <section className={styles.page}>
      <div className={styles.pageHeader}>
        <div>
          <h1>Work Order</h1>
          <p>
            Kelola permintaan pekerjaan, foto dokumentasi, status, prioritas,
            dan PIC.
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          onClick={openCreate}
        >
          + Tambah Work Order
        </button>
      </div>

      {error && !modalOpen && <div className={styles.errorAlert}>{error}</div>}

      {message && <div className={styles.successAlert}>{message}</div>}

      <div className={styles.tableCard}>
        <div className={styles.tableToolbar}>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nomor WO, nama WO, departemen..."
          />

          <div className={styles.tableFilters}>
            <select
              value={month}
              onChange={(event) => setMonth(event.target.value)}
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
              value={year}
              onChange={(event) => setYear(event.target.value)}
            >
              <option value="">Semua Tahun</option>
              {availableYears.map((item) => (
                <option value={item} key={item}>
                  {item}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">Semua Status</option>
              <option value="OPEN">Open</option>
              <option value="ON_PROGRESS">On Progress</option>
              <option value="CLOSE">Close</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(event) => setPriorityFilter(event.target.value)}
            >
              <option value="">Semua Prioritas</option>
              <option value="P1">P1 - Urgent</option>
              <option value="P2">P2 - Tidak Urgent</option>
            </select>

            <select
              value={picFilter}
              onChange={(event) => setPicFilter(event.target.value)}
              aria-label="Filter PIC"
            >
              <option value="">Semua PIC</option>
              <option value="GA_INFRAS">GA Infras</option>
              <option value="GA_ELECTRIC">GA Electric</option>
            </select>

            <button
              type="button"
              className={styles.resetFilterButton}
              onClick={resetFilters}
            >
              Reset
            </button>
          </div>

          <span>{totalRows} data, ditampilkan {rows.length} per halaman</span>
        </div>

        <div className={styles.tableScroll}>
          <table className={`${styles.table} ${styles.workOrderTable}`}>
            <thead>
              <tr>
                <th>No</th>
                <th>Tanggal</th>
                <th>No WO</th>
                <th>Nama WO</th>
                <th>Departemen</th>
                <th>Keterangan</th>
                <th>Gambar</th>
                <th>Durasi</th>
                <th>Durasi Pekerjaan</th>
                <th>Status</th>
                <th>Prioritas</th>
                <th>PIC</th>
                <th>Aksi</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={13}>
                    <div className={styles.emptyState}>Memuat data...</div>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={13}>
                    <div className={styles.emptyState}>
                      Data Work Order belum ada.
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => (
                  <tr
                    key={row.id}
                    className={
                      bisaUrgent(row)
                        ? styles.rowUrgent
                        : hariTerlambat(row) !== null
                          ? styles.rowOverdue
                          : undefined
                    }
                  >
                    <td>{index + 1}</td>

                    <td>{formatDate(row.requestedAt)}</td>

                    <td className={styles.codeCell}>{row.workOrderNumber}</td>

                    <td className={styles.centerTextCell}>
                      {row.workOrderName}
                    </td>

                    <td>{row.department}</td>

                    <td className={styles.centerTextCell}>{row.description}</td>

                    <td>
                      {row.imagePaths?.length ? (
                        <div className={styles.tablePhotos}>
                          {row.imagePaths.slice(0, 3).map((image) => (
                            <button
                              type="button"
                              key={image}
                              className={styles.thumbnailButton}
                              onClick={() => setZoomImage(photoUrl(image))}
                            >
                              <img loading="lazy" decoding="async" src={photoUrl(image)} alt="Dokumentasi WO" />
                            </button>
                          ))}

                          {row.imagePaths.length > 3 && (
                            <span className={styles.morePhotos}>
                              +{row.imagePaths.length - 3}
                            </span>
                          )}
                        </div>
                      ) : (
                        "-"
                      )}
                    </td>

                    <td>
                      {(() => {
                        const durasi = durasiWo(row);
                        return <>
                          {durasi.hari} hari
                          {durasi.terlambat !== null && (
                            <span className={styles.overdueNote}>Terlambat {durasi.terlambat} hari</span>
                          )}
                        </>;
                      })()}
                    </td>

                    <td className={styles.centerCell}>
                      {row.workDurationDays === null || row.workDurationDays === undefined
                        ? "-"
                        : `${row.workDurationDays} hari`}
                      {/* Keterlambatan ditampilkan di kolom Durasi; di sini cukup penanda jatuh tempo. */}
                      {hariTerlambat(row) === 0 && (
                        <span className={styles.overdueNote}>Jatuh tempo hari ini</span>
                      )}
                    </td>

                    <td className={styles.centerCell}>
                      <select
                        className={`${styles.tableSelect} ${
                          row.status === "CLOSE"
                            ? styles.selectClose
                            : row.status === "ON_PROGRESS"
                              ? styles.selectProgress
                              : styles.selectOpen
                        }`}
                        value={row.status}
                        onChange={(event) =>
                          void updateQuickField(
                            row,
                            "status",
                            event.target.value,
                          )
                        }
                        aria-label={`Ubah status ${row.workOrderNumber}`}
                      >
                        <option value="OPEN">Open</option>
                        <option
                          value="ON_PROGRESS"
                          disabled={row.statusApproval !== "DISETUJUI" && !bolehDihapus()}
                        >
                          On Progress
                        </option>
                        <option
                          value="CLOSE"
                          disabled={row.statusApproval !== "DISETUJUI" && !bolehDihapus()}
                        >
                          Close
                        </option>
                      </select>
                      {row.statusApproval !== "DISETUJUI" && (
                        <div
                          className={styles.approvalHint}
                          title={
                            row.statusApproval === "DITOLAK" && row.alasanTolakApproval
                              ? `Alasan: ${row.alasanTolakApproval}`
                              : undefined
                          }
                        >
                          {approvalLabel(row.statusApproval)}
                        </div>
                      )}
                      {bisaMenyetujuiTahap(row, user) && (
                        <div className={styles.approvalActions}>
                          <button
                            type="button"
                            className={styles.approveButton}
                            onClick={() => void setujuiWorkOrder(row)}
                          >
                            Setujui
                          </button>
                          <button
                            type="button"
                            className={styles.rejectButton}
                            onClick={() => void tolakWorkOrder(row)}
                          >
                            Tolak
                          </button>
                        </div>
                      )}
                    </td>

                    <td className={styles.centerCell}>
                      <select
                        className={`${styles.tableSelect} ${
                          row.priority === "P1"
                            ? styles.selectPriorityUrgent
                            : styles.selectPriorityNormal
                        }`}
                        value={row.priority}
                        onChange={(event) =>
                          void updateQuickField(
                            row,
                            "priority",
                            event.target.value,
                          )
                        }
                        aria-label={`Ubah prioritas ${row.workOrderNumber}`}
                      >
                        <option value="P1">P1 - Urgent</option>
                        <option value="P2">P2 - Tidak Urgent</option>
                      </select>
                    </td>

                    <td className={styles.centerCell}>
                      <select
                        className={`${styles.tableSelect} ${row.pic === "GA_ELECTRIC" ? styles.selectPicElectric : styles.selectPicInfras}`}
                        value={row.pic}
                        onChange={(event) =>
                          void updateQuickField(row, "pic", event.target.value)
                        }
                        aria-label={`Ubah PIC ${row.workOrderNumber}`}
                      >
                        <option value="GA_INFRAS">GA Infras</option>
                        <option value="GA_ELECTRIC">GA Electric</option>
                      </select>
                    </td>

                    <td>
                      <div className={styles.actionButtons}>
                        <button
                          type="button"
                          className={styles.pdfButton}
                          onClick={() => void openPdf(row)}
                        >
                          PDF
                        </button>

                        <button
                          type="button"
                          className={styles.editButton}
                          onClick={() => openEdit(row)}
                        >
                          Edit
                        </button>

                        {bolehDihapus() ? (
                          <button
                            type="button"
                            className={styles.deleteButton}
                            onClick={() => void remove(row)}
                          >
                            Hapus
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          halaman={halaman}
          totalHalaman={hitungTotalHalaman(totalRows, UKURAN_HALAMAN)}
          onGanti={setHalaman}
        />
      </div>

      {modalOpen && (
        <div className={styles.modalBackdrop}>
          <form
            className={`${styles.modal} ${styles.workOrderModal}`}
            onSubmit={submit}
          >
            <div className={styles.modalHeader}>
              <div>
                <h2>
                  {editingId === null ? "Tambah Work Order" : "Edit Work Order"}
                </h2>

                <p>Nomor Work Order dibuat otomatis.</p>
              </div>

              <button
                type="button"
                className={styles.closeButton}
                onClick={closeModal}
              >
                &times;
              </button>
            </div>

            <div className={styles.modalBody}>
              {error && <div className={styles.errorAlert}>{error}</div>}

              <div className={styles.formGrid}>
                <label>
                  <span>Tanggal</span>
                  <input
                    type="date"
                    value={form.requestedAt}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        requestedAt: event.target.value,
                      }))
                    }
                    required
                  />
                </label>

                <label>
                  <span>Departemen</span>
                  <input
                    value={departemenTerkunci ?? form.department}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        department: event.target.value,
                      }))
                    }
                    placeholder="Contoh: PRODUKSI"
                    readOnly={Boolean(departemenTerkunci)}
                    title={departemenTerkunci ? "Otomatis sesuai departemen akun Anda" : undefined}
                    style={departemenTerkunci ? { background: "#f1f5f9", cursor: "not-allowed" } : undefined}
                    required
                  />
                </label>

                <label className={styles.fullField}>
                  <span>Nama WO</span>
                  <input
                    value={form.workOrderName}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        workOrderName: event.target.value,
                      }))
                    }
                    placeholder="Tuliskan nama pekerjaan"
                    required
                  />
                </label>

                <label>
                  <span>Nama Pemohon</span>
                  <input
                    value={form.applicantName}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        applicantName: event.target.value,
                      }))
                    }
                    placeholder="Nama user departemen"
                    required
                  />
                </label>

                <label>
                  <span>Jabatan Pemohon</span>
                  <input
                    value={form.position}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        position: event.target.value,
                      }))
                    }
                    placeholder="Jabatan pemohon"
                  />
                </label>

                <label className={styles.fullField}>
                  <span>Keterangan/Alasan Permintaan</span>

                  <textarea
                    rows={5}
                    value={form.description}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        description: event.target.value,
                      }))
                    }
                    placeholder="Jelaskan pekerjaan yang diminta dan alasan permintaannya"
                    required
                  />
                </label>

                <label>
                  <span>Status</span>
                  <select
                    value={form.status}
                    onChange={(event) =>
                      {
                        const status = event.target.value as WorkOrderStatus;
                        setForm((current) => ({ ...current, status }));
                        if (bolehDihapus() && status === "OPEN") {
                          setEditingApprovalStatus("DISETUJUI");
                        }
                      }
                    }
                  >
                    <option value="OPEN">Open</option>

                    <option
                      value="ON_PROGRESS"
                      disabled={editingApprovalStatus !== "DISETUJUI"}
                    >
                      On Progress
                    </option>

                    <option
                      value="CLOSE"
                      disabled={editingApprovalStatus !== "DISETUJUI"}
                    >
                      Close
                    </option>
                  </select>
                  {editingApprovalStatus !== "DISETUJUI" && (
                    <span className={styles.approvalHint}>
                      {approvalLabel(editingApprovalStatus)}
                    </span>
                  )}
                </label>

                {bolehDihapus() && (
                  <label>
                    <span>Tahap Approval</span>
                    <select
                      value={editingApprovalStatus}
                      onChange={(event) => {
                        const tahap = event.target.value as StatusApprovalWorkOrder;
                        setEditingApprovalStatus(tahap);
                        if (tahap !== "DISETUJUI") {
                          setForm((current) => ({ ...current, status: "OPEN" }));
                        }
                      }}
                    >
                      <option value="DISETUJUI">Approval GL &amp; SH selesai</option>
                      <option value="MENUNGGU_GL">Waiting Approval GL</option>
                      <option value="MENUNGGU_SH">Waiting Approval SH</option>
                    </select>
                    <span className={styles.approvalHint}>
                      Tahap PJO tidak digunakan. Jika menunggu SH, approval GL dicatat atas nama Admin.
                    </span>
                  </label>
                )}

                <label>
                  <span>Prioritas</span>
                  <select
                    value={form.priority}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        priority: event.target.value as WorkOrderPriority,
                      }))
                    }
                  >
                    <option value="P1">P1 - Urgent</option>

                    <option value="P2">P2 - Tidak Urgent</option>
                  </select>
                </label>

                <label>
                  <span>PIC</span>
                  <select
                    value={form.pic}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        pic: event.target.value as WorkOrderPic,
                      }))
                    }
                  >
                    <option value="GA_INFRAS">GA Infras</option>

                    <option value="GA_ELECTRIC">GA Electric</option>
                  </select>
                </label>

                <label>
                  <span>Durasi Pekerjaan (hari)</span>
                  <input
                    type="number"
                    min={0}
                    max={3650}
                    step={1}
                    inputMode="numeric"
                    placeholder="Contoh: 1"
                    value={form.workDurationDays}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        workDurationDays: event.target.value.replace(/[^0-9]/g, ""),
                      }))
                    }
                  />
                  <small>Isi angka saja, satuan "hari" otomatis.</small>
                </label>

                <div className={`${styles.fullField} ${styles.photoField}`}>
                  <span className={styles.photoFieldLabel}>
                    Foto Dokumentasi
                  </span>

                  <label className={styles.filePicker}>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={selectFiles}
                    />

                    <span className={styles.filePickerButton}>Pilih Foto</span>

                    <span className={styles.filePickerText}>
                      {compressing
                        ? "Foto sedang dikompres..."
                        : newFiles.length === 0
                          ? "Belum ada foto baru dipilih"
                          : `${newFiles.length} foto siap diunggah`}
                    </span>
                  </label>

                  <small className={styles.fileHelp}>
                    JPG, PNG, atau WEBP. Foto otomatis dikompres 75% per foto
                    dan maksimal 10 foto.
                  </small>

                  {existingImages.length > 0 && (
                    <div className={styles.photoSection}>
                      <strong>Foto tersimpan</strong>

                      <div className={styles.photoGrid}>
                        {existingImages.map((image) => (
                          <div key={image} className={styles.photoCard}>
                            <button
                              type="button"
                              className={styles.photoPreviewButton}
                              onClick={() => setZoomImage(photoUrl(image))}
                            >
                              <img loading="lazy" decoding="async"
                                src={photoUrl(image)}
                                alt="Foto Work Order"
                              />
                            </button>

                            <button
                              type="button"
                              className={styles.removePhotoButton}
                              onClick={() => void removeExistingImage(image)}
                            >
                              Hapus
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {previewUrls.length > 0 && (
                    <div className={styles.photoSection}>
                      <strong>Foto baru</strong>

                      <div className={styles.photoGrid}>
                        {previewUrls.map((preview, index) => (
                          <div key={preview} className={styles.photoCard}>
                            <button
                              type="button"
                              className={styles.photoPreviewButton}
                              onClick={() => setZoomImage(preview)}
                            >
                              <img loading="lazy" decoding="async" src={preview} alt={`Preview ${index + 1}`} />
                            </button>

                            <button
                              type="button"
                              className={styles.removePhotoButton}
                              onClick={() => removeNewFile(index)}
                            >
                              Hapus
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={closeModal}
                disabled={saving || compressing}
              >
                Batal
              </button>

              <button
                type="submit"
                className={styles.primaryButton}
                disabled={saving || compressing}
              >
                {saving ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}

      {stpPhotoPrompt && (
        <div className={styles.modalBackdrop}>
          <div
            className={styles.stpPhotoModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="stp-photo-title"
          >
            <div className={styles.stpPhotoHeader}>
              <div>
                <h2 id="stp-photo-title">Upload Foto STP</h2>
                <p>{stpPhotoPrompt.stpNumber} sudah dibuat untuk WO yang ditutup.</p>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                aria-label="Tutup"
                onClick={() => setStpPhotoPrompt(null)}
                disabled={stpPhotoBusy}
              >
                &times;
              </button>
            </div>
            <p className={styles.stpPhotoHelp}>
              Tambahkan foto dokumentasi pekerjaan ke STP. Proses approval dan tanda tangan STP tetap seperti sebelumnya.
            </p>
            {stpPhotoError && <div className={styles.errorAlert}>{stpPhotoError}</div>}
            <label className={styles.stpPhotoPicker}>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                onChange={(event) => void selectStpPhotos(event)}
                disabled={stpPhotoBusy}
              />
              <span>{stpPhotoBusy ? "Memproses foto..." : "Pilih foto atau ambil dari kamera"}</span>
              <small>{stpPhotoFiles.length ? `${stpPhotoFiles.length} foto dipilih` : "Bisa memilih beberapa foto"}</small>
            </label>
            {stpPhotoFiles.length > 0 && (
              <div className={styles.stpPhotoSelected}>
                {stpPhotoFiles.map((file, index) => (
                  <div key={`${file.name}-${index}`}>
                    <span>{file.name}</span>
                    <button
                      type="button"
                      aria-label={`Hapus ${file.name}`}
                      onClick={() => setStpPhotoFiles((current) => current.filter((_, i) => i !== index))}
                      disabled={stpPhotoBusy}
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className={styles.stpPhotoActions}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={() => setStpPhotoPrompt(null)}
                disabled={stpPhotoBusy}
              >
                Nanti
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => void uploadStpPhotos()}
                disabled={stpPhotoBusy || stpPhotoFiles.length === 0}
              >
                {stpPhotoBusy ? "Mengunggah..." : "Upload Foto STP"}
              </button>
            </div>
          </div>
        </div>
      )}

      {zoomImage && (
        <div className={styles.imageViewer} onClick={() => setZoomImage(null)}>
          <button
            type="button"
            className={styles.imageViewerClose}
            onClick={() => setZoomImage(null)}
            aria-label="Tutup foto"
          >
            {"\u00D7"}
          </button>

          <img loading="lazy" decoding="async"
            src={zoomImage}
            alt="Foto dokumentasi"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </section>
  );
}
