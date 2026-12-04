import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const DATA_DIR = path.join(import.meta.dirname, 'data')
export const ASSETS_DIR = path.join(DATA_DIR, 'assets')
const DB_FILE = path.join(DATA_DIR, 'brandpilot.sqlite')

fs.mkdirSync(DATA_DIR, { recursive: true })
fs.mkdirSync(ASSETS_DIR, { recursive: true })

export const db = new DatabaseSync(DB_FILE)
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

db.exec(`
  CREATE TABLE IF NOT EXISTS local_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS brand_profiles (
    project_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    project_id TEXT,
    thread_id TEXT,
    kind TEXT NOT NULL,
    status TEXT NOT NULL,
    stage INTEGER NOT NULL DEFAULT 1,
    stage_label TEXT NOT NULL DEFAULT '',
    progress INTEGER NOT NULL DEFAULT 0,
    payload TEXT NOT NULL,
    result TEXT,
    error TEXT,
    seed INTEGER,
    model TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    started_at INTEGER,
    finished_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS poster_versions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    project_id TEXT,
    thread_id TEXT,
    parent_id TEXT,
    title TEXT NOT NULL,
    prompt TEXT NOT NULL,
    negative_prompt TEXT,
    seed INTEGER,
    model TEXT,
    workflow_version TEXT,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    quality_score REAL,
    quality_report TEXT,
    layers TEXT,
    asset_path TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    project_id TEXT,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    file_path TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    metadata TEXT,
    created_at INTEGER NOT NULL
  );
`)

// Default zero-paid-service configuration
const DEFAULT_CONFIG = {
  AI_MODE: 'HYBRID_KEYS',
  ALLOW_PAID_PROVIDERS: 'false',
  CLOUD_FALLBACK: 'true',
  LOCAL_STORAGE: 'true',
  OLLAMA_ENDPOINT: 'http://127.0.0.1:11434',
  COMFYUI_ENDPOINT: 'http://127.0.0.1:8188',
  DEFAULT_RESOLUTION: '1024x1024',
  DEFAULT_STEPS: '20',
  GENERATION_TIMEOUT_MS: '180000',
  STORAGE_LIMIT_MB: '4096',
  ALLOW_LAN_ACCESS: 'false',
}

const insertCfg = db.prepare('INSERT OR IGNORE INTO local_config (key, value) VALUES (?, ?)')
for (const [k, v] of Object.entries(DEFAULT_CONFIG)) {
  insertCfg.run(k, v)
}

// Recover any jobs that were mid-flight when the server last stopped.
// Never mark interrupted jobs as completed.
db.prepare(`
  UPDATE jobs
  SET status = 'queued',
      stage_label = 'Recovered after server restart — queued to resume',
      updated_at = ?
  WHERE status = 'running'
`).run(Date.now())

export function getLocalConfig() {
  const rows = db.prepare('SELECT key, value FROM local_config').all()
  const out = { ...DEFAULT_CONFIG }
  for (const r of rows) out[r.key] = r.value
  return {
    AI_MODE: out.AI_MODE,
    ALLOW_PAID_PROVIDERS: out.ALLOW_PAID_PROVIDERS === 'true',
    CLOUD_FALLBACK: out.CLOUD_FALLBACK === 'true',
    LOCAL_STORAGE: out.LOCAL_STORAGE === 'true',
    OLLAMA_ENDPOINT: out.OLLAMA_ENDPOINT,
    COMFYUI_ENDPOINT: out.COMFYUI_ENDPOINT,
    DEFAULT_RESOLUTION: out.DEFAULT_RESOLUTION,
    DEFAULT_STEPS: Number(out.DEFAULT_STEPS) || 20,
    GENERATION_TIMEOUT_MS: Number(out.GENERATION_TIMEOUT_MS) || 180000,
    STORAGE_LIMIT_MB: Number(out.STORAGE_LIMIT_MB) || 4096,
    ALLOW_LAN_ACCESS: out.ALLOW_LAN_ACCESS === 'true',
  }
}

