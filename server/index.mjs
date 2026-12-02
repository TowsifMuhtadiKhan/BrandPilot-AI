import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const PORT = Number(process.env.PORT ?? 8787)
const DATA_DIR = path.join(import.meta.dirname, 'data')
const VAULT_FILE = path.join(DATA_DIR, 'vault.enc.json')
const KEY_FILE = path.join(DATA_DIR, '.vault.key')

fs.mkdirSync(DATA_DIR, { recursive: true })

// Persistent 32-byte AES-256-GCM key for encrypting per-user provider credentials at rest.
function getMasterKey() {
  if (process.env.BRANDPILOT_VAULT_KEY) {
    return crypto.createHash('sha256').update(process.env.BRANDPILOT_VAULT_KEY).digest()
  }
  if (fs.existsSync(KEY_FILE)) return Buffer.from(fs.readFileSync(KEY_FILE, 'utf8').trim(), 'hex')
  const k = crypto.randomBytes(32)
  fs.writeFileSync(KEY_FILE, k.toString('hex'), { mode: 0o600 })
  return k
}

const MASTER_KEY = getMasterKey()

function encrypt(obj) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv)
  const enc = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return { iv: iv.toString('base64'), tag: tag.toString('base64'), data: enc.toString('base64') }
}

function decrypt(box) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_KEY, Buffer.from(box.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(box.tag, 'base64'))
  const raw = Buffer.concat([decipher.update(Buffer.from(box.data, 'base64')), decipher.final()])
  return JSON.parse(raw.toString('utf8'))
}

function readVault() {
  if (!fs.existsSync(VAULT_FILE)) return {}
  try { return JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8')) } catch { return {} }
}

function writeVault(v) {
  fs.writeFileSync(VAULT_FILE, JSON.stringify(v, null, 2), { mode: 0o600 })
}

function getUserStore(userId) {
  const v = readVault()
  const entry = v[userId]
  if (!entry) return { providers: {}, social: {}, automations: [], usage: {} }
  return {
    providers: entry.enc ? decrypt(entry.enc) : {},
    social: entry.socialEnc ? decrypt(entry.socialEnc) : {},
    automations: entry.automations ?? [],
    usage: entry.usage ?? {},
  }
}

function saveUserStore(userId, providers, usage, social, automations) {
  const v = readVault()
  const prev = v[userId] ?? {}
  v[userId] = {
    enc: encrypt(providers),
    socialEnc: social !== undefined ? encrypt(social) : prev.socialEnc,
    automations: automations !== undefined ? automations : (prev.automations ?? []),
    usage,
    updatedAt: Date.now(),
  }
  writeVault(v)
}

function bumpUsage(userId, providerId, kind, rateLimited = false, tokens = 0) {
  const s = getUserStore(userId)
  const day = new Date().toISOString().slice(0, 10)
  const cur = s.usage[providerId] ?? { requests: 0, images: 0, tokens: 0, today: day, todayRequests: 0, todayImages: 0, lastUsed: null, last429At: null }
  if (cur.today !== day) {
    cur.today = day
    cur.todayRequests = 0
    cur.todayImages = 0
  }
  if (rateLimited) {
    cur.last429At = Date.now()
  } else {
    cur.requests += 1
    cur.todayRequests += 1
    cur.tokens = (cur.tokens ?? 0) + tokens
    if (kind === 'image') {
      cur.images += 1
      cur.todayImages += 1
    }
    cur.lastUsed = Date.now()
  }
  s.usage[providerId] = cur
  saveUserStore(userId, s.providers, s.usage)
}

const isNonChatModel = (id) => /(image|flux|dall-e|imagen|stable-diffusion|recraft|ideogram|midjourney|seedream|wan|kling|veo|sora|tts|whisper|embedding|audio)/i.test(String(id ?? ''))

// Never return secrets to the frontend — only safe metadata.
function publicSummary(userId) {
  const { providers, usage } = getUserStore(userId)
  const day = new Date().toISOString().slice(0, 10)
  const out = {}
  for (const [id, p] of Object.entries(providers)) {
    const u = usage[id] ?? { requests: 0, images: 0, tokens: 0, today: day, todayRequests: 0, todayImages: 0, lastUsed: null, last429At: null }
    let models = p.models ?? []
    let model = p.model ?? ''
    if (id === 'experiential') {
      const rank = (m) => { const i = PROMO_EXP_ORDER.indexOf(m); return i === -1 ? 999 : i }
      models = models.filter((m) => !isNonChatModel(m)).sort((a, b) => rank(a) - rank(b))
      if (!model || isNonChatModel(model)) model = models[0] ?? 'deepseek-v4-flash'
    }
    out[id] = {
      connected: true,
      model,
      models,
      endpoint: p.endpoint ?? '',
      accountIdMasked: p.accountId ? `${p.accountId.slice(0, 4)}…${p.accountId.slice(-4)}` : undefined,
      connectedAt: p.connectedAt,
      usage: {
        requests: u.requests ?? 0,
        images: u.images ?? 0,
        tokens: u.tokens ?? 0,
        todayRequests: u.today === day ? (u.todayRequests ?? 0) : 0,
        todayImages: u.today === day ? (u.todayImages ?? 0) : 0,
        lastUsed: u.lastUsed ?? null,
        last429At: u.last429At ?? null,
      },
    }
  }
  return out
}

const json = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

function userIdFrom(req) {
  const id = String(req.headers['x-user-id'] ?? '').trim()
  return id || 'default'
}

// --- Provider Adapters ---

const FREE_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.0-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
]
const CF_IMAGE_MODELS = [
  '@cf/black-forest-labs/flux-1-schnell',
  '@cf/stabilityai/stable-diffusion-xl-base-1.0',
  '@cf/lykon/dreamshaper-8-lcm',
]

