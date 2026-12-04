import { useAuth } from '@/store/useAuth'

export interface LocalJob {
  id: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  stage: number
  stageLabel: string
  progress: number
  seed: number | null
  model: string | null
  error: string | null
  result: {
    version?: {
      id: string
      seed: number
      model: string
      workflowVersion: string
      width: number
      height: number
      qualityScore: number
      qualityReport: {
        score: number
        target: number
        passed: boolean
        breakdown: Record<string, number>
        issues: string[]
        notes: string
      }
      assetPath: string
    }
    asset?: { id: string; url: string }
    layers?: {
      layout: 'bold_bottom' | 'minimal_center' | 'top_banner' | 'clean_frame'
      bgUrl: string
      logoUrl: string | null
      headline: string
      subtext: string
      cta: string
      color: string
      fontFamily: string
      language: string
      platform: string
    }
  } | null
}

export async function startPosterJob(
  payload: Record<string, unknown>,
  onUpdate: (job: LocalJob) => void,
): Promise<LocalJob> {
  const uid = useAuth.getState().user?.id ?? 'guest'
  const res = await fetch('/api/jobs/poster', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': uid },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.job) {
    throw new Error(data.error ?? `Failed to queue poster job (${res.status})`)
  }

  const job: LocalJob = data.job
  onUpdate(job)

  return new Promise((resolve, reject) => {
    const es = new EventSource(`/api/jobs/${encodeURIComponent(job.id)}/stream`)
    es.onmessage = (ev) => {
      try {
        const next = JSON.parse(ev.data) as LocalJob
        onUpdate(next)
        if (next.status === 'completed') {
          es.close()
          resolve(next)
        } else if (next.status === 'failed' || next.status === 'cancelled') {
          es.close()
          reject(new Error(next.error || `Job ${next.status}`))
        }
      } catch {
        /* ignore malformed SSE frame */
      }
    }
    es.onerror = () => {
      es.close()
      reject(new Error('Lost SSE connection to local backend'))
    }
  })
}

export async function cancelPosterJob(jobId: string) {
  await fetch(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' })
}
