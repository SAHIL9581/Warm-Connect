import { AlertTriangle, Inbox, Loader2, RotateCw, X } from 'lucide-react'
import {
  createContext, useCallback, useContext, useEffect, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
} from 'react'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('rounded-2xl bg-white shadow-card ring-1 ring-navy/5', className)} {...rest}>{children}</div>
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ember-600 text-white hover:bg-ember-700 disabled:bg-ember-600/50',
  secondary: 'bg-white text-navy ring-1 ring-navy/15 hover:bg-ember-50 disabled:opacity-50',
  ghost: 'text-navy hover:bg-navy/5 disabled:opacity-50',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:opacity-50',
  dark: 'bg-navy text-white hover:bg-navy-900 disabled:opacity-50',
}

export function Button({ variant = 'primary', size = 'md', loading, children, className, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean }) {
  const sizes = { sm: 'min-h-9 px-3 text-sm', md: 'min-h-11 px-4 text-sm', lg: 'min-h-13 px-6 text-base' }
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cx('inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed',
        VARIANTS[variant], sizes[size], className)}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-navy">{label}</label>
      {children}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

const inputCls = 'min-h-11 w-full rounded-xl border-0 bg-white px-3 text-base ring-1 ring-navy/15 placeholder:text-slate-400 focus:ring-2 focus:ring-ember-500 outline-none'
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, p.className)} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, 'pr-8', p.className)} />
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) =>
  <textarea {...p} className={cx(inputCls, 'py-3 leading-relaxed', p.className)} />

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose} aria-labelledby="dlg-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-navy/50 backdrop:backdrop-blur-sm">
      {open && (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id="dlg-title" className="font-display text-xl font-semibold">{title}</h2>
            <button onClick={onClose} aria-label="Close" className="-m-2 rounded-lg p-2 hover:bg-navy/5"><X className="size-5" /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}

export const Skeleton = ({ className }: { className?: string }) =>
  <div className={cx('animate-pulse rounded-xl bg-navy/8', className)} aria-hidden />

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl bg-red-50 p-6 text-center text-red-900 ring-1 ring-red-200">
      <AlertTriangle className="size-6" aria-hidden />
      <p className="text-sm">{error instanceof Error ? error.message : 'Something went wrong.'}</p>
      {retry && <Button variant="secondary" size="sm" onClick={retry}><RotateCw className="size-4" />Try again</Button>}
    </div>
  )
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-navy/10 p-8 text-center">
      {icon ?? <Inbox className="size-7 text-slate-400" aria-hidden />}
      <p className="font-semibold">{title}</p>
      {children && <div className="text-sm text-slate-500">{children}</div>}
    </div>
  )
}

export function Badge({ children, color, className }: { children: ReactNode; color?: string; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', className)}
      style={color ? { background: `${color}1a`, color } : undefined}>
      {children}
    </span>
  )
}

// ---------- toasts ----------
type Toast = { id: number; text: string; kind: 'ok' | 'error' }
const ToastCtx = createContext<(text: string, kind?: Toast['kind']) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[2000] flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} className={cx('pointer-events-auto max-w-md rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl',
            t.kind === 'ok' ? 'bg-navy' : 'bg-red-700')}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
