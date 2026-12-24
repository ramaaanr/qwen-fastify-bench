$model = "C:\LLM\models\Qwen3.5-4B\Qwen3.5-4B-Q4_K_M.gguf"
& "C:\LLM\bin\llama-server.exe" -m $model -ngl 28 -t 6 -c 8192 -b 128 -ub 64 -np 1 -fa off -ctk f16 -ctv f16 --jinja --host 127.0.0.1 --port 8080
