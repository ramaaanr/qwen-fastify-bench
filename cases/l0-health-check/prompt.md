Buat satu file TypeScript bernama `app.ts`.

Persyaratan:
1. Import `Fastify` dari package `fastify`.
2. Export `async function buildApp()`.
3. Fungsi tersebut harus membuat dan mengembalikan instance Fastify.
4. Daftarkan satu endpoint: `GET /health`.
5. Endpoint harus membalas HTTP 200 dengan JSON tepat: `{ "status": "ok" }`.
6. Jangan memanggil `listen()`.
7. Tidak perlu database, validasi request, custom error handler, plugin, atau package lain.

Keluarkan hanya satu blok kode TypeScript lengkap untuk isi `app.ts`. Jangan sertakan penjelasan.
