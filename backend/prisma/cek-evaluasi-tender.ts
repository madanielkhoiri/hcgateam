// ==================================================
// Cek isi Evaluasi Tender (HANYA BACA - tidak mengubah data).
// Pakai: npx tsx prisma/cek-evaluasi-tender.ts <idTender>
// Contoh: npx tsx prisma/cek-evaluasi-tender.ts 2
// Menampilkan per vendor: data bersama (respons, SPH, durasi) dan nilai C/D
// tiap penilai (status DRAFT/FINAL) beserta tipe datanya, untuk mencari
// kenapa ranking kosong / nilai belum lengkap.
// ==================================================
import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL tidak ditemukan');
const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const PERTANYAAN = ['method', 'hsePresentation', 'finance', 'warranty', 'experience', 'boq', 'organization', 'equipmentReadiness', 'workSchedule', 'mobilization', 'riskMitigation', 'progressReporting'];
const tampil = (v: unknown) => (v === undefined ? '-' : `${JSON.stringify(v)}(${typeof v})`);

async function main() {
  const id = Number(process.argv[2]);
  if (!Number.isInteger(id)) throw new Error('Pakai: npx tsx prisma/cek-evaluasi-tender.ts <idTender>');
  const tender = await prisma.tenderProcess.findUnique({
    where: { id },
    include: { undangan: { include: { vendor: true } }, evaluasiVendor: true, evaluasiPenilai: true },
  });
  if (!tender) throw new Error(`Tender ${id} tidak ditemukan`);
  console.log(`TENDER #${tender.id} ${tender.namaTender} (status ${tender.status})`);
  for (const u of tender.undangan) {
    const bersama = (tender.evaluasiVendor.find((e) => e.vendorId === u.vendorId)?.evaluasiData ?? {}) as Record<string, any>;
    const sph = Array.isArray(bersama.sphRounds) ? bersama.sphRounds : [];
    const akhir = sph.at(-1);
    console.log(`\n== ${u.vendor.namaVendor} (vendor #${u.vendorId})`);
    console.log(`   respons=${tampil(bersama.response)} SPH terakhir=${tampil(akhir?.value)} verifikasi=${tampil(akhir?.verification)} durasi=${tampil(bersama.durationDays)}`);
    const penilai = tender.evaluasiPenilai.filter((p) => p.vendorId === u.vendorId);
    if (!penilai.length) console.log('   (belum ada penilai yang menyimpan nilai untuk vendor ini)');
    for (const p of penilai) {
      const d = (p.data ?? {}) as Record<string, any>;
      const pres = PERTANYAAN.map((k) => d.presentation?.[k]);
      console.log(`   - ${p.namaSnapshot} [${p.status}] C: admin=${tampil(d.adminScore)} hse=${tampil(d.hseScore)} | D terisi ${pres.filter((v) => v !== undefined && v !== null && v !== '').length}/12: ${pres.map((v) => (v === undefined ? '-' : JSON.stringify(v))).join(',')}`);
    }
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
