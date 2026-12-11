'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/riwayat/page.tsx
// FUNGSI: Riwayat MCU lengkap satu karyawan - sekali klik terlihat seluruh
//         siklus: jadwal -> hasil -> rekomendasi -> follow up (berulang)
//         -> induksi ulang. Bisa dibuka langsung via ?karyawan=<id>.
// ==================================================

import Link from 'next/link';
import { ChevronDown, ChevronUp, Download, FileText, Files, FolderOpen, ListChecks } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  BadgeStatus,
  KodeMcu,
  Kosong,
  Memuat,
  Pesan,
  PilihCari,
  tanggalPendek,
  waktuPendek,
} from '@/components/mcu/mcu-ui';
import {
  labelStatus,
  mcuApi,
  namaPengunggah,
  unduhBerkas,
  type Karyawan,
  type PengunggahBerkas,
  type TipePengunggah,
} from '@/lib/mcu-api';
import { useMcu } from '../layout';
import styles from '../mcu.module.css';

// Tanggal di halaman ini memakai format pendek desain MCU ("21 Okt 2026").
const formatTanggal = (nilai: string | null | undefined) => tanggalPendek(nilai);
const formatWaktu = (nilai: string | null | undefined) => waktuPendek(nilai);

type InduksiRiwayat = {
  id: number;
  status: string;
  tambahan: boolean;
  alasanTambahan: string | null;
  tanggalDaftar: string;
  tanggalPelaksanaan: string | null;
  jadwalDisetujuiAt: string | null;
  buktiDiunggahAt: string | null;
  selesaiAt: string | null;
  alasanTolak: string | null;
  fileLampiran: boolean;
  fileBukti: boolean;
  she: { id: number; name: string } | null;
};

type HasilFuRiwayat = {
  id: number;
  tanggalSubmit: string;
  tipePengunggah: TipePengunggah;
  statusReview: string;
  fileDihapusAt: string | null;
  diunggahOleh: PengunggahBerkas | null;
};

type RekomRiwayat = {
  id: number;
  status: 'FIT' | 'FOLLOW_UP' | 'UNFIT';
  siklusKe: number;
  tanggalSubmit: string;
  penyakit: string | null;
  catatanMedisTerbatas: string | null;
  nomorSuratRujukan: string | null;
  suratRujukanFu: boolean;
  filePdfRekomendasi: boolean;
  /** Jumlah PDF rekomendasi Dokter tambahan (tanpa batas). */
  jumlahPdfTambahan?: number;
  fileCof: boolean;
  fileSuk: boolean;
  hasilFollowUpAsalId: number | null;
  dokter: { id: number; name: string };
  followUp: {
    id: number;
    siklusKe: number;
    status: string;
    posBiaya: string;
    tanggalMulaiFu: string | null;
    batasWaktuFu: string | null;
    tanggalPilihanKaryawan: string | null;
    ditutupAt: string | null;
    /** Klinik FU di luar daftar master (diketik manual). */
    namaKlinikManual?: string | null;
    klinik: { id: number; namaKlinik: string } | null;
    hasilFollowUp: HasilFuRiwayat[];
  } | null;
  induksiUlang: InduksiRiwayat | null;
};

type SiklusRiwayat = {
  id: number;
  tanggalMcu: string;
  kodeMcu?: string | null;
  jenisMcu: string;
  statusPendaftaran: string;
  catatan: string | null;
  createdAt: string;
  klinik: { id: number; namaKlinik: string } | null;
  suratPengantar: { id: number; nomorSurat: string; status: string; tanggalTerbit: string | null } | null;
  dibuatOleh: { id: number; name: string } | null;
  hasilMcu: {
    id: number;
    tanggalUpload: string;
    tipePengunggah: TipePengunggah;
    statusReview: string;
    fileDihapusAt: string | null;
    diunggahOleh: PengunggahBerkas | null;
    rekomendasi: RekomRiwayat[];
  } | null;
};

