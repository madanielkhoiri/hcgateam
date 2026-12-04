'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PengaduanLayananPage } from '@/components/pengaduan-layanan/pengaduan-layanan-page';
import { getStoredUser } from '@/lib/access-control';
import type { DivisiPengaduan } from '@/lib/pengaduan-layanan-api';

export default function PengaduanTerpusatPage() {
  const router = useRouter();
  const [divisi, setDivisi] = useState<DivisiPengaduan>('GA');

  // Akun klinik provider MCU tidak mengisi aduan layanan (server juga menolak).
  useEffect(() => {
    if (getStoredUser()?.role === 'KLINIK') {
      router.replace('/dashboard');
    }
  }, [router]);

  return (
    <PengaduanLayananPage
      key={divisi}
      divisi={divisi}
      terpusat
      onPilihDivisi={setDivisi}
    />
  );
}