async function fetchGeminiModels(apiKey) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`)
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error?.message ?? `Gemini API returned ${r.status}`)
  const models = (j.models ?? [])
    .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => !/(embedding|aqa|image|nano-banana|imagen|veo|tts|robotics|computer-use)/i.test(n))
  const flash = models.filter((n) => n.includes('flash')).sort((a, b) => b.localeCompare(a))
  const preferred = FREE_GEMINI_MODELS.find((m) => models.includes(m)) ?? flash[0] ?? models[0] ?? 'gemini-3.5-flash-lite'
  return { models, preferred }
}

async function testGemini(apiKey, model) {
  const checks = {}
  const t0 = Date.now()
  const { models, preferred } = await fetchGeminiModels(apiKey)
  checks.auth = { ok: true, detail: `Authenticated · ${models.length} models found` }
  const useModel = model && models.includes(model) ? model : preferred
  checks.modelAvailability = { ok: models.includes(useModel), detail: `Selected: ${useModel}` }

  const t1 = Date.now()
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(useModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with: ok' }] }], generationConfig: { maxOutputTokens: 16 } }),
    },
  )
  const j = await r.json().catch(() => ({}))
  if (!r.ok) {
    checks.textGeneration = { ok: false, detail: j.error?.message ?? `HTTP ${r.status}` }
  } else {
    const txt = j.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
    checks.textGeneration = { ok: !!txt, detail: txt ? `Responded in ${Date.now() - t1} ms` : 'Empty response' }
  }
  checks.latencyMs = Date.now() - t0
  checks.quota = { ok: r.status !== 429, detail: r.status === 429 ? 'Free-tier rate limit reached (429)' : 'Within free-tier quota' }
  return { ok: checks.auth.ok && checks.textGeneration.ok, model: useModel, models, checks }
}

async function fetchCloudflareModels(accountId, token) {
  const r = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/models/search?task=Text-to-Image`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.success === false) {
    const msg = j.errors?.[0]?.message ?? `Cloudflare API returned ${r.status}`
    throw new Error(msg)
  }
  const found = (j.result ?? []).map((m) => m.name).filter(Boolean)
  const models = found.length ? found : CF_IMAGE_MODELS
  const preferred = CF_IMAGE_MODELS.find((m) => models.includes(m)) ?? models[0]
  return { models, preferred }
}