type Riwayat = {
  karyawan: {
    id: number;
    nik: string;
    nama: string;
    jabatan: string | null;
    statusKerja: string;
    tanggalMcuTerakhir: string | null;
    tanggalMcuExpired: string | null;
    tanggalMcuBerikutnya: string | null;
    departemen: { id: number; namaDepartemen: string };
  };
  siklus: SiklusRiwayat[];
  induksiTambahan: InduksiRiwayat[];
};

const LABEL_JADWAL: Record<string, string> = {
  DRAFT: 'Terjadwal',
  TERKUNCI: 'Terkunci',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
};

function hariRentang(mulai: string | null, sampai: string | null) {
  if (!mulai || !sampai) return null;
  return Math.round((new Date(sampai).getTime() - new Date(mulai).getTime()) / 86_400_000) + 1;
}

// ==================================================
// MODEL TAMPILAN: setiap siklus diratakan menjadi daftar langkah bernomor
// ==================================================

/** selesai = hijau, jalan = sedang menunggu tindakan, belum = tahap mendatang. */
type Keadaan = 'selesai' | 'jalan' | 'belum' | 'gagal';

type Berkas = { label: string; path: string; judul: string; tanggal: string | null };

type LangkahData = {
  kunci: string;
  judul: string;
  keadaan: Keadaan;
  status: string;
  teksStatus?: string;
  tanggal: string | null;
  isi?: ReactNode;
  oleh?: string;
  berkas: Berkas[];
  /** Kalimat "yang perlu dilakukan" bila langkah ini sedang berjalan. */
  todo?: string;
};

function inisial(nama: string) {
  return nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((kata) => kata[0]?.toUpperCase() ?? '')
    .join('');
}

/** Lingkaran timeline: hijau selesai, kuning sedang berjalan, abu belum, merah gagal. */
const WARNA_BULAT: Record<Keadaan, { borderColor: string }> = {
  selesai: { borderColor: '#0f8f5f' },
  jalan: { borderColor: '#e3b008' },
  belum: { borderColor: '#cdd6e0' },
  gagal: { borderColor: '#dc2f26' },
};

