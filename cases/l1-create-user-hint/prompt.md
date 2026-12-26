Environment:
- Gunakan TypeScript strict dan ESM.
- Project menggunakan Fastify 5.
- Buat satu file lengkap bernama `app.ts`.
- Import `Fastify` dari package `fastify`.
- Node.js built-in modules, termasuk `node:crypto`, boleh digunakan.
- Jangan import package pihak ketiga selain `fastify`.
- Export `async function buildApp()` yang mengembalikan instance Fastify.
- Jangan memanggil `listen()`; test akan menggunakan `app.inject()`.
- Pastikan tipe request body aman untuk TypeScript strict. Jangan gunakan `any`.

Semua response HTTP memakai envelope:
`{ meta: { code, status, message }, data }`.
- `meta.code` harus sama dengan HTTP status.
- `meta.status` bernilai `"success"` atau `"error"`.
- Untuk error, `data` harus `null`.

Buat endpoint berikut:

`POST /users`

Request body:
- `name` wajib berupa string.
- Panjang minimal 3 karakter.
- Jika `name` hilang, bukan string, atau kurang dari 3 karakter, balas HTTP 422 dengan envelope error.
- Jangan menerima nilai non-string sebagai nama.

Response sukses:
- HTTP 201.
- Envelope success.
- `data` berisi `{ id: string, name: string }`.
- Buat `id` menggunakan `randomUUID` dari `node:crypto`.

Implementation hints:
- Deklarasikan `buildApp` hanya SATU kali: `export async function buildApp() { ... }`. Jangan membuat wrapper.
- Route: `app.post<{ Body: CreateUser }>('/users', async (request, reply) => { ... })`
- Tipe dari `fastify` bernama `FastifyInstance`, `FastifyRequest`, `FastifyReply`.

Output:
- Keluarkan hanya satu blok kode TypeScript yang berisi seluruh isi `app.ts`.
- Jangan menulis penjelasan, contoh JSON terpisah, atau teks sebelum/sesudah blok kode.