async function testCloudflare(accountId, token, model) {
  const checks = {}
  const t0 = Date.now()
  const { models, preferred } = await fetchCloudflareModels(accountId, token)
  checks.auth = { ok: true, detail: `Token verified · ${models.length} image models` }
  const useModel = model && models.includes(model) ? model : preferred
  checks.modelAvailability = { ok: true, detail: `Selected: ${useModel}` }

  // Lightweight text-model ping or image model check
  const t1 = Date.now()
  const r = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${useModel}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'minimal geometric dot on dark background', num_steps: 2 }),
    },
  )
  if (!r.ok) {
    const j = await r.json().catch(() => ({}))
    checks.imageGeneration = { ok: false, detail: j.errors?.[0]?.message ?? `HTTP ${r.status}` }
  } else {
    checks.imageGeneration = { ok: true, detail: `Generated test image in ${Date.now() - t1} ms` }
  }
  checks.latencyMs = Date.now() - t0
  checks.quota = { ok: r.status !== 429, detail: r.status === 429 ? 'Free daily neurons exhausted' : 'Free tier (10,000 neurons/day)' }
  return { ok: checks.auth.ok && checks.imageGeneration.ok, model: useModel, models, checks }
}

async function detectLocal() {
  const out = {
    ollama: { running: false, endpoint: 'http://127.0.0.1:11434', models: [] },
    comfyui: { running: false, endpoint: 'http://127.0.0.1:8188', checkpoints: [] },
  }
  try {
    const r = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(1500) })
    if (r.ok) {
      const j = await r.json()
      out.ollama.running = true
      out.ollama.models = (j.models ?? []).map((m) => m.name)
    }
  } catch { /* not running */ }
  try {
    const r = await fetch('http://127.0.0.1:8188/object_info/CheckpointLoaderSimple', { signal: AbortSignal.timeout(1500) })
    if (r.ok) {
      const j = await r.json()
      out.comfyui.running = true
      out.comfyui.checkpoints = j?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? []
    }
  } catch { /* not running */ }
  return out
}

// --- Streaming Chat Handlers ---

