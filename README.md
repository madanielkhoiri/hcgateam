# HCGA CONNECT

Portal internal untuk mendukung layanan Human Capital & General Affair (HCGA) dan operasional Civil dalam satu aplikasi.

## Struktur project

- `backend/` — REST API dan layanan aplikasi berbasis NestJS, Prisma, dan PostgreSQL.
- `frontend/` — antarmuka web berbasis Next.js dan React.

## Menjalankan aplikasi lokal

Siapkan Node.js, PostgreSQL, dan konfigurasi environment backend sesuai kebutuhan aplikasi. Jalankan backend dan frontend di terminal terpisah:

```bash
cd backend
npm install
npm run start:dev
```

```bash
cd frontend
npm install
npm run dev
```

Frontend berjalan pada port Next.js default. Alamat API dikonfigurasi melalui `NEXT_PUBLIC_API_URL`.

## Build

```bash
cd backend && npm run build
cd frontend && npm run build
```
