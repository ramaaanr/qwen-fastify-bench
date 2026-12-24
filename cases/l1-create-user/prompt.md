Aturan: TypeScript strict, ESM, hanya boleh import dari "fastify". Buat satu file `app.ts` yang meng-export `async function buildApp()` yang mengembalikan instance Fastify (jangan panggil listen).
Balas hanya dengan satu blok kode typescript.
Semua response memakai envelope { meta: { code, status, message }, data }. meta.code sama dengan HTTP status, meta.status bernilai "success" atau "error". Saat error, data = null. Input tidak valid dibalas 422.

Endpoint: POST /users, body { name: string (minimal 3 karakter), wajib }.
Sukses: 201, data = { id: string, name: string }.