async function streamGemini(res, apiKey, model, messages, onModelFallback) {
  const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const parts = []
      if (m.content) parts.push({ text: m.content })
      for (const url of m.images ?? []) {
        const match = String(url).match(/^data:([^;]+);base64,(.+)$/)
        if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } })
      }
      if (!parts.length) parts.push({ text: '' })
      return { role: m.role === 'assistant' ? 'model' : 'user', parts }
    })

  const call = (m) =>
    fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}),
          contents,
        }),
      },
    )

  let r = await call(model)
  if (r.status === 404) {
    const { models, preferred } = await fetchGeminiModels(apiKey).catch(() => ({ models: [], preferred: 'gemini-3.5-flash-lite' }))
    const candidates = [preferred, ...FREE_GEMINI_MODELS, ...models.filter((n) => n.includes('flash'))].filter((m, i, a) => m && m !== model && a.indexOf(m) === i)
    for (const next of candidates.slice(0, 4)) {
      const attempt = await call(next)
      if (attempt.ok) {
        r = attempt
        onModelFallback?.(next, models)
        break
      }
    }
  }
  if (!r.ok || !r.body) {
    const err = await r.text().catch(() => '')
    return json(res, r.status || 502, { error: err || `Gemini returned ${r.status}` })
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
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
      const t = line.trim()
      if (!t.startsWith('data:')) continue
      try {
        const j = JSON.parse(t.slice(5).trim())
        const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
        if (text) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`)
      } catch { /* ignore */ }
    }
  }
  res.write('data: [DONE]\n\n')
  res.end()
}

async function streamOpenAICompat(res, baseUrl, apiKey, model, messages, onTokens) {
  const formatted = messages.map((m) =>
    m.images?.length
      ? {
          role: m.role,
          content: [
            ...(m.content ? [{ type: 'text', text: m.content }] : []),
            ...m.images.map((url) => ({ type: 'image_url', image_url: { url } })),
          ],
        }
      : { role: m.role, content: m.content },
  )
  const r = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
    body: JSON.stringify({ model, messages: formatted, stream: true, stream_options: { include_usage: true } }),
  })
  if (!r.ok || !r.body) {
    const err = await r.text().catch(() => '')
    return json(res, r.status || 502, { error: err || `Provider returned ${r.status}` })
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let chars = 0
  let totalTokens = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const chunk = dec.decode(value, { stream: true })
    chars += chunk.length
    for (const line of chunk.split('\n')) {
      const t = line.trim()
      if (t.startsWith('data:') && t !== 'data: [DONE]') {
        try {
          const j = JSON.parse(t.slice(5).trim())
          if (j.usage?.total_tokens) totalTokens = j.usage.total_tokens
        } catch { /* ignore */ }
      }
    }
    res.write(value)
  }
  if (onTokens) onTokens(totalTokens || Math.max(20, Math.round(chars / 8)))
  res.end()
}

const PROMO_EXP_ORDER = ['deepseek-v4-flash', 'deepseek-v4.1-flash', 'gpt-6-luna', 'claude-haiku-5.5', 'claude-haiku-4.5', 'gemini-3.5-flash-lite']

async function fetchExperientialModels(apiKey) {
  const r = await fetch('https://api.experientiallabs.ai/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error?.message ?? `Experiential Labs returned ${r.status}`)
  const all = (j.data ?? []).map((m) => m.id).filter(Boolean)
  const isImage = (id) => /(image|flux|dall-e|imagen|stable-diffusion|recraft|ideogram|midjourney|seedream|wan|kling|veo|sora|tts|whisper|embedding|audio)/i.test(id)
  const rawChat = all.filter((id) => !isImage(id))
  const rank = (id) => { const i = PROMO_EXP_ORDER.indexOf(id); return i === -1 ? 999 : i }
  const models = [...rawChat].sort((a, b) => rank(a) - rank(b))
  const imageModels = all.filter((id) => /(image|flux|dall-e|imagen|seedream)/i.test(id))
  const preferred = models[0] ?? 'deepseek-v4-flash'
  return { models, imageModels, preferred }
}

async function testExperiential(apiKey, model) {
  const checks = {}
  const t0 = Date.now()
  const { models, preferred } = await fetchExperientialModels(apiKey)
  checks.auth = { ok: true, detail: `Authenticated · ${models.length} models available` }
  const useModel = model && models.includes(model) ? model : preferred
  checks.modelAvailability = { ok: models.includes(useModel), detail: `Selected: ${useModel}` }
  const t1 = Date.now()
  const r = await fetch('https://api.experientiallabs.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: useModel, messages: [{ role: 'user', content: 'Reply with: ok' }], max_tokens: 16 }),
  })
  const j = await r.json().catch(() => ({}))
  const txt = j.choices?.[0]?.message?.content ?? ''
  checks.textGeneration = { ok: r.ok && !!txt, detail: r.ok && txt ? `Responded in ${Date.now() - t1} ms` : (j.error?.message ?? `HTTP ${r.status}`) }
  checks.latencyMs = Date.now() - t0
  return { ok: checks.auth.ok && checks.textGeneration.ok, model: useModel, models, checks }
}

// --- Facebook Graph API Helpers ---

async function verifyFacebookPage(pageId, accessToken) {
  const r = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=id,name,category&access_token=${encodeURIComponent(accessToken)}`,
  )
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error(j.error?.message ?? `Facebook API returned ${r.status}`)
  return { pageId: j.id, pageName: j.name, category: j.category ?? '' }
}

