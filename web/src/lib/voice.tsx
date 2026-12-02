import { useEffect, useRef, useState } from 'react'
import { Check, Send, X } from 'lucide-react'

/* eslint-disable @typescript-eslint/no-explicit-any */
const Ctor: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined
export const speechSupported = !!Ctor
export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

const hasBangla = (t: string) => /[\u0980-\u09FF]/.test(t)

/** Strips markdown and card fences so the spoken text is natural. */
export function toSpeakable(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>|~-]{1,}/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function stopSpeaking() {
  if (ttsSupported) window.speechSynthesis.cancel()
}

/** Reads text aloud with the browser's built-in voices. Returns an error string if no suitable voice exists. */
export function speak(text: string, fallbackLang: string, onEnd?: () => void): string | null {
  if (!ttsSupported) return 'Read aloud is not supported in this browser.'
  const clean = toSpeakable(text)
  if (!clean) { onEnd?.(); return null }
  window.speechSynthesis.cancel()
  const lang = hasBangla(clean) ? 'bn-BD' : fallbackLang === 'bn-BD' ? 'en-US' : fallbackLang
  const voices = window.speechSynthesis.getVoices()
  const voice = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ?? voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()))
  if (lang.startsWith('bn') && !voice) { onEnd?.(); return 'No Bangla voice is installed on this device. Install one in your OS speech settings.' }
  const u = new SpeechSynthesisUtterance(clean)
  u.lang = voice?.lang ?? lang
  if (voice) u.voice = voice
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  window.speechSynthesis.speak(u)
  return null
}

export function VoiceBar({ lang, autoSubmit, onResult, onCancel, onError }: {
  lang: string
  /** Hands-free: submit automatically when the user stops speaking. */
  autoSubmit: boolean
  onResult: (text: string, submit: boolean) => void
  onCancel: () => void
  onError: (msg: string) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [secs, setSecs] = useState(0)
  const [final, setFinal] = useState('')
  const [interim, setInterim] = useState('')
  const finalRef = useRef('')
  const stopped = useRef(false)
  const rec = useRef<any>(null)
  const done = useRef(false)

  const finish = (submit: boolean) => {
    if (done.current) return
    done.current = true
    stopped.current = true
    try { rec.current?.stop() } catch { /* already stopped */ }
    const text = (finalRef.current + ' ' + (interimRef.current)).trim()
    if (!text) return onCancel()
    onResult(text, submit)
  }
  const interimRef = useRef('')

  useEffect(() => {
    const t0 = Date.now()
    const timer = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 500)

    // Recognition
    const r = new Ctor()
    rec.current = r
    r.lang = lang
    r.interimResults = true
    r.continuous = !autoSubmit
    r.onresult = (e: any) => {
      let i = ''
      for (let k = e.resultIndex; k < e.results.length; k++) {
        const res = e.results[k]
        if (res.isFinal) { finalRef.current += (finalRef.current ? ' ' : '') + res[0].transcript.trim(); setFinal(finalRef.current) }
        else i += res[0].transcript
      }
      interimRef.current = i
      setInterim(i)
    }
    r.onerror = (e: any) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      done.current = true
      stopped.current = true
      onError(e.error === 'not-allowed' ? 'Microphone permission was denied.' : e.error === 'language-not-supported' ? `Language ${lang} is not supported by this browser.` : `Speech recognition error: ${e.error}`)
      onCancel()
    }
    r.onend = () => {
      if (stopped.current) return
      if (autoSubmit) return finish(true) // hands-free: end of utterance
      try { r.start() } catch { /* restart race */ } // Chrome ends continuous sessions on silence; keep listening
    }
    try { r.start() } catch (e) { onError((e as Error).message); onCancel() }

    // Waveform from the real microphone signal
    let raf = 0
    let stream: MediaStream | undefined
    let ctx: AudioContext | undefined
    navigator.mediaDevices?.getUserMedia({ audio: true }).then((s) => {
      if (stopped.current) return s.getTracks().forEach((x) => x.stop())
      stream = s
      ctx = new AudioContext()
      const an = ctx.createAnalyser()
      an.fftSize = 256
      ctx.createMediaStreamSource(s).connect(an)
      const data = new Uint8Array(an.frequencyBinCount)
      const draw = () => {
        const c = canvas.current
        if (!c) return
        const g = c.getContext('2d')!
        an.getByteTimeDomainData(data)
        g.clearRect(0, 0, c.width, c.height)
        const bars = 36
        const step = Math.floor(data.length / bars)
        const bw = c.width / bars
        g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#ececec'
        for (let i = 0; i < bars; i++) {
          let peak = 0
          for (let j = 0; j < step; j++) {
            const v = Math.abs((data[i * step + j] - 128) / 128)
            if (v > peak) peak = v
          }
          const h = Math.max(3, Math.min(c.height - 2, peak * c.height * 2.2))
          const x = i * bw + bw * 0.25
          const y = (c.height - h) / 2
          g.beginPath()
          g.roundRect(x, y, Math.max(2, bw * 0.5), h, 2)
          g.fill()
        }
        raf = requestAnimationFrame(draw)
      }
      draw()
    }).catch(() => { /* waveform unavailable; recognition reports permission errors itself */ })

    return () => {
      stopped.current = true
      clearInterval(timer)
      cancelAnimationFrame(raf)
      try { r.abort() } catch { /* noop */ }
      stream?.getTracks().forEach((x) => x.stop())
      void ctx?.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  const iconBtn = 'flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:bg-panel hover:text-fg'
  return (
    <div className="flex flex-col gap-2 px-3 py-2" role="status" aria-label="Recording">
      {(final || interim) && (
        <p className="text-sm leading-relaxed">
          {final} <span className="text-muted">{interim}</span>
        </p>
      )}
      <div className="flex items-center gap-3">
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-red-500" />
        <span className="w-9 shrink-0 text-xs tabular-nums text-muted">{mm}</span>
        <canvas ref={canvas} width={280} height={24} className="h-6 min-w-0 flex-1 opacity-85" />
        <span className="shrink-0 text-[11px] text-muted">{lang === 'bn-BD' ? 'বাংলা' : 'EN'}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <button aria-label="Cancel recording" title="Cancel" onClick={() => { done.current = true; onCancel() }} className={iconBtn}><X size={14} /></button>
          <button aria-label="Stop and edit" title="Insert into box" onClick={() => finish(false)} className={iconBtn}><Check size={14} /></button>
          <button aria-label="Stop and send" title="Send" onClick={() => finish(true)} className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg"><Send size={13} /></button>
        </div>
      </div>
    </div>
  )
}
