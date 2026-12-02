import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff } from 'lucide-react'
import { speechSupported } from '@/lib/voice'
import { useApp } from '@/store/useApp'

/* eslint-disable @typescript-eslint/no-explicit-any */
const Ctor: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined

interface Props extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> {
  value: string
  onChange: (next: string) => void
}

/** Textarea with an inline voiceover/dictation button supporting English and Bangla. */
export function VoiceTextarea({ value, onChange, className = '', ...rest }: Props) {
  const voiceLang = useApp((s) => s.prefs.voiceLang)
  const toast = useApp((s) => s.toast)
  const [listening, setListening] = useState(false)
  const rec = useRef<any>(null)
  const valRef = useRef(value)
  valRef.current = value

  useEffect(() => {
    return () => {
      try { rec.current?.abort() } catch { /* noop */ }
    }
  }, [])

  const toggle = () => {
    if (listening) {
      setListening(false)
      try { rec.current?.stop() } catch { /* noop */ }
      return
    }
    if (!Ctor) return toast('Voice dictation requires Chrome, Edge, or Safari.', 'warn')
    const r = new Ctor()
    rec.current = r
    r.lang = voiceLang
    r.interimResults = false
    r.continuous = true
    r.onresult = (e: any) => {
      let added = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) added += (added ? ' ' : '') + e.results[i][0].transcript.trim()
      }
      if (added) {
        const cur = valRef.current
        onChange(cur ? `${cur.trimEnd()} ${added}` : added)
      }
    }
    r.onerror = (e: any) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') toast(`Voice error: ${e.error}`, 'error')
      setListening(false)
    }
    r.onend = () => setListening(false)
    try {
      r.start()
      setListening(true)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <div className="relative">
      <textarea
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${className} pr-9`}
      />
      {speechSupported && (
        <button
          type="button"
          onClick={toggle}
          aria-label={listening ? 'Stop voice dictation' : 'Dictate with voice'}
          title={listening ? 'Stop dictation' : `Dictate (${voiceLang === 'bn-BD' ? 'বাংলা' : 'EN'})`}
          className={`absolute bottom-2 right-2 flex h-6 w-6 items-center justify-center rounded-full border transition ${
            listening
              ? 'border-red-500/60 bg-red-500/15 text-red-400 animate-pulse'
              : 'border-border bg-panel text-muted hover:text-fg'
          }`}
        >
          {listening ? <MicOff size={12} /> : <Mic size={12} />}
        </button>
      )}
    </div>
  )
}