async function publishToFacebookPage(pageId, accessToken, message, imageDataUrl) {
  if (imageDataUrl) {
    const m = String(imageDataUrl).match(/^data:([^;]+);base64,(.+)$/)
    if (!m) throw new Error('Invalid image format for Facebook upload')
    const blob = new Blob([Buffer.from(m[2], 'base64')], { type: m[1] })
    const form = new FormData()
    form.append('source', blob, 'poster.png')
    form.append('caption', message)
    form.append('access_token', accessToken)
    const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`, { method: 'POST', body: form })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.error) throw new Error(j.error?.message ?? `Facebook photo publish failed (${r.status})`)
    return { postId: j.post_id ?? j.id }
  }
  const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, access_token: accessToken }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error(j.error?.message ?? `Facebook feed publish failed (${r.status})`)
  return { postId: j.id }
}

async function generateTextOnce(providerId, p, systemText, userPrompt) {
  if (providerId === 'gemini') {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent?key=${encodeURIComponent(p.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        }),
      },
    )
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error?.message ?? `Gemini returned ${r.status}`)
    return (j.candidates?.[0]?.content?.parts ?? []).map((x) => x.text ?? '').join('').trim()
  }
  const baseUrl = providerId === 'ollama' ? `${p.endpoint}/v1` : p.endpoint
  const r = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {}) },
    body: JSON.stringify({
      model: p.model,
      messages: [...(systemText ? [{ role: 'system', content: systemText }] : []), { role: 'user', content: userPrompt }],
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error?.message ?? `Provider returned ${r.status}`)
  return j.choices?.[0]?.message?.content?.trim() ?? ''
}

// --- HTTP Server ---

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-User-Id')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }

  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  const uid = userIdFrom(req)

  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return json(res, 200, { ok: true, vault: 'aes-256-gcm' })
    }

    if (req.method === 'GET' && url.pathname === '/api/local/detect') {
      return json(res, 200, await detectLocal())
    }

    if (req.method === 'GET' && url.pathname === '/api/providers') {
      return json(res, 200, { providers: publicSummary(uid) })
    }

    // --- Social (Facebook Page) ---
    if (req.method === 'GET' && url.pathname === '/api/social/facebook') {
      const { social } = getUserStore(uid)
      const fb = social.facebook
      return json(res, 200, fb ? { connected: true, pageId: fb.pageId, pageName: fb.pageName, category: fb.category, connectedAt: fb.connectedAt } : { connected: false })
    }

    if (req.method === 'POST' && url.pathname === '/api/social/facebook/connect') {
      const { pageId, accessToken } = await readBody(req)
      if (!pageId?.trim() || !accessToken?.trim()) return json(res, 400, { error: 'Page ID and Page Access Token are required.' })
      const info = await verifyFacebookPage(pageId.trim(), accessToken.trim())
      const store = getUserStore(uid)
      store.social.facebook = { ...info, accessToken: accessToken.trim(), connectedAt: Date.now() }
      saveUserStore(uid, store.providers, store.usage, store.social)
      return json(res, 200, { ok: true, ...info })
    }

    if (req.method === 'POST' && url.pathname === '/api/social/facebook/disconnect') {
      const store = getUserStore(uid)
      delete store.social.facebook
      saveUserStore(uid, store.providers, store.usage, store.social)
      return json(res, 200, { ok: true })
    }

    if (req.method === 'POST' && url.pathname === '/api/social/facebook/publish') {
      const { message, imageDataUrl } = await readBody(req)
      if (!message?.trim() && !imageDataUrl) return json(res, 400, { error: 'Post message or image is required.' })
      const store = getUserStore(uid)
      const fb = store.social.facebook
      if (!fb) return json(res, 400, { error: 'Facebook Page is not connected.' })
      const out = await publishToFacebookPage(fb.pageId, fb.accessToken, message ?? '', imageDataUrl)
      return json(res, 200, { ok: true, postId: out.postId, url: `https://facebook.com/${out.postId}` })
    }

    // --- Background Automation Scheduler Sync ---
    if (req.method === 'POST' && url.pathname === '/api/automations/sync') {
      const { automations } = await readBody(req)
      const store = getUserStore(uid)
      saveUserStore(uid, store.providers, store.usage, undefined, Array.isArray(automations) ? automations : [])
      return json(res, 200, { ok: true })
    }

    if (req.method === 'GET' && url.pathname === '/api/automations') {
      const { automations } = getUserStore(uid)
      return json(res, 200, { automations })
    }

    const connectMatch = url.pathname.match(/^\/api\/providers\/([a-z0-9_-]+)\/connect$/)
    if (req.method === 'POST' && connectMatch) {
      const pid = connectMatch[1]
      const body = await readBody(req)
      const store = getUserStore(uid)
      let saved

      if (pid === 'gemini') {
        const apiKey = String(body.apiKey ?? store.providers.gemini?.apiKey ?? '').trim()
        if (!apiKey) return json(res, 400, { error: 'Gemini API key is required.' })
        const { models, preferred } = await fetchGeminiModels(apiKey)
        const model = body.model && models.includes(body.model) ? body.model : preferred
        saved = { apiKey, model, models, connectedAt: Date.now() }
      } else if (pid === 'cloudflare') {
        const accountId = String(body.accountId ?? store.providers.cloudflare?.accountId ?? '').trim()
        const apiToken = String(body.apiToken ?? store.providers.cloudflare?.apiToken ?? '').trim()
        if (!accountId || !apiToken) return json(res, 400, { error: 'Cloudflare Account ID and API token are required.' })
        const { models, preferred } = await fetchCloudflareModels(accountId, apiToken)
        const model = body.model && models.includes(body.model) ? body.model : preferred
        saved = { accountId, apiToken, model, models, connectedAt: Date.now() }
      } else if (pid === 'ollama') {
        const endpoint = String(body.endpoint ?? 'http://127.0.0.1:11434').replace(/\/$/, '')
        const r = await fetch(`${endpoint}/api/tags`, { signal: AbortSignal.timeout(2500) })
        if (!r.ok) return json(res, 502, { error: `Ollama not reachable at ${endpoint}` })
        const j = await r.json()
        const models = (j.models ?? []).map((m) => m.name)
        if (!models.length) return json(res, 400, { error: 'Ollama is running, but no models are installed. Run: ollama pull llama3.2' })
        saved = { endpoint, model: body.model && models.includes(body.model) ? body.model : models[0], models, connectedAt: Date.now() }
      } else if (pid === 'comfyui') {
        const endpoint = String(body.endpoint ?? 'http://127.0.0.1:8188').replace(/\/$/, '')
        const r = await fetch(`${endpoint}/object_info/CheckpointLoaderSimple`, { signal: AbortSignal.timeout(2500) })
        if (!r.ok) return json(res, 502, { error: `ComfyUI not reachable at ${endpoint}` })
        const j = await r.json()
        const models = j?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? []
        saved = { endpoint, model: body.model || models[0] || 'default', models, connectedAt: Date.now() }
      } else if (pid === 'experiential') {
        const apiKey = String(body.apiKey ?? store.providers.experiential?.apiKey ?? '').trim()
        if (!apiKey) return json(res, 400, { error: 'Experiential Labs API key is required.' })
        const { models, imageModels, preferred } = await fetchExperientialModels(apiKey)
        const model = body.model && models.includes(body.model) ? body.model : preferred
        saved = { endpoint: 'https://api.experientiallabs.ai/v1', apiKey, model, models, imageModels, connectedAt: Date.now() }
      } else if (pid === 'openai') {
        const endpoint = String(body.endpoint ?? 'https://api.openai.com/v1').replace(/\/$/, '')
        const apiKey = String(body.apiKey ?? store.providers.openai?.apiKey ?? '').trim()
        const model = String(body.model ?? 'gpt-4o-mini').trim()
        if (!apiKey) return json(res, 400, { error: 'API key is required.' })
        saved = { endpoint, apiKey, model, models: [model], connectedAt: Date.now() }
      } else {
        return json(res, 404, { error: `Unknown provider: ${pid}` })
      }

      store.providers[pid] = saved
      saveUserStore(uid, store.providers, store.usage)
      return json(res, 200, { ok: true, provider: publicSummary(uid)[pid] })
    }

    const testMatch = url.pathname.match(/^\/api\/providers\/([a-z0-9_-]+)\/test$/)
    if (req.method === 'POST' && testMatch) {
      const pid = testMatch[1]
      const store = getUserStore(uid)
      const p = store.providers[pid]
      if (!p) return json(res, 400, { error: `${pid} is not connected for this user.` })
      if (pid === 'gemini') return json(res, 200, await testGemini(p.apiKey, p.model))
      if (pid === 'experiential') return json(res, 200, await testExperiential(p.apiKey, p.model))
      if (pid === 'cloudflare') return json(res, 200, await testCloudflare(p.accountId, p.apiToken, p.model))
      if (pid === 'ollama') {
        const t0 = Date.now()
        const r = await fetch(`${p.endpoint}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: p.model, messages: [{ role: 'user', content: 'ok' }], max_tokens: 8 }),
        })
        return json(res, 200, { ok: r.ok, model: p.model, checks: { auth: { ok: true, detail: 'Local service' }, textGeneration: { ok: r.ok, detail: r.ok ? `Responded in ${Date.now() - t0} ms` : `HTTP ${r.status}` }, latencyMs: Date.now() - t0 } })
      }
      if (pid === 'comfyui') {
        const t0 = Date.now()
        const r = await fetch(`${p.endpoint}/system_stats`)
        return json(res, 200, { ok: r.ok, model: p.model, checks: { auth: { ok: r.ok, detail: r.ok ? 'ComfyUI reachable' : `HTTP ${r.status}` }, latencyMs: Date.now() - t0 } })
      }
      if (pid === 'openai') {
        const t0 = Date.now()
        const r = await fetch(`${p.endpoint}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}` },
          body: JSON.stringify({ model: p.model, messages: [{ role: 'user', content: 'ok' }], max_tokens: 8 }),
        })
        return json(res, 200, { ok: r.ok, model: p.model, checks: { auth: { ok: r.ok, detail: r.ok ? 'Authenticated' : `HTTP ${r.status}` }, latencyMs: Date.now() - t0 } })
      }
      return json(res, 404, { error: `Unknown provider: ${pid}` })
    }

    const discMatch = url.pathname.match(/^\/api\/providers\/([a-z0-9_-]+)\/disconnect$/)
    if (req.method === 'POST' && discMatch) {
      const store = getUserStore(uid)
      delete store.providers[discMatch[1]]
      saveUserStore(uid, store.providers, store.usage)
      return json(res, 200, { ok: true })
    }

    if (req.method === 'POST' && url.pathname === '/api/ai/chat') {
      const { provider: pid, model, messages, freeOnly = true } = await readBody(req)
      const store = getUserStore(uid)
      const p = store.providers[pid]
      if (!p) return json(res, 400, { error: `Provider "${pid}" is not connected.` })
      if (freeOnly && pid === 'openai') {
        return json(res, 403, { error: 'Free-Only Mode is enabled. Disable Free-Only Mode in Settings to use paid OpenAI API models.' })
      }
      bumpUsage(uid, pid, 'text')
      if (pid === 'gemini') {
        return await streamGemini(res, p.apiKey, model || p.model, messages, (nextModel, allModels) => {
          const cur = getUserStore(uid)
          if (cur.providers.gemini) {
            cur.providers.gemini.model = nextModel
            if (allModels.length) cur.providers.gemini.models = allModels
            saveUserStore(uid, cur.providers, cur.usage)
          }
        })
      }
      if (pid === 'experiential') {
        let useModel = model || p.model
        if (!useModel || isNonChatModel(useModel)) {
          const chatModels = (p.models ?? []).filter((m) => !isNonChatModel(m))
          useModel = chatModels.find((m) => /deepseek-v4|claude-haiku|gpt-6-luna|gemini/i.test(m)) ?? chatModels[0] ?? 'deepseek-v4-flash'
          p.model = useModel
          p.models = chatModels.length ? chatModels : p.models
          saveUserStore(uid, store.providers, store.usage)
        }
        return await streamOpenAICompat(res, 'https://api.experientiallabs.ai/v1', p.apiKey, useModel, messages, (toks) => bumpUsage(uid, pid, 'text', false, toks))
      }
      if (pid === 'ollama') return await streamOpenAICompat(res, `${p.endpoint}/v1`, '', model || p.model, messages)
      if (pid === 'openai') return await streamOpenAICompat(res, p.endpoint, p.apiKey, model || p.model, messages)
      return json(res, 400, { error: `Text chat is not routed to "${pid}".` })
    }

    if (req.method === 'POST' && url.pathname === '/api/ai/image') {
      const { provider: pid = 'cloudflare', prompt, model } = await readBody(req)
      const store = getUserStore(uid)
      const p = store.providers[pid]
      if (!p) return json(res, 400, { error: `Image provider "${pid}" is not connected.` })

      if (pid === 'experiential') {
        const useModel = model || p.imageModels?.[0] || 'chatgpt-image-latest'
        const r = await fetch('https://api.experientiallabs.ai/v1/images/generations', {
          method: 'POST',
          headers: { Authorization: `Bearer ${p.apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: useModel, prompt, n: 1, size: '1024x1024', response_format: 'b64_json' }),
        })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) return json(res, r.status, { error: j.error?.message ?? `Experiential image error (${r.status})` })
        const b64 = j.data?.[0]?.b64_json
        const remoteUrl = j.data?.[0]?.url
        const dataUrl = b64 ? `data:image/png;base64,${b64}` : remoteUrl
        if (!dataUrl) return json(res, 502, { error: 'Experiential returned no image data.' })
        bumpUsage(uid, pid, 'image')
        return json(res, 200, { dataUrl, model: useModel })
      }

      if (pid !== 'cloudflare') return json(res, 400, { error: `Image generation for "${pid}" requires workflow setup.` })

      const useModel = model || p.model || CF_IMAGE_MODELS[0]
      const r = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(p.accountId)}/ai/run/${useModel}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${p.apiToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt }),
        },
      )
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        return json(res, r.status, { error: j.errors?.[0]?.message ?? `Cloudflare image error (${r.status})` })
      }
      const ct = r.headers.get('content-type') ?? ''
      let base64
      let mime = 'image/png'
      if (ct.includes('application/json')) {
        const j = await r.json()
        base64 = j.result?.image ?? j.image
        mime = 'image/jpeg'
      } else {
        const buf = Buffer.from(await r.arrayBuffer())
        base64 = buf.toString('base64')
        if (ct.includes('jpeg')) mime = 'image/jpeg'
      }
      if (!base64) return json(res, 502, { error: 'Cloudflare returned no image data.' })
      bumpUsage(uid, pid, 'image')
      return json(res, 200, { dataUrl: `data:${mime};base64,${base64}`, model: useModel })
    }

    return json(res, 404, { error: 'Not found' })
  } catch (e) {
    return json(res, 500, { error: e.message ?? 'Internal server error' })
  }
})

