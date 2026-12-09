// Kode unik MCU per tahun: NRP-YY (mis. 30000020-26). Bila karyawan yang
// sama sudah punya kode di tahun itu, berikutnya diberi akhiran -2, -3, dst.
import type { PrismaService } from '../prisma/prisma.service';

export function kodeDasarMcu(nik: string, tanggalMcu: Date): string {
  const tahun = String(tanggalMcu.getUTCFullYear() % 100).padStart(2, '0');
  return `${nik.trim()}-${tahun}`;
}

export async function kodeMcuTersedia(
  prisma: Pick<PrismaService, 'jadwalMcu'>,
  nik: string,
  tanggalMcu: Date,
  kecualiJadwalId?: number,
): Promise<string> {
  const dasar = kodeDasarMcu(nik, tanggalMcu);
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
