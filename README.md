# qwen-bench

Benchmark code generation TypeScript + Fastify melalui API chat-completions. Default provider adalah Qwen3.5-4B lokal melalui llama.cpp; provider lain dapat dipilih lewat `.env`.

## Prasyarat

- Node.js 22+
- Docker tersedia dari environment tempat runner dijalankan.
- `llama-server` berjalan jika menggunakan provider lokal, atau API key dan akses jaringan jika menggunakan provider hosted.
- Docker image benchmark sudah dibangun.

## Menjalankan

```bash
npm install
npm run build:image
npm run validate
```

Untuk provider llama.cpp, jalankan `llama-server` di terminal terpisah. Konfigurasi server (GPU offload, context, batch, dan port) ada di `scripts/start-server.ps1`. Provider hosted tidak memerlukan proses `llama-server`.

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

Nilai default tetap tersedia di `config.json`; konfigurasi provider/model dapat dioverride melalui `.env` atau environment variables.

## Konfigurasi provider dan model melalui .env

Runner dapat menggunakan llama.cpp lokal atau endpoint chat-completions yang kompatibel dengan OpenAI. Ganti provider, endpoint, model, API key, dan parameter request tanpa mengubah kode.

Salin template environment:

```bash
cp .env.example .env
```

Di PowerShell:

```powershell
Copy-Item .env.example .env
```

### llama.cpp lokal (default)

```dotenv
LLM_PROVIDER=llama.cpp
LLM_BASE_URL=http://127.0.0.1:8080
LLM_MODEL=qwen3.5-4b-q4_k_m
```

Untuk provider ini, default endpoint adalah `/v1/chat/completions`. Runner juga membaca `/props` secara opsional untuk menyimpan metadata build dan chat template. Pengaturan `top_k`, `cache_prompt`, dan `chat_template_kwargs.enable_thinking` mengikuti perilaku llama.cpp sebelumnya.

### NVIDIA API

Isi `.env` seperti berikut, lalu masukkan API key NVIDIA Anda:

```dotenv
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=https://integrate.api.nvidia.com/v1
LLM_CHAT_COMPLETIONS_PATH=/chat/completions
NVIDIA_API_KEY=replace-with-your-nvidia-api-key
LLM_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
LLM_MAX_TOKENS=4096
LLM_TEMPERATURE=1
LLM_TOP_P=0.95
LLM_EXTRA_BODY_JSON={"chat_template_kwargs":{"enable_thinking":false}}
```

Runner akan mengirim POST ke `https://integrate.api.nvidia.com/v1/chat/completions` dengan header `Authorization: Bearer ...`. Field `chat_template_kwargs` dikirim sebagai bagian dari JSON body. Jangan commit `.env`; file tersebut sudah masuk `.gitignore`.

### Environment variables yang tersedia

| Variable | Fungsi |
|---|---|
| `LLM_PROVIDER` | `llama.cpp` atau `openai-compatible` |
| `LLM_BASE_URL` | Base URL provider |
| `LLM_CHAT_COMPLETIONS_PATH` | Path endpoint; default mengikuti provider |
| `LLM_CHAT_COMPLETIONS_URL` | URL lengkap; override base URL + path |
| `LLM_API_KEY` | API key generik; alternatif untuk provider key |
| `NVIDIA_API_KEY` / `OPENAI_API_KEY` | API key provider |
| `LLM_MODEL` | Model ID yang dikirim ke API |
| `LLM_MODEL_PATH` | Path model lokal untuk hash manifest |
| `LLM_MAX_TOKENS` | Batas output normal |
| `LLM_MAX_TOKENS_THINKING` | Batas output saat menjalankan `--think` |
| `LLM_TEMPERATURE`, `LLM_TOP_P`, `LLM_TOP_K` | Sampling override |
| `LLM_REQUEST_TIMEOUT_MS` | Timeout request ke model |
| `LLM_SEND_SEED` | Mengirim seed deterministik (default `true`) |
| `LLM_EXTRA_BODY_JSON` | JSON object untuk parameter khusus provider |
| `LLM_PROPS_URL` | Endpoint metadata opsional; nilai `none` menonaktifkannya |

Prioritas konfigurasi: environment variable dari shell, lalu `.env`, lalu nilai default dari `config.json`. API key tidak ditulis ke manifest; hanya status apakah API key dikonfigurasi. Untuk provider OpenAI-compatible, field khusus vendor dapat ditambahkan melalui `LLM_EXTRA_BODY_JSON`. Field khusus llama.cpp seperti `cache_prompt` dan `top_k` tidak otomatis dikirim ke provider eksternal.

Untuk menguji benchmark menggunakan NVIDIA:

```bash
npm run test:runner
npm run bench -- --case l1-create-user --runs 1
npm run bench -- --case l1-create-user --runs 1 --repair
```

## Tingkat kesulitan case

| Case | Fokus | Yang diuji |
|---|---|---|
| L0 — Health check | Smoke test Fastify | Import, factory `buildApp()`, satu route GET, response JSON |
| L1 — Create user | API dasar dengan validasi | POST, request body, validasi tipe/panjang, status code, response envelope |
| L1-Hint — Create user with hints | Eksperimen prompt engineering L1 | Oracle test sama dengan L1; prompt ditambah petunjuk struktur `buildApp`, route generic `CreateUser`, dan tipe Fastify |
| L2 — Pagination | Logika query dan pagination | Default query, batas input, slicing data, metadata, dan navigation links |