server.listen(PORT, () => console.log(`BrandPilot AI backend listening on http://localhost:${PORT}`))

// Background scheduler: checks every 60s for active daily/weekly automations whose scheduled HH:MM matches local time.
setInterval(async () => {
  const now = new Date()
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const today = now.toISOString().slice(0, 10)
  const vault = readVault()
  for (const uid of Object.keys(vault)) {
    const store = getUserStore(uid)
    if (!store.automations?.length) continue
    let changed = false
    for (const a of store.automations) {
      const slots = Array.isArray(a.times) && a.times.length ? a.times : (a.time ? [a.time] : [])
      if (!a.active || a.frequency === 'manual' || !slots.includes(hhmm)) continue
      const slotKey = `${today} ${hhmm}`
      if (a.lastRunSlot === slotKey) continue
      if (a.frequency === 'weekly' && a.lastRunAt && Date.now() - a.lastRunAt < 6 * 86400_000) continue

      const pid = store.providers.gemini ? 'gemini' : store.providers.experiential ? 'experiential' : store.providers.ollama ? 'ollama' : null
      if (!pid) continue
      changed = true
      a.lastRunAt = Date.now()
      a.lastRunSlot = slotKey
      try {
        const text = await generateTextOnce(pid, store.providers[pid], a.contextText || '', a.prompt)
        bumpUsage(uid, pid, 'text')
        let postId
        let status = a.requireApproval ? 'pending_approval' : 'completed'
        if (!a.requireApproval && a.destination === 'facebook' && store.social.facebook) {
          const pub = await publishToFacebookPage(store.social.facebook.pageId, store.social.facebook.accessToken, text)
          postId = pub.postId
          status = 'published'
        }
        a.runs = [{ id: crypto.randomUUID().slice(0, 8), at: Date.now(), status, output: text, ...(postId ? { postId } : {}) }, ...(a.runs ?? [])].slice(0, 20)
      } catch (e) {
        a.runs = [{ id: crypto.randomUUID().slice(0, 8), at: Date.now(), status: 'failed', error: e.message }, ...(a.runs ?? [])].slice(0, 20)
      }
    }
    if (changed) {
      const fresh = getUserStore(uid)
      saveUserStore(uid, fresh.providers, fresh.usage, undefined, store.automations)
    }
  }
}, 60_000)