export default function RiwayatKaryawanPage() {
  const { punyaPeran } = useMcu();
  const bolehFileMedis = punyaPeran('HC', 'DOKTER');
  const bolehFileInduksi = punyaPeran('HC', 'SHE', 'ADMIN_DEPT');
  const bolehFileRekom = punyaPeran('HC', 'DOKTER', 'ADMIN_DEPT');

  const [daftarKaryawan, setDaftarKaryawan] = useState<Karyawan[] | null>(null);
  const [karyawanId, setKaryawanId] = useState('');
  const [data, setData] = useState<Riwayat | null>(null);
  const [memuat, setMemuat] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  /** Siklus yang dibuka; null = bawaan (hanya siklus terbaru). */
  const [terbuka, setTerbuka] = useState<Set<number> | null>(null);

  // Karyawan dari URL (?karyawan=ID) - tautan dari halaman lain.
  useEffect(() => {
    const dariUrl = new URLSearchParams(window.location.search).get('karyawan');
    if (dariUrl) setKaryawanId(dariUrl);
    mcuApi
      .ambil<Karyawan[]>('/karyawan')
      .then(setDaftarKaryawan)
      .catch((error: Error) => {
        setGalat(error.message);
        setDaftarKaryawan([]);
      });
  }, []);

  useEffect(() => {
    if (!karyawanId) return;
    let aktif = true;
    setMemuat(true);
    setGalat(null);
    setTerbuka(null);
    window.history.replaceState(null, '', `/hc/mcu/riwayat?karyawan=${karyawanId}`);
    mcuApi
      .ambil<Riwayat>(`/riwayat/karyawan/${karyawanId}`)
      .then((hasil) => {
        if (aktif) setData(hasil);
      })
      .catch((error: Error) => {
        if (aktif) {
          setGalat(error.message);
          setData(null);
        }
      })
      .finally(() => {
        if (aktif) setMemuat(false);
      });
    return () => {
      aktif = false;
    };
  }, [karyawanId]);

  async function buka(path: string, judul: string) {
    setGalat(null);
    try {
      await unduhBerkas(path, `${judul} - ${data?.karyawan.nama ?? ''}`);
    } catch (error) {
      setGalat((error as Error).message);
    }
  }

  function langkahInduksi(induksi: InduksiRiwayat, judul: string): LangkahData {
    const selesai = induksi.status === 'SELESAI';
    const berkas: Berkas[] = [];
    if (bolehFileInduksi && induksi.fileLampiran) {
      berkas.push({ label: 'Lampiran Pengajuan', path: `/induksi-ulang/${induksi.id}/berkas/lampiran`, judul: 'Lampiran Induksi', tanggal: induksi.tanggalDaftar });
    }
    if (bolehFileInduksi && induksi.fileBukti) {
      berkas.push({ label: 'Bukti Induksi', path: `/induksi-ulang/${induksi.id}/berkas/bukti`, judul: 'Bukti Induksi', tanggal: induksi.buktiDiunggahAt });
    }
    return {
      kunci: `induksi-${induksi.id}`,
      judul,
      keadaan: selesai ? 'selesai' : 'jalan',
      status: induksi.status,
      tanggal: induksi.selesaiAt ?? induksi.tanggalPelaksanaan ?? induksi.tanggalDaftar,
      isi: (
        <>
          Pelaksanaan {formatTanggal(induksi.tanggalPelaksanaan)}
          {induksi.alasanTambahan ? <div>Alasan: {induksi.alasanTambahan}</div> : null}
          {induksi.alasanTolak ? <div style={{ color: '#b42318' }}>Ditolak SHE: {induksi.alasanTolak}</div> : null}
          {induksi.selesaiAt ? <div>Selesai {formatWaktu(induksi.selesaiAt)}, masa berlaku MCU diperbarui.</div> : null}
        </>
      ),
      oleh: induksi.she ? `PIC SHE - ${induksi.she.name}` : undefined,
      berkas,
      todo: selesai ? undefined : `Induksi ulang: ${labelStatus(induksi.status)}.`,
    };
  }

  function susunLangkah(siklus: SiklusRiwayat): LangkahData[] {
    const daftar: LangkahData[] = [];
    const hasil = siklus.hasilMcu;
    const batal = siklus.statusPendaftaran === 'DIBATALKAN';
    const namaKlinik = siklus.klinik?.namaKlinik;

    daftar.push({
      kunci: `jadwal-${siklus.id}`,
      judul: 'Jadwal MCU',
      keadaan: batal ? 'gagal' : hasil || siklus.statusPendaftaran === 'SELESAI' ? 'selesai' : 'jalan',
      status: siklus.statusPendaftaran,
      teksStatus: hasil ? 'Terlaksana' : LABEL_JADWAL[siklus.statusPendaftaran],
      tanggal: siklus.tanggalMcu,
      isi: (
        <>
          {labelStatus(siklus.jenisMcu)} di {namaKlinik ?? 'klinik belum ditentukan'}.
          {siklus.suratPengantar
            ? ` Surat pengantar ${siklus.suratPengantar.nomorSurat} (${labelStatus(siklus.suratPengantar.status).toLowerCase()}).`
            : ' Belum ada surat pengantar.'}
          {siklus.catatan ? <div>Catatan: {siklus.catatan}</div> : null}
        </>
      ),
      oleh: siklus.dibuatOleh ? `Dijadwalkan oleh ${siklus.dibuatOleh.name}` : undefined,
      berkas: [],
    });
    if (batal) return daftar;

    if (!hasil) {
      daftar.push({
        kunci: `hasil-${siklus.id}`,
        judul: 'Hasil MCU',
        keadaan: 'jalan',
        status: 'MENUNGGU',
        teksStatus: 'Belum diupload',
        tanggal: null,
        isi: `Menunggu hasil dari ${namaKlinik ?? 'klinik'}.`,
        berkas: [],
        todo: `${namaKlinik ?? 'Klinik'} belum upload hasil MCU (jadwal ${formatTanggal(siklus.tanggalMcu)}).`,
      });
      daftar.push({ kunci: `rekom-${siklus.id}`, judul: 'Rekomendasi Dokter', keadaan: 'belum', status: 'MENUNGGU', teksStatus: 'Belum', tanggal: null, berkas: [] });
      daftar.push({ kunci: `induksi-${siklus.id}`, judul: 'Induksi Ulang', keadaan: 'belum', status: 'MENUNGGU', teksStatus: 'Belum', tanggal: null, isi: 'Dibuka setelah Dokter menyatakan FIT.', berkas: [] });
      return daftar;
    }

    const sudahReview = hasil.statusReview === 'SELESAI';
    daftar.push({
      kunci: `hasil-${hasil.id}`,
      judul: 'Hasil MCU',
      keadaan: sudahReview ? 'selesai' : 'jalan',
      status: hasil.statusReview,
      teksStatus: sudahReview ? 'Sudah direview' : 'Menunggu review Dokter',
      tanggal: hasil.tanggalUpload,
      isi: hasil.fileDihapusAt ? 'File sudah dihapus sesuai masa retensi.' : 'Hasil pemeriksaan diterima.',
      oleh: `Diunggah oleh ${namaPengunggah(hasil.tipePengunggah, hasil.diunggahOleh, namaKlinik)}`,
      berkas:
        bolehFileMedis && !hasil.fileDihapusAt
          ? [{ label: 'Hasil MCU', path: `/hasil/${hasil.id}/file`, judul: 'Hasil MCU', tanggal: hasil.tanggalUpload }]
          : [],
      todo: sudahReview ? undefined : 'Hasil MCU menunggu review Dokter.',
    });

    let nomorFu = 0;
    for (const rekom of hasil.rekomendasi) {
      const fu = rekom.followUp;
      const berkasRekom: Berkas[] = [];
      if (bolehFileRekom) {
        if (rekom.suratRujukanFu) berkasRekom.push({ label: 'Surat Rujukan FU', path: `/rekomendasi/${rekom.id}/surat-rujukan`, judul: 'Surat Rujukan', tanggal: rekom.tanggalSubmit });
        if (rekom.filePdfRekomendasi) berkasRekom.push({ label: 'PDF Rekomendasi', path: `/rekomendasi/${rekom.id}/berkas/rekomendasi`, judul: 'PDF Rekomendasi', tanggal: rekom.tanggalSubmit });
        for (let urutan = 2; urutan <= (rekom.jumlahPdfTambahan ?? 0) + 1; urutan += 1) {
          berkasRekom.push({ label: `PDF Rekomendasi ${urutan}`, path: `/rekomendasi/${rekom.id}/berkas/rekomendasi-${urutan}`, judul: `PDF Rekomendasi ${urutan}`, tanggal: rekom.tanggalSubmit });
        }
        if (rekom.fileCof) berkasRekom.push({ label: 'COF', path: `/rekomendasi/${rekom.id}/berkas/cof`, judul: 'COF', tanggal: rekom.tanggalSubmit });
        if (rekom.fileSuk) berkasRekom.push({ label: 'SUK', path: `/rekomendasi/${rekom.id}/berkas/suk`, judul: 'SUK', tanggal: rekom.tanggalSubmit });
      }
      const durasi = fu ? hariRentang(fu.tanggalMulaiFu, fu.batasWaktuFu) : null;
      daftar.push({
        kunci: `rekom-${rekom.id}`,
        judul: rekom.hasilFollowUpAsalId ? 'Review ulang Dokter' : 'Rekomendasi Dokter',
        keadaan:
          rekom.status === 'UNFIT'
            ? 'gagal'
            : rekom.status === 'FIT'
              ? 'selesai'
              : fu && fu.status !== 'SELESAI'
                ? 'jalan'
                : 'selesai',
        status: rekom.status,
        tanggal: rekom.tanggalSubmit,
        isi: (
          <>
            {rekom.status === 'UNFIT'
              ? 'Karyawan dinyatakan UNFIT (tidak layak bekerja) dan masuk daftar Tidak Boleh Bekerja.'
              : rekom.status === 'FIT'
              ? 'Karyawan dinyatakan FIT bekerja.'
              : `Perlu Follow Up. ${fu?.tanggalMulaiFu ? `Rentang FU: ${formatTanggal(fu.tanggalMulaiFu)} s/d ` : 'Batas FU: '}${formatTanggal(fu?.batasWaktuFu ?? null)}${durasi ? ` (${durasi} hari)` : ''}.`}
            {rekom.nomorSuratRujukan ? ` No. rujukan ${rekom.nomorSuratRujukan}.` : ''}
            {rekom.penyakit ? <div>Penyakit: {rekom.penyakit}</div> : null}
            {rekom.catatanMedisTerbatas ? (
              <div style={{ marginTop: 4, whiteSpace: 'pre-line' }}>
                <strong>Rekomendasi Dokter:</strong> {rekom.catatanMedisTerbatas}
              </div>
            ) : null}
          </>
        ),
        oleh: `Dokter: ${rekom.dokter.name}`,
        berkas: berkasRekom,
        todo: rekom.status === 'UNFIT' ? 'Karyawan UNFIT: perlu tindak lanjut HC (status kepegawaian).' : undefined,
      });

      if (fu) {
        nomorFu += 1;
        const fuSelesai = fu.status === 'SELESAI' || Boolean(fu.ditutupAt);
        let todo: string | undefined;
        if (!fuSelesai) {
          if (!fu.tanggalPilihanKaryawan) {
            todo = `Admin Dept perlu mengajukan jadwal & klinik Follow Up (${fu.tanggalMulaiFu ? `${formatTanggal(fu.tanggalMulaiFu)} s/d ` : 'paling lambat '}${formatTanggal(fu.batasWaktuFu)}).`;
          } else if (fu.hasilFollowUp.length === 0) {
            todo = `${fu.klinik?.namaKlinik ?? fu.namaKlinikManual ?? 'Klinik'} belum upload hasil Follow Up. Jadwal FU: ${formatTanggal(fu.tanggalPilihanKaryawan)}.`;
          }
        }
        daftar.push({
          kunci: `fu-${fu.id}`,
          judul: `Follow Up #${nomorFu}`,
          keadaan: fuSelesai ? 'selesai' : 'jalan',
          status: fu.status,
          teksStatus: !fuSelesai && fu.tanggalPilihanKaryawan && fu.hasilFollowUp.length === 0 ? 'Menunggu hasil' : undefined,
          tanggal: fu.tanggalPilihanKaryawan,
          isi: (
            <>
              {fu.tanggalPilihanKaryawan
                ? `Dijadwalkan ${formatTanggal(fu.tanggalPilihanKaryawan)} di ${fu.klinik?.namaKlinik ?? fu.namaKlinikManual ?? 'klinik belum ditentukan'}.`
                : 'Jadwal & klinik belum diajukan Admin Dept.'}
              {` Biaya ${fu.posBiaya === 'DITANGGUNG_HCGA' ? 'ditanggung perusahaan' : 'mandiri'}.`}
              {fu.ditutupAt ? <div>Ditutup {formatWaktu(fu.ditutupAt)}</div> : null}
            </>
          ),
          berkas: [],
          todo,
        });

        fu.hasilFollowUp.forEach((hasilFu, index) => {
          const selesai = hasilFu.statusReview === 'SELESAI';
          daftar.push({
            kunci: `hasilfu-${hasilFu.id}`,
            judul: `Hasil Follow Up #${nomorFu}${fu.hasilFollowUp.length > 1 ? `.${index + 1}` : ''}`,
            keadaan: selesai ? 'selesai' : 'jalan',
            status: hasilFu.statusReview,
            teksStatus: selesai ? 'Sudah direview' : 'Menunggu review Dokter',
            tanggal: hasilFu.tanggalSubmit,
            isi: hasilFu.fileDihapusAt ? 'File sudah dihapus sesuai masa retensi.' : undefined,
            oleh: `Diunggah oleh ${namaPengunggah(hasilFu.tipePengunggah, hasilFu.diunggahOleh, fu.klinik?.namaKlinik ?? fu.namaKlinikManual ?? undefined)}`,
            berkas:
              bolehFileMedis && !hasilFu.fileDihapusAt
                ? [{ label: `Hasil Follow Up #${nomorFu}`, path: `/follow-up/hasil/${hasilFu.id}/file`, judul: 'Hasil Follow Up', tanggal: hasilFu.tanggalSubmit }]
                : [],
            todo: selesai ? undefined : 'Hasil Follow Up menunggu review ulang Dokter.',
          });
        });
      }

      if (rekom.induksiUlang) daftar.push(langkahInduksi(rekom.induksiUlang, 'Induksi Ulang'));
    }

    // Tahap mendatang agar alur terlihat utuh sampai induksi ulang.
    const terakhir = hasil.rekomendasi[hasil.rekomendasi.length - 1];
    if (!terakhir) {
      daftar.push({ kunci: `rekom-${siklus.id}`, judul: 'Rekomendasi Dokter', keadaan: 'belum', status: 'MENUNGGU', teksStatus: 'Belum', tanggal: null, berkas: [] });
    } else if (terakhir.status === 'FOLLOW_UP' && terakhir.followUp?.status !== 'SELESAI') {
      daftar.push({ kunci: `review-${terakhir.id}`, judul: 'Review ulang Dokter', keadaan: 'belum', status: 'MENUNGGU', teksStatus: 'Belum', tanggal: null, isi: 'Menunggu hasil Follow Up.', berkas: [] });
    }
    if (terakhir?.status === 'UNFIT') return daftar;
    if (!terakhir || !terakhir.induksiUlang) {
      const fitBelumAjukan = terakhir?.status === 'FIT';
      daftar.push({
        kunci: `induksi-${siklus.id}`,
        judul: 'Induksi Ulang',
        keadaan: fitBelumAjukan ? 'jalan' : 'belum',
        status: 'MENUNGGU',
        teksStatus: fitBelumAjukan ? 'Belum diajukan' : 'Belum',
        tanggal: null,
        isi: fitBelumAjukan ? 'Karyawan sudah FIT, induksi ulang K3 belum diajukan Admin Dept.' : 'Dibuka setelah Dokter menyatakan FIT.',
        berkas: [],
        todo: fitBelumAjukan ? 'Admin Dept perlu mengajukan jadwal induksi ulang K3.' : undefined,
      });
    }
    return daftar;
  }

  const tampilan = data
    ? data.siklus.map((siklus) => {
        const langkah = susunLangkah(siklus);
        const berjalan = langkah.find((item) => item.keadaan === 'jalan');
        const gagal = siklus.statusPendaftaran === 'DIBATALKAN';
        const fit = siklus.hasilMcu?.rekomendasi.some((rekom) => rekom.status === 'FIT');
        const rekomAkhir = siklus.hasilMcu?.rekomendasi[siklus.hasilMcu.rekomendasi.length - 1];
        const unfit = rekomAkhir?.status === 'UNFIT';
        return { siklus, langkah, berjalan, gagal, fit, unfit };
      })
    : [];
  const induksiTambahan = data ? data.induksiTambahan.map((item) => langkahInduksi(item, 'Induksi Ulang Tambahan')) : [];
  const terbaru = tampilan[0];
  const semuaBerkas = [...tampilan.flatMap((item) => item.langkah), ...induksiTambahan]
    .flatMap((item) => item.berkas)
    .sort((a, b) => (b.tanggal ?? '').localeCompare(a.tanggal ?? ''));
  const todo = [...(terbaru?.langkah ?? []), ...induksiTambahan].filter((item) => item.todo).map((item) => item.todo as string);
  const jumlahFu = tampilan.reduce(
    (total, item) => total + (item.siklus.hasilMcu?.rekomendasi.filter((rekom) => rekom.followUp).length ?? 0),
    0,
  );
  const jumlahInduksi =
    tampilan.reduce(
      (total, item) => total + (item.siklus.hasilMcu?.rekomendasi.filter((rekom) => rekom.induksiUlang).length ?? 0),
      0,
    ) + induksiTambahan.length;

  function statusSiklus(item: (typeof tampilan)[number]) {
    if (item.gagal) return <BadgeStatus nilai="DIBATALKAN" />;
    if (item.unfit) return <BadgeStatus nilai="UNFIT" teks="UNFIT · Tidak boleh bekerja" />;
    if (item.berjalan) return <BadgeStatus nilai="MENUNGGU" teks="Sedang berjalan" />;
    return <BadgeStatus nilai="SELESAI" teks={item.fit ? 'FIT · Selesai' : 'Selesai'} />;
  }

  function sikluTerbuka(id: number, index: number) {
    return terbuka ? terbuka.has(id) : index === 0;
  }

  function alihSiklus(id: number, index: number) {
    const sekarang = new Set(terbuka ?? (tampilan[0] ? [tampilan[0].siklus.id] : []));
    if (sikluTerbuka(id, index)) sekarang.delete(id);
    else sekarang.add(id);
    setTerbuka(sekarang);
  }

  const tombolBerkas = (item: Berkas) => (
    <button
      key={item.path}
      type="button"
      className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
      onClick={() => void buka(item.path, item.judul)}
    >
      <FileText size={13} />
      {item.label}
    </button>
  );

  const garisWaktu = (langkah: LangkahData[]) => (
    <ol className={styles.rwTimeline}>
      {langkah.map((item, index) => (
        <li key={item.kunci} className={styles.rwLangkah}>
          <div className={styles.rwJalur}>
            <span className={styles.rwBulat} style={WARNA_BULAT[item.keadaan]} aria-label={`Tahap ${index + 1}`} />
            {index < langkah.length - 1 ? <span className={styles.rwGaris} /> : null}
          </div>
          <div className={styles.rwIsi}>
            <div className={styles.rwKepala}>
              <strong>{item.judul}</strong>
              {item.keadaan === 'belum' ? (
                <span className={`${styles.badge} ${styles.netral}`}>{item.teksStatus ?? 'Belum'}</span>
              ) : (
                <BadgeStatus nilai={item.status} teks={item.teksStatus} />
              )}
              <span className={styles.rwTanggal}>{item.tanggal ? formatTanggal(item.tanggal) : '-'}</span>
            </div>
            {item.isi ? <div className={styles.rwTeks}>{item.isi}</div> : null}
            {item.oleh ? <div className={styles.rwOleh}>{item.oleh}</div> : null}
            {item.berkas.length ? <div className={styles.rwBerkas}>{item.berkas.map(tombolBerkas)}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Riwayat Karyawan</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <FolderOpen size={26} />
          </span>
          <div>
            <h1>Riwayat Karyawan</h1>
            <p>Perjalanan MCU satu karyawan dari jadwal sampai induksi ulang.</p>
          </div>
        </div>
        <div style={{ width: 'min(380px, 100%)' }}>
          <PilihCari
            nilai={karyawanId}
            onPilih={setKaryawanId}
            disabled={daftarKaryawan === null}
            placeholder={daftarKaryawan === null ? 'Memuat daftar karyawan...' : 'Cari nama / NIK karyawan...'}
            kosong="Karyawan tidak ditemukan"
            opsi={(daftarKaryawan ?? []).map((item) => ({
              value: String(item.id),
              label: item.nama,
              keterangan: `NIK ${item.nik} · ${item.departemen.namaDepartemen}`,
            }))}
          />
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      {memuat ? (
        <Memuat />
      ) : !data ? (
        <Kosong judul="Belum ada karyawan dipilih" keterangan="Cari karyawan di kotak kanan atas untuk melihat seluruh riwayat MCU-nya." />
      ) : (
        <>
          <section className={`${styles.panel} ${styles.rwProfil}`}>
            <div className={styles.rwIdentitas}>
              <span className={styles.rwAvatar}>{inisial(data.karyawan.nama)}</span>
              <div>
                <h2>{data.karyawan.nama}</h2>
                <p>
                  NIK {data.karyawan.nik} · {data.karyawan.jabatan ?? 'Jabatan -'} · {data.karyawan.departemen.namaDepartemen}
                </p>
              </div>
            </div>
            <div className={styles.rwFakta}>
              <div>
                <span>Status terakhir</span>
                {terbaru ? statusSiklus(terbaru) : <BadgeStatus nilai={null} teks="Belum ada MCU" />}
              </div>
              <div>
                <span>MCU berlaku s/d</span>
                <strong>{formatTanggal(data.karyawan.tanggalMcuExpired)}</strong>
              </div>
              <div>
                <span>MCU berikutnya</span>
                <strong>{formatTanggal(data.karyawan.tanggalMcuBerikutnya)}</strong>
              </div>
              <div>
                <span>Total</span>
                <strong>
                  {data.siklus.length} MCU · {jumlahFu} FU · {jumlahInduksi} Induksi
                </strong>
              </div>
            </div>
          </section>

          <div className={styles.rwKolom}>
            <div className={styles.rwUtama}>
              {tampilan.length === 0 ? (
                <Kosong judul="Belum ada riwayat MCU" keterangan="Karyawan ini belum pernah dijadwalkan MCU." />
              ) : (
                tampilan.map((item, index) => {
                  const dibuka = sikluTerbuka(item.siklus.id, index);
                  return (
                    <section key={item.siklus.id} className={styles.panel}>
                      <div className={styles.rwSiklusKepala}>
                        <div>
                          <h2>
                            Siklus MCU {formatTanggal(item.siklus.tanggalMcu)}
                            <span> · {labelStatus(item.siklus.jenisMcu)}</span>
                            {item.siklus.kodeMcu ? <span> · <KodeMcu kode={item.siklus.kodeMcu} /></span> : null}
                          </h2>
                          {!dibuka ? (
                            <p>
                              {item.langkah.filter((langkah) => langkah.keadaan === 'selesai').length} dari {item.langkah.length} tahap
                              selesai · {item.siklus.klinik?.namaKlinik ?? 'klinik belum ditentukan'}
                            </p>
                          ) : null}
                        </div>
                        <div className={styles.rowAksi}>
                          {statusSiklus(item)}
                          <button
                            type="button"
                            className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
                            aria-expanded={dibuka}
                            onClick={() => alihSiklus(item.siklus.id, index)}
                          >
                            {dibuka ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            {dibuka ? 'Tutup' : 'Buka siklus'}
                          </button>
                        </div>
                      </div>
                      {dibuka ? garisWaktu(item.langkah) : null}
                    </section>
                  );
                })
              )}

              {induksiTambahan.length ? (
                <section className={styles.panel}>
                  <div className={styles.rwSiklusKepala}>
                    <div>
                      <h2>Induksi Ulang Tambahan</h2>
                      <p>Induksi tanpa MCU baru (mis. setelah MCU Khusus / cuti panjang).</p>
                    </div>
                  </div>
                  {garisWaktu(induksiTambahan)}
                </section>
              ) : null}
            </div>

            <aside className={styles.rwSamping}>
              <section className={styles.panel}>
                <div className={styles.panelHead}>
                  <div>
                    <h2>
                      <ListChecks size={16} /> Yang perlu dilakukan
                    </h2>
                  </div>
                </div>
                {todo.length ? (
                  todo.map((teks) => (
                    <div key={teks} className={styles.rwTodo}>
                      <span className={styles.tugasAngka} style={{ background: '#fdf3d0', color: '#7a5b00' }}>
                        !
                      </span>
                      <span>{teks}</span>
                    </div>
                  ))
                ) : (
                  <p className={styles.rwTeks}>Tidak ada tindakan yang menunggu untuk siklus terbaru.</p>
                )}
              </section>
              <section className={styles.panel}>
                <div className={styles.panelHead}>
                  <div>
                    <h2>
                      <Files size={16} /> Dokumen
                    </h2>
                  </div>
                  <small className={styles.redup}>{semuaBerkas.length} berkas</small>
                </div>
                {semuaBerkas.length ? (
                  <ul className={styles.rwDokumen}>
                    {semuaBerkas.map((item) => (
                      <li key={item.path}>
                        <span className={styles.rwPdf}>PDF</span>
                        <span className={styles.rwDokInfo}>
                          <b>{item.label}</b>
                          <small>{formatTanggal(item.tanggal)}</small>
                        </span>
                        <button
                          type="button"
                          className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolIkon}`}
                          onClick={() => void buka(item.path, item.judul)}
                          title={`Buka ${item.label}`}
                          aria-label={`Buka ${item.label}`}
                        >
                          <Download size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.rwTeks}>Belum ada dokumen yang bisa Anda buka.</p>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