export function updateLocalConfig(patch) {
  const upsert = db.prepare('INSERT INTO local_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  for (const [k, v] of Object.entries(patch)) {
    if (k in DEFAULT_CONFIG && v !== undefined) {
      upsert.run(k, String(v))
    }
  }
  return getLocalConfig()
}

// --- Brand Profiles ---

export function getBrandProfile(projectId) {
  const row = db.prepare('SELECT * FROM brand_profiles WHERE project_id = ?').get(projectId)
  if (!row) return null
  return { projectId: row.project_id, userId: row.user_id, ...JSON.parse(row.data), updatedAt: row.updated_at }
}

export function saveBrandProfile(projectId, userId, profile) {
  const now = Date.now()
  db.prepare(`
    INSERT INTO brand_profiles (project_id, user_id, data, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(project_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
  `).run(projectId, userId, JSON.stringify(profile), now)
  return getBrandProfile(projectId)
}

export function listBrandProfiles(userId) {
  const rows = db.prepare('SELECT * FROM brand_profiles WHERE user_id = ? ORDER BY updated_at DESC').all(userId)
  return rows.map((r) => ({ projectId: r.project_id, userId: r.user_id, ...JSON.parse(r.data), updatedAt: r.updated_at }))
}

// --- Persistent Job Queue ---

function mapJob(row) {
  if (!row) return null
  return {
    id: row.id,
    userId: row.user_id,
    projectId: row.project_id,
    threadId: row.thread_id,
    kind: row.kind,
    status: row.status,
    stage: row.stage,
    stageLabel: row.stage_label,
    progress: row.progress,
    payload: JSON.parse(row.payload),
    result: row.result ? JSON.parse(row.result) : null,
    error: row.error ?? null,
    seed: row.seed ?? null,
    model: row.model ?? null,
    attempts: row.attempts,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startedAt: row.started_at ?? null,
    finishedAt: row.finished_at ?? null,
  }
}

