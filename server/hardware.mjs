import os from 'node:os'
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function runCmd(cmd, args, timeout = 3000) {
  try {
    const { stdout } = await execFileAsync(cmd, args, { timeout, windowsHide: true })
    return { ok: true, stdout: stdout.trim() }
  } catch (e) {
    return { ok: false, stdout: '', error: String(e?.message ?? e) }
  }
}

async function detectGpu() {
  // Try NVIDIA first for accurate VRAM & utilization
  const nv = await runCmd('nvidia-smi', ['--query-gpu=name,memory.total,memory.used,utilization.gpu,driver_version', '--format=csv,noheader,nounits'])
  if (nv.ok && nv.stdout) {
    const line = nv.stdout.split('\n')[0]
    const [name, memTotal, memUsed, util, driver] = line.split(',').map((s) => s.trim())
    const vramGb = Math.round((Number(memTotal) / 1024) * 10) / 10
    return {
      vendor: 'NVIDIA',
      model: name,
      vramGb,
      vramUsedGb: Math.round((Number(memUsed) / 1024) * 10) / 10,
      utilizationPct: Number(util) || 0,
      driverVersion: driver,
      cudaSupported: true,
      directmlSupported: true,
    }
  }

  // Fallback: Windows WMI Win32_VideoController
  if (process.platform === 'win32') {
    const ps = await runCmd('powershell', [
      '-NoProfile',
      '-Command',
      'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM,DriverVersion | ConvertTo-Json -Compress',
    ], 4000)
    if (ps.ok && ps.stdout) {
      try {
        const parsed = JSON.parse(ps.stdout)
        const list = Array.isArray(parsed) ? parsed : [parsed]
        const primary = list.find((g) => !/microsoft basic|virtual/i.test(g.Name ?? '')) ?? list[0]
        if (primary) {
          const name = String(primary.Name ?? 'Unknown GPU')
          const vramGb = primary.AdapterRAM ? Math.round((Number(primary.AdapterRAM) / (1024 ** 3)) * 10) / 10 : 0
          const vendor = /nvidia/i.test(name) ? 'NVIDIA' : /radeon|amd/i.test(name) ? 'AMD' : /intel/i.test(name) ? 'Intel' : 'Other'
          return {
            vendor,
            model: name,
            vramGb,
            vramUsedGb: null,
            utilizationPct: null,
            driverVersion: String(primary.DriverVersion ?? ''),
            cudaSupported: vendor === 'NVIDIA',
            directmlSupported: vendor === 'AMD' || vendor === 'Intel' || vendor === 'NVIDIA',
          }
        }
      } catch { /* ignore parse errors */ }
    }
  }

  return {
    vendor: 'CPU-Only',
    model: 'No discrete GPU detected',
    vramGb: 0,
    vramUsedGb: null,
    utilizationPct: null,
    driverVersion: '',
    cudaSupported: false,
    directmlSupported: false,
  }
}

async function detectDisk() {
  try {
    const stat = fs.statfsSync(import.meta.dirname)
    const totalGb = Math.round((stat.bsize * stat.blocks) / (1024 ** 3))
    const freeGb = Math.round((stat.bsize * stat.bavail) / (1024 ** 3))
    return { totalGb, freeGb, usedGb: totalGb - freeGb }
  } catch {
    return { totalGb: 0, freeGb: 0, usedGb: 0 }
  }
}

function getCpuUsageSample() {
  const cpus = os.cpus()
  let idle = 0
  let total = 0
  for (const c of cpus) {
    for (const t of Object.values(c.times)) total += t
    idle += c.times.idle
  }
  return { idle, total, count: cpus.length, model: cpus[0]?.model ?? 'Unknown CPU' }
}

let prevCpu = getCpuUsageSample()
export function sampleCpuPercent() {
  const cur = getCpuUsageSample()
  const idleDiff = cur.idle - prevCpu.idle
  const totalDiff = cur.total - prevCpu.total
  prevCpu = cur
  if (totalDiff <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)))
}

