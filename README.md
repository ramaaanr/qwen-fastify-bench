# qwen-bench

Benchmark coding TypeScript + Fastify untuk Qwen3.5-4B lokal (llama.cpp Vulkan).

## Prasyarat
Windows 11, Node.js 22+, Docker Desktop (menyala), llama-server di `C:\LLM\bin`.

## Menjalankan
```powershell
npm install
npm run build:image
npm run validate        # WAJIB: solution = PASS, negative = TEST_FAIL
# terminal lain:
powershell -ExecutionPolicy Bypass -File .\scripts\start-server.ps1
# terminal pertama:
npm run bench -- --case l1-create-user --runs 5
npm run bench           # semua case
npm run bench -- --think
```
Path model, sampling, dan batas token ada di `config.json`. Konfigurasi server (ngl 28, c 8192) ada di `scripts/start-server.ps1`.

## Keputusan desain
| Keputusan | Pro | Kontra |
|---|---|---|
| llama-server via HTTP | Model cukup dimuat sekali, backend bisa diganti | Server harus dijalankan terpisah |
| Test di Docker tanpa network | Kode model terisolasi | Butuh Docker Desktop |
| Seed `1000 + run` | Sampel berbeda, seed sepadan antar-model | Determinisme di GPU tidak dijamin |

## Status
PASS, TEST_FAIL, TYPE_FAIL, TEST_TIMEOUT, NO_CODE, OUTPUT_TRUNCATED, MODEL_TIMEOUT, API_ERROR, DOCKER_ERROR.
Error harness di luar run (mis. image belum ada) menghentikan proses.

## Output `results/<run-id>/`
`manifest.json` (konfigurasi, build server, hash model, ID image), `summary.json`, dan per run: `raw.json`, `src/app.ts`, `test.log`.
`pass / samples` = estimasi pass@1; `anyPass` = minimal satu lulus dari N run.
API_ERROR dan DOCKER_ERROR tidak dihitung sebagai sampel.

## Menambah case
Folder `cases/<nama>/` berisi `prompt.md`, `app.test.ts`, `solution/app.ts`, `negative/app.ts`. Lalu `npm run validate`.

## Batasan
- Test tidak masuk prompt, tetapi satu container dengan kode kandidat, jadi kode jahat masih bisa membacanya.
- Belum ada: lint, repair loop, UI, metrik RAM/GPU.