export function createJob(job) {
  const now = Date.now()
  db.prepare(`
    INSERT INTO jobs (id, user_id, project_id, thread_id, kind, status, stage, stage_label, progress, payload, seed, model, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    job.id,
    job.userId,
    job.projectId ?? null,
    job.threadId ?? null,
    job.kind,
    job.status ?? 'queued',
    job.stage ?? 1,
    job.stageLabel ?? 'Queued',
    job.progress ?? 0,
    JSON.stringify(job.payload ?? {}),
    job.seed ?? null,
    job.model ?? null,
    now,
    now,
  )
  return getJob(job.id)
}

export function getJob(id) {
  return mapJob(db.prepare('SELECT * FROM jobs WHERE id = ?').get(id))
}

export function listJobs(userId, limit = 50) {
  const rows = db.prepare('SELECT * FROM jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').all(userId, limit)
  return rows.map(mapJob)
}

export function nextQueuedJob() {
  return mapJob(db.prepare("SELECT * FROM jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1").get())
}

export function updateJob(id, patch) {
  const cur = getJob(id)
  if (!cur) return null
  const now = Date.now()
  db.prepare(`
    UPDATE jobs SET
      status = ?,
      stage = ?,
      stage_label = ?,
      progress = ?,
      result = ?,
      error = ?,
      seed = ?,
      model = ?,
      attempts = ?,
      updated_at = ?,
      started_at = ?,
      finished_at = ?
    WHERE id = ?
  `).run(
    patch.status ?? cur.status,
    patch.stage ?? cur.stage,
    patch.stageLabel ?? cur.stageLabel,
    patch.progress ?? cur.progress,
    patch.result !== undefined ? JSON.stringify(patch.result) : (cur.result ? JSON.stringify(cur.result) : null),
    patch.error !== undefined ? patch.error : cur.error,
    patch.seed !== undefined ? patch.seed : cur.seed,
    patch.model !== undefined ? patch.model : cur.model,
    patch.attempts ?? cur.attempts,
    now,
    patch.startedAt !== undefined ? patch.startedAt : cur.startedAt,
    patch.finishedAt !== undefined ? patch.finishedAt : cur.finishedAt,
    id,
  )
  return getJob(id)
}

// --- Poster Versions & Local Assets ---

export function savePosterVersion(v) {
  const now = Date.now()
  db.prepare(`
    INSERT INTO poster_versions (
      id, user_id, project_id, thread_id, parent_id, title, prompt, negative_prompt,
      seed, model, workflow_version, width, height, quality_score, quality_report, layers, asset_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    v.id,
    v.userId,
    v.projectId ?? null,
    v.threadId ?? null,
    v.parentId ?? null,
    v.title ?? 'Poster',
    v.prompt ?? '',
    v.negativePrompt ?? '',
    v.seed ?? null,
    v.model ?? null,
    v.workflowVersion ?? 'local-v1',
    v.width ?? 1080,
    v.height ?? 1080,
    v.qualityScore ?? null,
    v.qualityReport ? JSON.stringify(v.qualityReport) : null,
    v.layers ? JSON.stringify(v.layers) : null,
    v.assetPath ?? null,
    now,
  )
  return getPosterVersion(v.id)
}

export function getPosterVersion(id) {
  const r = db.prepare('SELECT * FROM poster_versions WHERE id = ?').get(id)
  if (!r) return null
  return {
    id: r.id,
    userId: r.user_id,
    projectId: r.project_id,
    threadId: r.thread_id,
    parentId: r.parent_id,
    title: r.title,
    prompt: r.prompt,
    negativePrompt: r.negative_prompt,
    seed: r.seed,
    model: r.model,
    workflowVersion: r.workflow_version,
    width: r.width,
    height: r.height,
    qualityScore: r.quality_score,
    qualityReport: r.quality_report ? JSON.parse(r.quality_report) : null,
    layers: r.layers ? JSON.parse(r.layers) : null,
    assetPath: r.asset_path,
    createdAt: r.created_at,
  }
}

export function listPosterVersions(userId, projectId = null) {
  const rows = projectId
    ? db.prepare('SELECT * FROM poster_versions WHERE user_id = ? AND project_id = ? ORDER BY created_at DESC LIMIT 40').all(userId, projectId)
    : db.prepare('SELECT * FROM poster_versions WHERE user_id = ? ORDER BY created_at DESC LIMIT 40').all(userId)
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    projectId: r.project_id,
    threadId: r.thread_id,
    parentId: r.parent_id,
    title: r.title,
    prompt: r.prompt,
    negativePrompt: r.negative_prompt,
    seed: r.seed,
    model: r.model,
    workflowVersion: r.workflow_version,
    width: r.width,
    height: r.height,
    qualityScore: r.quality_score,
    qualityReport: r.quality_report ? JSON.parse(r.quality_report) : null,
    layers: r.layers ? JSON.parse(r.layers) : null,
    assetPath: r.asset_path,
    createdAt: r.created_at,
  }))
}

export function saveLocalAsset({ id, userId, projectId, kind, name, mime, buffer, metadata }) {
  const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'bin'
  const fileName = `${id}.${ext}`
  const filePath = path.join(ASSETS_DIR, fileName)
  fs.writeFileSync(filePath, buffer)
  const now = Date.now()
  db.prepare(`
    INSERT INTO assets (id, user_id, project_id, kind, name, mime, file_path, size_bytes, metadata, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, projectId ?? null, kind, name, mime, fileName, buffer.length, metadata ? JSON.stringify(metadata) : null, now)
  return { id, url: `/api/assets/${id}`, fileName, sizeBytes: buffer.length, createdAt: now }
}

export function getLocalAsset(id) {
  const r = db.prepare('SELECT * FROM assets WHERE id = ?').get(id)
  if (!r) return null
  const fullPath = path.join(ASSETS_DIR, r.file_path)
  if (!fs.existsSync(fullPath)) return null
  return { ...r, fullPath }
}

export function getStorageUsageBytes() {
  const r = db.prepare('SELECT COALESCE(SUM(size_bytes), 0) AS total FROM assets').get()
  return r?.total ?? 0
}
