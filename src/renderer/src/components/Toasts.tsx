import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'

export type ToastKind = 'success' | 'error' | 'info'
export type ToastMessage = { id: number; message: string; kind: ToastKind }

let nextToastId = 0

export function useToastQueue(): { toasts: ToastMessage[]; pushToast: (message: string, kind?: ToastKind) => void; dismissToast: (id: number) => void } {
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const pushToast = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = ++nextToastId
    setToasts((current) => [...current, { id, message, kind }].slice(-5))
  }, [])
  const dismissToast = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), [])
  return { toasts, pushToast, dismissToast }
}

function ToastItem({ toast, dismiss }: { toast: ToastMessage; dismiss: (id: number) => void }): React.JSX.Element {
  const remaining = useRef(10_000)
  const startedAt = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const Icon = toast.kind === 'error' ? CircleAlert : toast.kind === 'info' ? Info : CheckCircle2
  const pause = (): void => {
    if (timer.current !== undefined) window.clearTimeout(timer.current)
    remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current))
    timer.current = undefined
  }
  const resume = useCallback((): void => {
    startedAt.current = Date.now()
    timer.current = window.setTimeout(() => dismiss(toast.id), remaining.current)
  }, [dismiss, toast.id])
  useEffect(() => { resume(); return () => { if (timer.current !== undefined) window.clearTimeout(timer.current) } }, [resume])
  return <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} onMouseEnter={pause} onMouseLeave={resume} onFocus={pause} onBlur={resume}>
    <Icon size={18} aria-hidden="true"/><span>{toast.message}</span><button type="button" aria-label={`Закрыть уведомление: ${toast.message}`} onClick={() => dismiss(toast.id)}><X size={15}/></button>
    <i aria-hidden="true"/>
  </div>
}

export function ToastViewport({ toasts, dismiss }: { toasts: ToastMessage[]; dismiss: (id: number) => void }): React.JSX.Element {
  return <section className="toast-viewport" role="region" aria-label="Уведомления" aria-live="polite">
    {toasts.map((toast) => <ToastItem key={toast.id} toast={toast} dismiss={dismiss}/>) }
  </section>
}
