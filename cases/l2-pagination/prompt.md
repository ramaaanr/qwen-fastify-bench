Aturan: TypeScript strict, ESM, hanya boleh import dari "fastify". Buat satu file `app.ts` yang meng-export `async function buildApp()` yang mengembalikan instance Fastify (jangan panggil listen).
Semua response HTTP dari API yang kamu buat memakai envelope { meta: { code, status, message }, data }. meta.code sama dengan HTTP status, meta.status bernilai "success" atau "error". Saat error, data = null. Input tidak valid dibalas 422.

Endpoint: GET /items?page=&per_page= (integer, default page=1 per_page=10, page minimal 1, per_page 1 sampai 50).
Data: 25 item in-memory { id: number } dengan id 1..25.
data = { items, links: { first, last, prev, next }, meta: { current_page, per_page, total, total_pages } }
Format link: "/items?page=N&per_page=M". prev/next bernilai null jika tidak ada.

Jawabanmu harus berupa source code lengkap app.ts dalam satu blok ```typescript. Jangan menulis contoh response JSON atau penjelasan.
