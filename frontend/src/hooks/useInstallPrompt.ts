import { useEffect, useState } from 'react'

/** Chrome/Edge/Android fire `beforeinstallprompt`; not in the DOM typings yet. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * Offers "Install app" when the browser says the app can be installed.
 * Returns null when it can't (already installed, iOS Safari, Firefox): there
 * the browser's own menu ("Add to Home Screen") still works.
 */
export function useInstallPrompt() {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault() // keep it for our own button instead of the mini-infobar
      setEvent(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => setEvent(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (!event) return null
  return async () => {
    await event.prompt()
    await event.userChoice
    setEvent(null) // a prompt can only be used once
  }
}