### Eksperimen prompt hint L1

Case `l1-create-user-hint` memakai test, reference behavior, dan negative fixture yang sama dengan `l1-create-user`. Satu-satunya variabel eksperimen yang dimaksudkan berbeda adalah prompt: case hint menambahkan petunjuk agar model mendeklarasikan `buildApp` satu kali, menggunakan `app.post<{ Body: CreateUser }>(...)`, serta mengenali tipe `FastifyInstance`, `FastifyRequest`, dan `FastifyReply`.

Bandingkan kedua case menggunakan model, konfigurasi sampling, dan jumlah run yang sama. Seed tiap pasangan run sama karena runner menggunakan seed berdasarkan nomor run:

```bash
npm run bench -- --case l1-create-user --runs 20
npm run bench -- --case l1-create-user-hint --runs 20
```

Untuk menguji workflow repair secara terpisah:

```bash
npm run bench -- --case l1-create-user --runs 20 --repair
npm run bench -- --case l1-create-user-hint --runs 20 --repair
```

Bandingkan `initialPass` untuk mengukur pengaruh hint terhadap generasi pertama, lalu `pass` dan `repairedPass` untuk mengukur dampaknya ketika repair diaktifkan. Jangan ubah test oracle atau parameter sampling di tengah pasangan eksperimen.

Gunakan L0 untuk memastikan model dapat menghasilkan file Fastify yang valid dan melewati harness. Gunakan L1 dan L2 untuk mengukur kemampuan implementasi API yang lebih realistis. Jangan menyamakan hasil L0 dengan kemampuan coding agent pada repository besar.

## L0-E — Sequential two-attempt repair loop

L0-E menguji apakah feedback compiler/test runner dapat memperbaiki kandidat yang gagal. Fitur ini opt-in melalui `--repair`, bukan perubahan pada prompt case atau baseline.

Jalankan baseline dan repair dengan case, jumlah run, konfigurasi sampling, serta seed awal yang sama:

```bash
npm run bench -- --case l0-health-check --runs 5
npm run bench -- --case l0-health-check --runs 5 --repair
```

Dengan `--repair`, runner:
1. Menghasilkan kandidat awal dan menjalankan typecheck serta Vitest.
2. Jika status awal `TYPE_FAIL` atau `TEST_FAIL`, mengirim repair attempt pertama dengan prompt asli, kandidat awal, dan diagnostic output.
3. Memvalidasi hasil attempt pertama. Jika masih `TYPE_FAIL` atau `TEST_FAIL`, attempt kedua menerima **kode hasil attempt pertama** dan **diagnostic terbaru**.
4. Menghentikan repair segera setelah `PASS`, atau jika respons model tidak menghasilkan kode yang bisa divalidasi, terjadi timeout, atau terjadi error API/infrastruktur.
5. Mempertahankan artefak setiap attempt secara terpisah.

Maksimal dua permintaan repair dilakukan untuk setiap sampel. Repair tidak dijalankan untuk `PASS`, `NO_CODE`, `OUTPUT_TRUNCATED`, timeout, atau error infrastruktur. Seed repair deterministik: attempt pertama memakai seed awal + `1_000_000`, attempt kedua memakai seed awal + `2_000_000`.

Output disimpan di `repair/attempt-1/` dan `repair/attempt-2/`, masing-masing berisi request/response `raw.json`, kode `src/app.ts`, dan `test.log` ketika file berhasil dihasilkan dan divalidasi. `repairHistory` pada tiap record menyimpan status, seed, prompt hash, token usage, serta waktu setiap attempt.

Ringkasan:
- `initialPass`: sampel yang lulus pada generasi pertama.
- `pass`: sampel yang lulus setelah seluruh alur.
- `repairedPass`: sampel yang awalnya gagal lalu lulus setelah repair.
- `repairAttempts`: jumlah sampel yang menjalani repair (bukan jumlah request).
- `repairRequests`: total permintaan repair yang benar-benar dicoba di seluruh sampel.

Bandingkan initial pass rate, final pass rate, recovery rate, token overhead, dan latensi. Jangan menyimpulkan keberhasilan hanya dari `anyPass`.

## Validasi harness

`npm run test:runner` menjalankan unit test parser output, repair prompt, pemuatan environment, dan pembentukan request provider.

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
- `manifest.json`: konfigurasi, build server, hash model, image ID, dan maksimal jumlah repair attempt.
- `summary.json`: ringkasan seluruh run dan histori hasil repair.
- `raw.json`: request dan response generasi awal.
- `src/app.ts`: kode kandidat awal.
- `test.log`: output type-check dan Vitest awal.
- `repair/attempt-1/raw.json` dan `repair/attempt-2/raw.json`: request dan response setiap attempt yang dicoba.
- `repair/attempt-N/src/app.ts`: kode hasil attempt.
- `repair/attempt-N/test.log`: output validasi hasil attempt.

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
- Harness saat ini belum menyediakan lint, UI, atau metrik RAM/GPU. Repair loop dibatasi maksimal dua kali dan tidak memakai lint atau test tambahan.