export async function detectEngines(config) {
  const ollamaEndpoint = config?.OLLAMA_ENDPOINT ?? 'http://127.0.0.1:11434'
  const comfyEndpoint = config?.COMFYUI_ENDPOINT ?? 'http://127.0.0.1:8188'

  const out = {
    ollama: { installed: false, running: false, endpoint: ollamaEndpoint, models: [], activeModels: [] },
    comfyui: { installed: false, running: false, endpoint: comfyEndpoint, checkpoints: [] },
    whisper: { installed: false, method: null },
    python: { installed: false, version: null },
  }

  // Check CLI availability
  const [pyCheck, ollamaBin, whisperBin] = await Promise.all([
    runCmd('python', ['--version']),
    runCmd('where.exe', ['ollama']),
    runCmd('where.exe', ['whisper']),
  ])
  if (pyCheck.ok) {
    out.python = { installed: true, version: pyCheck.stdout }
  }
  if (ollamaBin.ok) out.ollama.installed = true
  if (whisperBin.ok) {
    out.whisper = { installed: true, method: 'cli' }
  } else if (pyCheck.ok) {
    const pyWhisper = await runCmd('python', ['-c', 'import whisper; print("ok")'], 2500)
    if (pyWhisper.ok && pyWhisper.stdout.includes('ok')) {
      out.whisper = { installed: true, method: 'python-whisper' }
    }
  }

  // Check live Ollama HTTP
  try {
    const r = await fetch(`${ollamaEndpoint}/api/tags`, { signal: AbortSignal.timeout(1500) })
    if (r.ok) {
      const j = await r.json()
      out.ollama.installed = true
      out.ollama.running = true
      out.ollama.models = (j.models ?? []).map((m) => m.name)
    }
  } catch { /* offline */ }

  if (out.ollama.running) {
    try {
      const r = await fetch(`${ollamaEndpoint}/api/ps`, { signal: AbortSignal.timeout(1200) })
      if (r.ok) {
        const j = await r.json()
        out.ollama.activeModels = (j.models ?? []).map((m) => m.name)
      }
    } catch { /* ignore */ }
  }

  // Check live ComfyUI HTTP
  try {
    const r = await fetch(`${comfyEndpoint}/object_info/CheckpointLoaderSimple`, { signal: AbortSignal.timeout(1500) })
    if (r.ok) {
      const j = await r.json()
      out.comfyui.installed = true
      out.comfyui.running = true
      out.comfyui.checkpoints = j?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? []
    }
  } catch { /* offline */ }

  return out
}

export function recommendModels(hw) {
  const vram = hw.gpu.vramGb || 0
  const ram = hw.ram.totalGb || 0
  const isNvidia = hw.gpu.cudaSupported

  const textModel = ram >= 24 || vram >= 8 ? 'qwen3:8b' : 'qwen3:4b'
  const visionModel = 'qwen3-vl:4b'

  let imageModel = 'Stable Diffusion 1.5'
  let imageReason = 'Recommended for 4GB VRAM / AMD DirectML or CPU fallback'
  let executionMode = 'CPU Fallback'

  if (isNvidia && vram >= 12) {
    imageModel = 'Z-Image-Turbo'
    imageReason = '12GB+ NVIDIA CUDA VRAM supports fast Z-Image-Turbo & Qwen-Image'
    executionMode = 'NVIDIA CUDA'
  } else if (isNvidia && vram >= 8) {
    imageModel = 'Z-Image-Turbo'
    imageReason = '8GB NVIDIA CUDA VRAM supports Z-Image-Turbo & SDXL'
    executionMode = 'NVIDIA CUDA'
  } else if (isNvidia && vram >= 6) {
    imageModel = 'Stable Diffusion XL'
    imageReason = '6GB NVIDIA VRAM — SDXL recommended as lower-resource option'
    executionMode = 'NVIDIA CUDA'
  } else if (hw.gpu.directmlSupported && vram >= 4) {
    imageModel = 'Stable Diffusion 1.5'
    imageReason = `${hw.gpu.model} (${vram}GB VRAM) — DirectML / SD 1.5 recommended; large models will be slow or OOM`
    executionMode = `${hw.gpu.vendor} DirectML / CPU`
  }

  return {
    executionMode,
    textModel,
    visionModel,
    imageModel,
    imageEditModel: isNvidia && vram >= 12 ? 'Qwen-Image-Edit-2511' : 'SD 1.5 Inpaint',
    voiceModel: 'whisper-small',
    imageReason,
    cpuFallbackWarning:
      !isNvidia || vram < 6
        ? 'Your GPU is not NVIDIA CUDA or has <= 4GB VRAM. Image generation will use DirectML or CPU fallback and will be slower. Cloud APIs remain disabled in LOCAL_ONLY mode.'
        : null,
  }
}

