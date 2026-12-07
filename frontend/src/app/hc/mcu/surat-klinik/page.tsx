'use client';

// ==================================================
// FILE: frontend/src/app/hc/mcu/surat-klinik/page.tsx
// FUNGSI: Menu "Surat Pengantar" untuk akun Klinik - daftar surat pengantar
// MCU yang dikirim HC ke klinik ini beserta karyawan yang akan datang,
// dan tombol lihat/unduh PDF surat. Hanya lihat (tidak bisa mengubah).
// Data: GET /mcu/surat-pengantar-klinik (server membatasi ke klinik akun).
// ==================================================

import Link from 'next/link';
import { FileText, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BadgeStatus, Kosong, Memuat, Panel, Pesan } from '@/components/mcu/mcu-ui';
import { formatTanggal, labelStatus, mcuApi, unduhBerkas } from '@/lib/mcu-api';
import styles from '../mcu.module.css';

type SuratKlinik = {
  id: number;
  nomorSurat: string;
  tanggalTerbit: string;
  tanggalKirim: string | null;
  catatan: string | null;
  filePdf: string | null;
  klinik: { id: number; namaKlinik: string } | null;
  jadwalMcu: Array<{
    id: number;
    tanggalMcu: string;
    jenisMcu: string;
    jenisPemeriksaan: string | null;
    statusPendaftaran: string;
    karyawan: { nik: string; nama: string; jabatan: string | null };
    departemen: { namaDepartemen: string };
    hasilMcu: { id: number } | null;
  }>;
};

export default function SuratPengantarKlinikPage() {
  const [data, setData] = useState<SuratKlinik[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [cari, setCari] = useState('');

  useEffect(() => {
    let aktif = true;
    mcuApi
      .ambil<SuratKlinik[]>('/surat-pengantar-klinik')
      .then((hasil) => aktif && setData(hasil))
      .catch((error: Error) => aktif && setGalat(error.message))
      .finally(() => aktif && setMemuat(false));
    return () => {
      aktif = false;
    };
  }, []);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return data;
    return data.filter(
      (surat) =>
        surat.nomorSurat.toLowerCase().includes(q) ||
        surat.jadwalMcu.some((j) => `${j.karyawan.nama} ${j.karyawan.nik}`.toLowerCase().includes(q)),
    );
  }, [data, cari]);

  return (
    <>
      <div className={styles.breadcrumb}>
        <Link href="/hc/mcu">MCU Periodik</Link>
        <span>/</span>
        <strong>Surat Pengantar</strong>
      </div>

      <div className={styles.pageHead}>
        <div className={styles.pageTitle}>
          <span className={styles.pageIcon}>
            <FileText size={26} />
          </span>
          <div>
            <h1>Surat Pengantar MCU</h1>
            <p>
              Surat pengantar dari HC untuk klinik Anda beserta daftar karyawan yang akan menjalani MCU.
              Klik Lihat PDF untuk membuka atau mengunduh suratnya.
            </p>
          </div>
        </div>
      </div>

      {galat ? <Pesan jenis="error">{galat}</Pesan> : null}

      <div className={styles.filterBar}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 460 }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#4a5768' }} />
          <input
            className={styles.input}
            style={{ paddingLeft: 30, width: '100%' }}
            value={cari}
            onChange={(event) => setCari(event.target.value)}
            placeholder="Cari nomor surat, nama, atau NIK karyawan"
          />
        </div>
      </div>

      {memuat ? (
        <Memuat />
      ) : tampil.length === 0 ? (
        <Panel judul="Surat Pengantar">
          <Kosong
            judul={data.length ? 'Tidak ada yang cocok' : 'Belum ada surat pengantar'}
            keterangan={data.length ? 'Ubah kata pencarian.' : 'Surat muncul di sini setelah HC menerbitkannya untuk klinik Anda.'}
          />
        </Panel>
      ) : (
        tampil.map((surat) => (
          <Panel
            key={surat.id}
            judul={surat.nomorSurat}
            keterangan={`Terbit ${formatTanggal(surat.tanggalTerbit)} · ${surat.jadwalMcu.length} karyawan${surat.klinik ? ` · ${surat.klinik.namaKlinik}` : ''}${surat.catatan ? ` · Catatan: ${surat.catatan}` : ''}`}
            aksi={
              <button
                type="button"
                className={styles.tombol}
                disabled={!surat.filePdf}
                title={surat.filePdf ? undefined : 'PDF surat belum dibuat - hubungi Admin HC'}
                onClick={() => void unduhBerkas(`/surat-pengantar-klinik/${surat.id}/pdf`, `Surat Pengantar ${surat.nomorSurat}`)}
              >
                <FileText size={15} /> Lihat PDF
              </button>
            }
          >
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Karyawan</th>
                    <th>Jabatan</th>
                    <th>Departemen</th>
                    <th>Tanggal MCU</th>
                    <th>Jenis Pemeriksaan</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {surat.jadwalMcu.map((jadwal, index) => (
                    <tr key={jadwal.id}>
                      <td>{index + 1}</td>
                      <td>
                        <div className={styles.tableNama}>
                          <strong>{jadwal.karyawan.nama}</strong>
                          <span>{jadwal.karyawan.nik}</span>
                        </div>
                      </td>
                      <td>{jadwal.karyawan.jabatan || '-'}</td>
                      <td>{jadwal.departemen.namaDepartemen}</td>
                      <td>{formatTanggal(jadwal.tanggalMcu)}</td>
                      <td>
                        <div className={styles.tableNama}>
                          <strong>{labelStatus(jadwal.jenisMcu)}</strong>
                          {jadwal.jenisPemeriksaan ? <span>{jadwal.jenisPemeriksaan}</span> : null}
                        </div>
                      </td>
                      <td>
                        {jadwal.hasilMcu ? (
                          <BadgeStatus nilai="SELESAI" teks="Hasil sudah diupload" />
                        ) : (
                          <BadgeStatus nilai={jadwal.statusPendaftaran} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        ))
      )}
    </>
  );
}
