// Kode unik MCU per tahun: INISIAL-NRP-YY (mis. MMK-260207-27 untuk
// M. MADANIEL KHOIRI, NRP 260207, MCU 2027). Inisial = huruf depan tiap
// kata nama, maksimal 3 huruf. Bila karyawan yang sama sudah punya kode di
// tahun itu, berikutnya diberi akhiran -2, -3, dst.
import type { PrismaService } from '../prisma/prisma.service';

export function inisialNama(nama: string): string {
  const huruf = nama
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((kata) => kata[0])
    .join('');
  return huruf || 'X';
}

export function kodeDasarMcu(nama: string, nik: string, tanggalMcu: Date): string {
  const tahun = String(tanggalMcu.getUTCFullYear() % 100).padStart(2, '0');
  return `${inisialNama(nama)}-${nik.trim()}-${tahun}`;
}

export async function kodeMcuTersedia(
  prisma: Pick<PrismaService, 'jadwalMcu'>,
  karyawan: { nama: string; nik: string },
  tanggalMcu: Date,
  kecualiJadwalId?: number,
): Promise<string> {
  const dasar = kodeDasarMcu(karyawan.nama, karyawan.nik, tanggalMcu);
  const terpakai = await prisma.jadwalMcu.findMany({
    where: {
      kodeMcu: { startsWith: dasar },
      ...(kecualiJadwalId ? { id: { not: kecualiJadwalId } } : {}),
    },
    select: { kodeMcu: true },
  });
  const set = new Set(terpakai.map((j) => j.kodeMcu));
  if (!set.has(dasar)) return dasar;
  for (let n = 2; ; n++) {
    const kode = `${dasar}-${n}`;
    if (!set.has(kode)) return kode;
  }
}
