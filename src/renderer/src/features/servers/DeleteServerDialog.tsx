import { useEffect, useId, useRef } from 'react'
import { Trash2, X } from 'lucide-react'

export function DeleteServerDialog({ open, serverName, onClose, onDelete }: { open: boolean; serverName: string; onClose: () => void; onDelete: () => Promise<void> }): React.JSX.Element | null {
  const titleId = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    cancelRef.current?.focus()
    const closeOnEscape = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => { window.removeEventListener('keydown', closeOnEscape); previousFocus.current?.focus() }
  }, [onClose, open])
  if (!open) return null
  const trapFocus = (event: React.KeyboardEvent): void => {
    if (event.key !== 'Tab') return
    const buttons = [...(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])]
    const first = buttons[0]
    const last = buttons.at(-1)
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose() }}>
    <div ref={dialogRef} className="modal delete-server-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={trapFocus}>
      <header><div><span className="eyebrow">ОПАСНАЯ ОПЕРАЦИЯ</span><h2 id={titleId}>Удалить сервер</h2></div><button className="modal-close" aria-label="Закрыть" onClick={onClose}><X size={18}/></button></header>
      <div className="delete-warning"><Trash2 size={28}/><div><strong>{serverName}</strong><p>Вся папка сервера будет перемещена в Корзину Windows. Пока Корзина не очищена, файлы можно восстановить.</p></div></div>
      <footer><button ref={cancelRef} onClick={onClose}>Отмена</button><button className="danger" onClick={() => void onDelete().then(onClose)}><Trash2 size={17}/> Переместить в корзину</button></footer>
    </div>
  </div>
}
