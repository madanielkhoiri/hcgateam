'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/riwayat/page.tsx
// FUNGSI: Riwayat MCU lengkap satu karyawan - sekali klik terlihat seluruh
//         siklus: jadwal -> hasil -> rekomendasi -> follow up (berulang)
//         -> induksi ulang. Bisa dibuka langsung via ?karyawan=<id>.
// ==================================================

import Link from 'next/link';
import { ArrowLeft, Download, FolderOpen } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { BadgeStatus, Kosong, Memuat, Panel, Pesan, PilihCari } from '@/components/mcu/mcu-ui';
import {
  formatTanggal,
  formatWaktu,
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
  status: 'FIT' | 'FOLLOW_UP';
  siklusKe: number;
  tanggalSubmit: string;
  penyakit: string | null;
  catatanMedisTerbatas: string | null;
  nomorSuratRujukan: string | null;
  suratRujukanFu: boolean;
  filePdfRekomendasi: boolean;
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
    klinik: { id: number; namaKlinik: string } | null;
    hasilFollowUp: HasilFuRiwayat[];
  } | null;
  induksiUlang: InduksiRiwayat | null;
};

type SiklusRiwayat = {
  id: number;
  tanggalMcu: string;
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

/** Satu langkah pada garis waktu siklus. */
function Langkah({
  judul,
  status,
  teksStatus,
  children,
  aksi,
  tingkat = 0,
}: {
  judul: string;
  status?: string | null;
  teksStatus?: string;
  children?: ReactNode;
  aksi?: ReactNode;
  tingkat?: number;
}) {
  return (
    <div
      style={{
        position: 'relative',
        marginLeft: tingkat * 22,
        padding: '10px 12px 10px 18px',
        borderLeft: '3px solid #c9d4e3',
        marginBottom: 6,
        background: tingkat ? 'rgba(255,255,255,.35)' : 'transparent',
        borderRadius: '0 8px 8px 0',
      }}
    >
      <span
        style={{
          position: 'absolute',
          left: -7,
          top: 14,
          width: 11,
          height: 11,
          borderRadius: '50%',
          background: '#1d3456',
          border: '2px solid #eef2f7',
        }}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 13 }}>{judul}</strong>
        {status ? <BadgeStatus nilai={status} teks={teksStatus} /> : null}
        {aksi ? <div className={styles.rowAksi} style={{ marginLeft: 'auto' }}>{aksi}</div> : null}
      </div>
      {children ? (
        <div style={{ marginTop: 4, fontSize: 12, lineHeight: 1.55, color: '#4a5768' }}>{children}</div>
      ) : null}
    </div>
  );
}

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

  const tombol = (label: string, path: string, judul: string) => (
    <button
      key={label}
      type="button"
      className={`${styles.tombol} ${styles.tombolNetral} ${styles.tombolKecil}`}
      onClick={() => void buka(path, judul)}
    >
      <Download size={12} />
      {label}
    </button>
  );

  const tampilInduksi = (induksi: InduksiRiwayat, tingkat: number) => (
    <Langkah
      key={`induksi-${induksi.id}`}
      tingkat={tingkat}
      judul={induksi.tambahan ? 'Induksi Ulang Tambahan' : 'Induksi Ulang K3'}
      status={induksi.status}
      aksi={
        bolehFileInduksi ? (
          <>
            {induksi.fileLampiran ? tombol('Lampiran', `/induksi-ulang/${induksi.id}/berkas/lampiran`, 'Lampiran Induksi') : null}
            {induksi.fileBukti ? tombol('Bukti', `/induksi-ulang/${induksi.id}/berkas/bukti`, 'Bukti Induksi') : null}
          </>
        ) : null
      }
    >
      Diajukan {formatWaktu(induksi.tanggalDaftar)} · pelaksanaan {formatTanggal(induksi.tanggalPelaksanaan)}
      {induksi.she ? ` · PIC SHE ${induksi.she.name}` : ''}
      {induksi.alasanTambahan ? <div>Alasan: {induksi.alasanTambahan}</div> : null}
      {induksi.alasanTolak ? <div style={{ color: '#b42318' }}>Ditolak SHE: {induksi.alasanTolak}</div> : null}
      {induksi.selesaiAt ? <div>Selesai {formatWaktu(induksi.selesaiAt)}</div> : null}
    </Langkah>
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
            <h1>Riwayat MCU Karyawan</h1>
            <p>
              Seluruh siklus MCU satu karyawan dalam satu halaman: jadwal, hasil,
              rekomendasi Dokter, Follow Up (berulang sampai FIT), dan induksi ulang.
            </p>
          </div>
        </div>
        <div className={styles.headActions}>
          <Link href="/hc/mcu" className={`${styles.tombol} ${styles.tombolNetral}`}>
            <ArrowLeft size={15} />
            Kembali
          </Link>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      <Panel judul="Pilih Karyawan">
        <div style={{ maxWidth: 520 }}>
          <PilihCari
            nilai={karyawanId}
            onPilih={setKaryawanId}
            disabled={daftarKaryawan === null}
            placeholder={daftarKaryawan === null ? 'Memuat daftar karyawan...' : 'Ketik nama, NIK, atau departemen...'}
            kosong="Karyawan tidak ditemukan"
            opsi={(daftarKaryawan ?? []).map((item) => ({
              value: String(item.id),
              label: item.nama,
              keterangan: `NIK ${item.nik} · ${item.departemen.namaDepartemen}`,
            }))}
          />
        </div>
      </Panel>

      {memuat ? (
        <Memuat />
      ) : !data ? (
        <Kosong judul="Belum ada karyawan dipilih" keterangan="Pilih karyawan untuk melihat seluruh riwayat MCU-nya." />
      ) : (
        <>
          <Panel judul={`${data.karyawan.nama} - NIK ${data.karyawan.nik}`}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 28px', fontSize: 12.5 }}>
              <span>Departemen: <b>{data.karyawan.departemen.namaDepartemen}</b></span>
              <span>Jabatan: <b>{data.karyawan.jabatan ?? '-'}</b></span>
              <span>Status kerja: <BadgeStatus nilai={data.karyawan.statusKerja} /></span>
              <span>MCU terakhir: <b>{formatTanggal(data.karyawan.tanggalMcuTerakhir)}</b></span>
              <span>Berlaku s/d: <b>{formatTanggal(data.karyawan.tanggalMcuExpired)}</b></span>
              <span>MCU berikutnya: <b>{formatTanggal(data.karyawan.tanggalMcuBerikutnya)}</b></span>
            </div>
          </Panel>

          {data.siklus.length === 0 ? (
            <Kosong judul="Belum ada riwayat MCU" keterangan="Karyawan ini belum pernah dijadwalkan MCU." />
          ) : (
            data.siklus.map((siklus) => {
              const hasil = siklus.hasilMcu;
              return (
                <Panel
                  key={siklus.id}
                  judul={`MCU ${labelStatus(siklus.jenisMcu).replace(/^MCU /, '')} - ${formatTanggal(siklus.tanggalMcu)}`}
                  keterangan={siklus.klinik ? `Klinik: ${siklus.klinik.namaKlinik}` : 'Klinik belum ditentukan'}
                >
                  <Langkah
                    judul="Jadwal MCU"
                    status={siklus.statusPendaftaran}
                    teksStatus={LABEL_JADWAL[siklus.statusPendaftaran]}
                  >
                    Dibuat {formatWaktu(siklus.createdAt)}
                    {siklus.dibuatOleh ? ` oleh ${siklus.dibuatOleh.name}` : ''}
                    {siklus.suratPengantar
                      ? ` · Surat pengantar ${siklus.suratPengantar.nomorSurat} (${labelStatus(siklus.suratPengantar.status)})`
                      : ' · Belum ada surat pengantar'}
                    {siklus.catatan ? <div>Catatan: {siklus.catatan}</div> : null}
                  </Langkah>

                  {hasil ? (
                    <Langkah
                      judul="Hasil MCU"
                      status={hasil.statusReview}
                      teksStatus={hasil.statusReview === 'SELESAI' ? 'Sudah direview' : 'Menunggu review Dokter'}
                      aksi={
                        bolehFileMedis && !hasil.fileDihapusAt
                          ? tombol('File Hasil', `/hasil/${hasil.id}/file`, 'Hasil MCU')
                          : null
                      }
                    >
                      Diupload {formatWaktu(hasil.tanggalUpload)} oleh{' '}
                      {namaPengunggah(hasil.tipePengunggah, hasil.diunggahOleh, siklus.klinik?.namaKlinik)}
                      {hasil.fileDihapusAt ? ' · file sudah dihapus (retensi)' : ''}
                    </Langkah>
                  ) : (
                    <Langkah judul="Hasil MCU" status="MENUNGGU" teksStatus="Belum diupload" />
                  )}

                  {hasil?.rekomendasi.map((rekom) => {
                    const fu = rekom.followUp;
                    const durasi = fu ? hariRentang(fu.tanggalMulaiFu, fu.batasWaktuFu) : null;
                    return (
                      <div key={rekom.id}>
                        <Langkah
                          tingkat={rekom.siklusKe > 1 ? 1 : 0}
                          judul={`Rekomendasi Dokter (siklus ${rekom.siklusKe})${rekom.hasilFollowUpAsalId ? ' - dari hasil FU' : ''}`}
                          status={rekom.status}
                          aksi={
                            bolehFileRekom ? (
                              <>
                                {rekom.suratRujukanFu ? tombol('Surat Rujukan', `/rekomendasi/${rekom.id}/surat-rujukan`, 'Surat Rujukan') : null}
                                {rekom.filePdfRekomendasi ? tombol('PDF', `/rekomendasi/${rekom.id}/berkas/rekomendasi`, 'PDF Rekomendasi') : null}
                                {rekom.fileCof ? tombol('COF', `/rekomendasi/${rekom.id}/berkas/cof`, 'COF') : null}
                                {rekom.fileSuk ? tombol('SUK', `/rekomendasi/${rekom.id}/berkas/suk`, 'SUK') : null}
                              </>
                            ) : null
                          }
                        >
                          {formatWaktu(rekom.tanggalSubmit)} oleh {rekom.dokter.name}
                          {rekom.nomorSuratRujukan ? ` · No. rujukan ${rekom.nomorSuratRujukan}` : ''}
                          {rekom.penyakit ? <div>Penyakit: {rekom.penyakit}</div> : null}
                          {rekom.catatanMedisTerbatas ? <div>Catatan: {rekom.catatanMedisTerbatas}</div> : null}
                        </Langkah>

                        {fu ? (
                          <>
                            <Langkah tingkat={rekom.siklusKe > 1 ? 2 : 1} judul={`Follow Up siklus ${fu.siklusKe}`} status={fu.status}>
                              Rentang dari Dokter: {formatTanggal(fu.tanggalMulaiFu)} s/d {formatTanggal(fu.batasWaktuFu)}
                              {durasi ? ` (${durasi} hari)` : ''}
                              <div>
                                Jadwal FU: {formatTanggal(fu.tanggalPilihanKaryawan)}
                                {fu.klinik ? ` di ${fu.klinik.namaKlinik}` : ''} · Biaya{' '}
                                {fu.posBiaya === 'DITANGGUNG_HCGA' ? 'ditanggung perusahaan' : 'mandiri'}
                              </div>
                              {fu.ditutupAt ? <div>Ditutup {formatWaktu(fu.ditutupAt)}</div> : null}
                            </Langkah>
                            {fu.hasilFollowUp.map((hasilFu, index) => (
                              <Langkah
                                key={hasilFu.id}
                                tingkat={rekom.siklusKe > 1 ? 3 : 2}
                                judul={`Hasil Follow Up ${fu.hasilFollowUp.length > 1 ? index + 1 : ''}`.trim()}
                                status={hasilFu.statusReview}
                                teksStatus={hasilFu.statusReview === 'SELESAI' ? 'Sudah direview' : 'Menunggu review Dokter'}
                                aksi={
                                  bolehFileMedis && !hasilFu.fileDihapusAt
                                    ? tombol('File Hasil FU', `/follow-up/hasil/${hasilFu.id}/file`, 'Hasil Follow Up')
                                    : null
                                }
                              >
                                Diupload {formatWaktu(hasilFu.tanggalSubmit)} oleh{' '}
                                {namaPengunggah(hasilFu.tipePengunggah, hasilFu.diunggahOleh, fu.klinik?.namaKlinik)}
                              </Langkah>
                            ))}
                          </>
                        ) : null}

                        {rekom.induksiUlang ? tampilInduksi(rekom.induksiUlang, rekom.siklusKe > 1 ? 2 : 1) : null}
                        {rekom.status === 'FIT' && !rekom.induksiUlang ? (
                          <Langkah tingkat={rekom.siklusKe > 1 ? 2 : 1} judul="Induksi Ulang K3" status="MENUNGGU" teksStatus="Belum diajukan" />
                        ) : null}
                      </div>
                    );
                  })}
                </Panel>
              );
            })
          )}

          {data.induksiTambahan.length ? (
            <Panel judul="Induksi Ulang Tambahan" keterangan="Induksi tanpa MCU baru (mis. setelah MCU Khusus / cuti panjang).">
              {data.induksiTambahan.map((item) => tampilInduksi(item, 0))}
            </Panel>
          ) : null}
        </>
      )}
    </>
  );
}
