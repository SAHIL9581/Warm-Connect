import { useCallback, useEffect, useRef, useState } from 'react'

/* Minimal typing for the Web Speech API (Chrome/Edge expose webkitSpeechRecognition). */
interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void
}
type RecognitionCtor = new () => Recognition

const Ctor: RecognitionCtor | undefined =
  typeof window === 'undefined' ? undefined
    : ((window as unknown as Record<string, RecognitionCtor>).SpeechRecognition ??
       (window as unknown as Record<string, RecognitionCtor>).webkitSpeechRecognition)

export function useSpeech(onText: (finalText: string, interim: string) => void) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rec = useRef<Recognition | null>(null)
  const cb = useRef(onText)
  useEffect(() => { cb.current = onText }, [onText])

  const stop = useCallback(() => rec.current?.stop(), [])

  const start = useCallback((lang: 'hi-IN' | 'en-IN') => {
    if (!Ctor) return
    setError(null)
    const r = new Ctor()
    r.lang = lang
    r.interimResults = true
    r.continuous = true
    let finalText = ''
    r.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) finalText += res[0].transcript + ' '
        else interim += res[0].transcript
      }
      cb.current(finalText.trim(), interim)
    }
    r.onerror = (e) => setError(e.error === 'not-allowed' ? 'Microphone permission was denied.' : `Voice input error: ${e.error}`)
    r.onend = () => setListening(false)
    rec.current = r
    r.start()
    setListening(true)
  }, [])

  useEffect(() => () => rec.current?.stop(), [])
  return { supported: !!Ctor, listening, error, start, stop }
}
