# qwen-bench

Benchmark code generation TypeScript + Fastify untuk Qwen3.5-4B lokal melalui llama.cpp.

## Prasyarat

- Node.js 22+
- Docker tersedia dari environment tempat runner dijalankan.
- `llama-server` berjalan dan dapat diakses melalui `config.json`.
- Docker image benchmark sudah dibangun.

## Menjalankan

```bash
npm install
npm run build:image
npm run validate
```

Jalankan `llama-server` di terminal terpisah. Konfigurasi server (GPU offload, context, batch, dan port) ada di `scripts/start-server.ps1`.

Mulai dari smoke test paling sederhana:

```bash
npm run bench -- --case l0-health-check --runs 1
```

Lanjutkan ke case yang lebih kompleks:

```bash
npm run bench -- --case l1-create-user --runs 1
npm run bench -- --case l2-pagination --runs 1
```

Jalankan semua case dengan lima run:

```bash
npm run bench
```

Aktifkan thinking secara terpisah untuk eksperimen:

```bash
npm run bench -- --case l0-health-check --runs 1 --think
```

Path model, sampling, dan batas token ada di `config.json`.

## Tingkat kesulitan case

| Case | Fokus | Yang diuji |
|---|---|---|
| L0 — Health check | Smoke test Fastify | Import, factory `buildApp()`, satu route GET, response JSON |
| L1 — Create user | API dasar dengan validasi | POST, request body, validasi tipe/panjang, status code, response envelope |
| L2 — Pagination | Logika query dan pagination | Default query, batas input, slicing data, metadata, dan navigation links |

Gunakan L0 untuk memastikan model dapat menghasilkan file Fastify yang valid dan melewati harness. Gunakan L1 dan L2 untuk mengukur kemampuan implementasi API yang lebih realistis. Jangan menyamakan hasil L0 dengan kemampuan coding agent pada repository besar.

## L0-E — One-shot repair loop

L0-E menguji apakah satu siklus feedback dari compiler/test runner dapat memperbaiki kandidat yang gagal. Ini merupakan mode runner opt-in, bukan perubahan pada prompt L0 atau baseline.

Jalankan baseline dan repair dengan case, jumlah run, konfigurasi sampling, serta seed awal yang sama:

```bash
npm run bench -- --case l0-health-check --runs 5
npm run bench -- --case l0-health-check --runs 5 --repair
```

Dengan `--repair`, runner:
1. Menghasilkan kandidat awal dan menjalankan typecheck serta Vitest.
2. Jika status awal `TYPE_FAIL` atau `TEST_FAIL`, mengirim satu permintaan repair yang memuat prompt asli, kandidat sebelumnya, dan diagnostic output.
3. Menjalankan validasi sekali lagi terhadap hasil repair.
4. Menyimpan output awal dan hasil repair secara terpisah.

Repair tidak dijalankan untuk `PASS`, `NO_CODE`, `OUTPUT_TRUNCATED`, timeout, atau error infrastruktur. Maksimal satu permintaan repair dilakukan untuk setiap sampel. Seed repair deterministik, yaitu seed awal ditambah `1_000_000`.

Output repair disimpan di folder `repair/` pada setiap run. `summary.json` membedakan:
- `initialPass`: sampel yang lulus pada generasi pertama.
- `pass`: sampel yang lulus setelah seluruh alur.
- `repairedPass`: sampel yang awalnya gagal lalu lulus setelah repair.
- `repairAttempts`: jumlah sampel yang menjalani permintaan repair.

Bandingkan `initialPass`, `pass`, dan `repairedPass`, serta biaya token dan latensi dari permintaan kedua. Jangan menyimpulkan keberhasilan hanya dari `anyPass`.

## Validasi harness

`npm run test:runner` menjalankan unit test parser output dan pembentukan repair prompt.

`npm run validate` wajib dijalankan setelah menambah atau mengubah case:
- Reference solution harus menghasilkan `PASS`.
- Negative fixture harus menghasilkan `TEST_FAIL`.

Jika validasi gagal, periksa test, fixture, dan environment sebelum menjalankan benchmark model.

## Interpretasi status

- `PASS`: TypeScript dan seluruh test lulus.
- `TYPE_FAIL`: kandidat gagal dikompilasi oleh TypeScript.
- `TEST_FAIL`: kandidat berhasil dikompilasi tetapi test gagal.
- `OUTPUT_TRUNCATED`: generation berhenti karena batas token.
- `NO_CODE`: response tidak berisi fenced code block maupun raw source yang dikenali parser. Parser menerima fenced TypeScript/JavaScript dan raw source code.
- `MODEL_TIMEOUT`, `API_ERROR`: masalah request/model.
- `DOCKER_ERROR`, `TEST_TIMEOUT`: masalah eksekusi atau environment test.

## Output

Setiap run disimpan di `results/<run-id>/`:
- `manifest.json`: konfigurasi, build server, hash model, dan image ID.
- `summary.json`: ringkasan seluruh run.
- `raw.json`: request dan response generasi awal.
- `src/app.ts`: kode kandidat awal.
- `test.log`: output type-check dan Vitest awal.
- `repair/raw.json`: request dan response repair, jika repair dijalankan.
- `repair/src/app.ts`: kode hasil repair.
- `repair/test.log`: output validasi hasil repair.

`pass / samples` adalah estimasi pass@1 pada sampel yang valid. `anyPass` menunjukkan setidaknya satu run lulus. API dan Docker errors tidak dihitung sebagai sampel valid.

## Menambah case

Buat folder `cases/<nama>/` yang berisi:
- `prompt.md`
- `app.test.ts`
- `solution/app.ts`
- `negative/app.ts`

Pastikan prompt hanya berisi requirement yang memang boleh diketahui model. Simpan test dan fixture sebagai oracle evaluasi, lalu jalankan `npm run validate`.

## Batasan

- Test dan kandidat berada dalam container yang sama. Kode kandidat secara teknis dapat membaca file test; test belum benar-benar tersembunyi.
- Harness saat ini belum menyediakan lint, UI, atau metrik RAM/GPU. Repair loop dibatasi satu kali dan tidak memakai lint atau test tambahan.