export async function inspectHardware(config) {
  const totalRamGb = Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10
  const freeRamGb = Math.round((os.freemem() / (1024 ** 3)) * 10) / 10
  const [gpu, disk, engines] = await Promise.all([detectGpu(), detectDisk(), detectEngines(config)])
  const hw = {
    os: { platform: process.platform, release: os.release(), arch: os.arch(), hostname: os.hostname() },
    cpu: { model: os.cpus()[0]?.model ?? 'Unknown', cores: os.cpus().length, utilizationPct: sampleCpuPercent() },
    ram: { totalGb: totalRamGb, freeGb: freeRamGb, usedGb: Math.round((totalRamGb - freeRamGb) * 10) / 10 },
    gpu,
    disk,
    engines,
    checkedAt: Date.now(),
  }
  return { ...hw, recommendations: recommendModels(hw) }
}

export function buildWindowsSetupScript(hw) {
  const rec = hw.recommendations
  const comfyFlag = hw.gpu.cudaSupported ? '' : '--cpu'
  const torchSetup = hw.gpu.cudaSupported
    ? 'pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu124'
    : 'pip install torch torchvision torchaudio'
  return `# BrandPilot AI — Local-First Windows Setup Script
# Detected Hardware: ${hw.cpu.model} | ${hw.ram.totalGb} GB RAM | GPU: ${hw.gpu.model} (${hw.gpu.vramGb} GB)
# Recommended Models: Text=${rec.textModel}, Vision=${rec.visionModel}, Image=${rec.imageModel}

$ErrorActionPreference = "Stop"
Write-Host "=== BrandPilot AI Local Setup ===" -ForegroundColor Green

# 1. Install Ollama if missing and refresh PATH
if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
  Write-Host "Installing Ollama via winget..." -ForegroundColor Cyan
  winget install Ollama.Ollama --accept-package-agreements --accept-source-agreements
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
}
$OllamaExe = if (Get-Command ollama -ErrorAction SilentlyContinue) { "ollama" } else { "$env:LOCALAPPDATA\\Programs\\Ollama\\ollama.exe" }

# Ensure Ollama daemon is running before pulling
try { Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 | Out-Null } catch {
  Write-Host "Starting Ollama background service..." -ForegroundColor Cyan
  Start-Process -FilePath $OllamaExe -ArgumentList "serve" -WindowStyle Hidden
  Start-Sleep -Seconds 3
}

# 2. Pull recommended local language & vision models
Write-Host "Pulling ${rec.textModel} and ${rec.visionModel}..." -ForegroundColor Cyan
& $OllamaExe pull ${rec.textModel}
& $OllamaExe pull ${rec.visionModel}

# 3. Install Local Whisper (Python)
if (Get-Command python -ErrorAction SilentlyContinue) {
  Write-Host "Installing openai-whisper for local voice transcription..." -ForegroundColor Cyan
  python -m pip install --upgrade openai-whisper
}

# 4. ComfyUI Setup (Local Image Generation)
$ComfyDir = "$env:USERPROFILE\\BrandPilot-ComfyUI"
if (-not (Test-Path $ComfyDir)) {
  Write-Host "Cloning ComfyUI into $ComfyDir..." -ForegroundColor Cyan
  git clone https://github.com/Comfy-Org/ComfyUI.git $ComfyDir
}
Push-Location $ComfyDir
if (-not (Test-Path ".venv")) {
  Write-Host "Creating ComfyUI Python virtual environment..." -ForegroundColor Cyan
  python -m venv .venv
}
& ".venv\\Scripts\\Activate.ps1"
${torchSetup}
pip install -r requirements.txt

# 5. Download starter SD 1.5 checkpoint if checkpoints folder is empty
$CkptDir = "$ComfyDir\\models\\checkpoints"
New-Item -ItemType Directory -Force -Path $CkptDir | Out-Null
if ((Get-ChildItem $CkptDir -Filter "*.safetensors").Count -eq 0) {
  Write-Host "Downloading Stable Diffusion 1.5 starter checkpoint (~2GB)..." -ForegroundColor Cyan
  Invoke-WebRequest -Uri "https://huggingface.co/Comfy-Org/stable-diffusion-v1-5-archive/resolve/main/v1-5-pruned-emaonly-fp16.safetensors" -OutFile "$CkptDir\\v1-5-pruned-emaonly-fp16.safetensors"
}
Pop-Location

Write-Host "Start ComfyUI with: cd $ComfyDir; .venv\\Scripts\\python.exe main.py ${comfyFlag}" -ForegroundColor Yellow
Write-Host "Setup complete!" -ForegroundColor Green
`
}
