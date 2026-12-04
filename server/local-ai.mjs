import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/**
 * Call local Ollama /api/chat (supports text and Qwen3-VL vision images).
 */
export async function ollamaChat({ endpoint, model, messages, jsonMode = false, timeoutMs = 60000 }) {
  const formatted = messages.map((m) => ({
    role: m.role,
    content: m.content ?? '',
    ...(m.images?.length
      ? {
          images: m.images.map((img) => String(img).replace(/^data:[^;]+;base64,/, '')),
        }
      : {}),
  }))

  const r = await fetch(`${endpoint.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model,
      messages: formatted,
      stream: false,
      ...(jsonMode ? { format: 'json' } : {}),
    }),
  })
  if (!r.ok) {
    const txt = await r.text().catch(() => '')
    throw new Error(`Ollama returned ${r.status}: ${txt.slice(0, 240)}`)
  }
  const j = await r.json()
  return {
    content: j.message?.content ?? '',
    model: j.model ?? model,
    evalCount: j.eval_count ?? 0,
  }
}

/**
 * Unload an Ollama model from VRAM (keep_alive: 0) before ComfyUI image generation.
 */
export async function ollamaUnload(endpoint, model) {
  if (!model) return
  try {
    await fetch(`${endpoint.replace(/\/$/, '')}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({ model, keep_alive: 0 }),
    })
  } catch { /* best-effort VRAM release */ }
}

/**
 * Stream an Ollama model pull with real progress callbacks.
 */
export async function ollamaPull(endpoint, model, onProgress) {
  const r = await fetch(`${endpoint.replace(/\/$/, '')}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: model, stream: true }),
  })
  if (!r.ok || !r.body) {
    throw new Error(`Ollama pull failed (${r.status})`)
  }
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        const j = JSON.parse(line)
        const pct = j.total ? Math.round((j.completed / j.total) * 100) : null
        onProgress?.({ status: j.status ?? 'pulling', completed: j.completed ?? 0, total: j.total ?? 0, pct })
        if (j.error) throw new Error(j.error)
      } catch (e) {
        if (e instanceof Error && !e.message.includes('JSON')) throw e
      }
    }
  }
}

/**
 * Build a ComfyUI API workflow for txt2img generation.
 */
export function buildComfyTxt2ImgWorkflow({ prompt, negativePrompt, checkpoint, width, height, steps, seed }) {
  return {
    '3': {
      class_type: 'KSampler',
      inputs: {
        seed,
        steps,
        cfg: 7.5,
        sampler_name: 'dpmpp_2m',
        scheduler: 'karras',
        denoise: 1,
        model: ['4', 0],
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    '4': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: checkpoint },
    },
    '5': {
      class_type: 'EmptyLatentImage',
      inputs: { width, height, batch_size: 1 },
    },
    '6': {
      class_type: 'CLIPTextEncode',
      inputs: { text: prompt, clip: ['4', 1] },
    },
    '7': {
      class_type: 'CLIPTextEncode',
      inputs: { text: negativePrompt || 'text, watermark, blurry, low quality, distorted', clip: ['4', 1] },
    },
    '8': {
      class_type: 'VAEDecode',
      inputs: { samples: ['3', 0], vae: ['4', 2] },
    },
    '9': {
      class_type: 'SaveImage',
      inputs: { filename_prefix: 'BrandPilot', images: ['8', 0] },
    },
  }
}

/**
 * Execute a real ComfyUI image generation job and return the generated image Buffer.
 */
export async function comfyGenerate({
  endpoint,
  prompt,
  negativePrompt,
  checkpoint,
  width = 1024,
  height = 1024,
  steps = 20,
  seed = Math.floor(Math.random() * 2147483647),
  timeoutMs = 180000,
  signal,
}) {
  const base = endpoint.replace(/\/$/, '')
  // Resolve checkpoint if not explicitly provided
  let ckpt = checkpoint
  if (!ckpt) {
    const info = await fetch(`${base}/object_info/CheckpointLoaderSimple`, { signal: AbortSignal.timeout(4000) })
    if (!info.ok) throw new Error(`ComfyUI unreachable at ${base} (${info.status})`)
    const j = await info.json()
    const list = j?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? []
    if (!list.length) {
      throw new Error('ComfyUI is running, but no image checkpoints are installed in ComfyUI/models/checkpoints.')
    }
    ckpt = list[0]
  }

  const workflow = buildComfyTxt2ImgWorkflow({ prompt, negativePrompt, checkpoint: ckpt, width, height, steps, seed })
  const queueRes = await fetch(`${base}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ prompt: workflow }),
  })
  if (!queueRes.ok) {
    const errTxt = await queueRes.text().catch(() => '')
    throw new Error(`ComfyUI /prompt failed (${queueRes.status}): ${errTxt.slice(0, 240)}`)
  }
  const { prompt_id: promptId } = await queueRes.json()
  if (!promptId) throw new Error('ComfyUI did not return a prompt_id')

  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (signal?.aborted) {
      await fetch(`${base}/interrupt`, { method: 'POST' }).catch(() => {})
      throw new Error('Generation cancelled by user')
    }
    await new Promise((r) => setTimeout(r, 1200))
    const histRes = await fetch(`${base}/history/${encodeURIComponent(promptId)}`, { signal: AbortSignal.timeout(5000) })
    if (!histRes.ok) continue
    const hist = await histRes.json()
    const entry = hist[promptId]
    if (!entry) continue
    if (entry.status?.status_str === 'error') {
      throw new Error(`ComfyUI execution error: ${JSON.stringify(entry.status?.messages ?? 'unknown')}`)
    }
    const outputs = entry.outputs ?? {}
    for (const nodeOut of Object.values(outputs)) {
      const img = nodeOut?.images?.[0]
      if (img?.filename) {
        const viewUrl = `${base}/view?filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(img.subfolder ?? '')}&type=${encodeURIComponent(img.type ?? 'output')}`
        const imgRes = await fetch(viewUrl)
        if (!imgRes.ok) throw new Error(`Failed to fetch ComfyUI output image (${imgRes.status})`)
        const arrBuf = await imgRes.arrayBuffer()
        return {
          buffer: Buffer.from(arrBuf),
          mime: 'image/png',
          model: ckpt,
          seed,
          promptId,
        }
      }
    }
  }
  await fetch(`${base}/interrupt`, { method: 'POST' }).catch(() => {})
  throw new Error(`ComfyUI generation timed out after ${Math.round(timeoutMs / 1000)}s`)
}

/**
 * Transcribe local audio using locally installed Whisper CLI or Python openai-whisper.
 */
export async function whisperTranscribe({ audioBase64, mimeType = 'audio/webm', language = 'en' }) {
  const ext = mimeType.includes('wav') ? 'wav' : mimeType.includes('mp3') ? 'mp3' : 'webm'
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-whisper-'))
  const audioFile = path.join(tmpDir, `input.${ext}`)
  try {
    const raw = Buffer.from(String(audioBase64).replace(/^data:[^;]+;base64,/, ''), 'base64')
    fs.writeFileSync(audioFile, raw)
    const args = [
      '-m', 'whisper', audioFile,
      '--model', 'small',
      '--language', language === 'bn-BD' ? 'bn' : 'en',
      '--output_format', 'txt',
      '--output_dir', tmpDir,
    ]
    await execFileAsync('python', args, { timeout: 60000, windowsHide: true })
    const txtFile = path.join(tmpDir, 'input.txt')
    if (!fs.existsSync(txtFile)) throw new Error('Whisper did not produce output')
    return { text: fs.readFileSync(txtFile, 'utf8').trim(), engine: 'local-whisper' }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}
