# BrandPilot AI — Local-First Windows Setup & Operation Guide

## Architecture Overview

BrandPilot AI runs in strict **Local-First Mode** (`AI_MODE=LOCAL_ONLY`, `ALLOW_PAID_PROVIDERS=false`, `CLOUD_FALLBACK=false`, `LOCAL_STORAGE=true`).

- **Backend**: Node.js (`server/index.mjs`) with built-in SQLite (`server/db.mjs` -> `server/data/brandpilot.sqlite`) and local asset storage (`server/data/assets/`).
- **Text & Vision**: Local **Ollama** (`qwen3:4b` / `qwen3:8b` for creative planning, `qwen3-vl:4b` for visual quality control).
- **Image Generation**: Local **ComfyUI** (`Z-Image-Turbo`, `Qwen-Image`, `SDXL`, or `SD 1.5` depending on detected GPU VRAM).
- **Voice**: Local **Whisper** (`openai-whisper`) with browser SpeechRecognition fallback.
- **Poster Composition**: Deterministic Fabric.js + HTML5 Canvas layer engine supporting **Bengali** (`Noto Sans Bengali`, `Hind Siliguri`) and **English** typography.

## Installation on Windows

1. Open **Settings -> Local AI Server** inside BrandPilot AI.
2. Review the detected **PC Hardware & Recommendations** card.
3. Click **Download Windows Setup Script (.ps1)** and run it in PowerShell:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\brandpilot-local-setup.ps1
   ```
4. Start the backend and frontend:
   ```powershell
   node server/index.mjs
   cd web && npm run dev
   ```
5. Once models are downloaded, core text and poster generation run completely offline.
