// ==================================================
// FILE: backend/scripts/bersihkan-saldo-tanpa-deklarasi.js
// FUNGSI: Membersihkan saldo Deklarasi Dinas yang deklarasinya sudah
// dihapus (sisa data uji coba): tanpa deklarasi, status SELESAI, pemakaian 0. Saldo seperti ini tetap muncul di Laporan
// sebagai "dana belum digunakan".
//
// Yang dihapus untuk setiap saldo tanpa deklarasi:
//   - baris database_settlement yang menunjuk saldo tsb
//   - pengajuan yang menunjuk saldo tsb (+ file RAB & bukti transfer)
//   - saldo itu sendiri (+ file bukti pengembalian)
// File STD TIDAK dihapus karena bisa dipakai bersama Surat Tugas Dinas.
//
// Pemakaian (dari folder backend):
//   node scripts/bersihkan-saldo-tanpa-deklarasi.js          -> pratinjau saja
//   node scripts/bersihkan-saldo-tanpa-deklarasi.js --hapus  -> benar-benar hapus
// ==================================================

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

const HAPUS = process.argv.includes('--hapus');

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL tidak ditemukan. Jalankan dari folder backend (yang ada file .env).');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const rupiah = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;

function hapusFile(pathFile) {
  if (!pathFile) return;
  const lokasi = path.join(process.cwd(), pathFile.replace(/^\/+/, ''));
  try {
    fs.unlinkSync(lokasi);
  } catch {
    // file sudah tidak ada - abaikan
  }
}

async function main() {
  const daftarSaldo = await prisma.saldo.findMany({ orderBy: { id: 'asc' } });
  const idSaldoDipakai = new Set(
    (await prisma.deklarasi.findMany({ where: { idSaldo: { not: null } }, select: { idSaldo: true } })).map((d) => d.idSaldo),
  );
  // Jejak khas "deklarasi dihapus": deklarasi tidak ada lagi dan saldo ditutup
  // (status SELESAI, pemakaian 0) oleh proses hapus deklarasi. Saldo baru yang
  // memang belum dibuatkan deklarasi (status AKTIF) TIDAK ikut dihapus.
  const yatim = daftarSaldo.filter(
    (s) => !idSaldoDipakai.has(s.id) && s.statusSaldo === 'SELESAI' && Number(s.totalPenggunaan || 0) === 0,
  );

  if (yatim.length === 0) {
    console.log('Tidak ada saldo tanpa deklarasi. Tidak ada yang perlu dibersihkan.');
    return;
  }

  console.log(`Ditemukan ${yatim.length} saldo tanpa deklarasi:\n`);
  for (const s of yatim) {
    const pengajuan = await prisma.pengajuan.findMany({ where: { idSaldo: s.id }, select: { id: true, statusPengajuan: true } });
    console.log(
      `  Saldo #${s.id}  ${s.namaPengguna} (NRP ${s.nrp})  ${rupiah(s.nominalTransfer)}  ` +
        `${s.lokasi || '-'}  status ${s.statusSaldo}  pengajuan: ${pengajuan.map((p) => `#${p.id} ${p.statusPengajuan}`).join(', ') || '-'}`,
    );
  }

  if (!HAPUS) {
    console.log('\nIni hanya PRATINJAU. Untuk menghapus, jalankan ulang dengan --hapus');
    return;
  }

  let jumlah = 0;
  for (const s of yatim) {
    const pengajuan = await prisma.pengajuan.findMany({ where: { idSaldo: s.id } });
    await prisma.$transaction(async (tx) => {
      await tx.databaseSettlement.deleteMany({ where: { idSaldo: s.id } });
      await tx.pengajuan.deleteMany({ where: { idSaldo: s.id } });
      await tx.saldo.delete({ where: { id: s.id } });
    });
    pengajuan.forEach((p) => {
      hapusFile(p.pathFileRab);
      hapusFile(p.pathFileBuktiTransfer);
    });
    hapusFile(s.pathFileBuktiPengembalian);
    jumlah++;
  }
  console.log(`\nSelesai: ${jumlah} saldo beserta pengajuan & file buktinya dihapus.`);
}

main()
  .catch((error) => {
    console.error('Gagal:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
