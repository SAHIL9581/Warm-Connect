import { useCallback, useSyncExternalStore } from 'react'

export interface Identity { id: string; name: string; vehicle: string }
const KEY = 'wc_volunteer'

function read(): Identity | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

let cached = read()
const listeners = new Set<() => void>()

export function useIdentity() {
  const identity = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => cached,
  )
  const setIdentity = useCallback((v: Identity | null) => {
    if (v) localStorage.setItem(KEY, JSON.stringify(v))
    else localStorage.removeItem(KEY)
    cached = v
    listeners.forEach((l) => l())
  }, [])
  return [identity, setIdentity] as const
}
