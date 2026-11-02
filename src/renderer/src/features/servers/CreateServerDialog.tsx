import { useEffect, useId, useRef, useState } from 'react'
import { FolderOpen, HardDrive, Server, X } from 'lucide-react'
type Placement = 'standard' | 'custom'

export function CreateServerDialog({ open, templateServerId, onClose, onCreate }: { open: boolean; templateServerId?: string; onClose: () => void; onCreate: (operation: () => Promise<unknown>) => Promise<void> }): React.JSX.Element | null {
  const titleId = useId()
  const initialFocus = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLFormElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const [name, setName] = useState('Новый сервер')
  const [placement, setPlacement] = useState<Placement>('standard')
  const [defaultRoot, setDefaultRoot] = useState('Стандартная папка приложения')
  const [customRoot, setCustomRoot] = useState('')
  const api = window.bedrock

  useEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    initialFocus.current?.focus()
    void api.getDefaultServerRoot().then(setDefaultRoot)
    const closeOnEscape = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => { window.removeEventListener('keydown', closeOnEscape); previousFocus.current?.focus() }
  }, [api, onClose, open])

  if (!open) return null
  const chooseCustom = async (): Promise<void> => {
    setPlacement('custom')
    const selected = await api.selectDestinationFolder()
    if (selected) setCustomRoot(selected)
  }
  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!name.trim() || !templateServerId || placement === 'custom' && !customRoot) return
    await onCreate(() => api.createServer({ name: name.trim(), host: '', templateServerId, placement, ...(placement === 'custom' ? { parentPath: customRoot } : {}) }))
    onClose()
  }

  const trapFocus = (event: React.KeyboardEvent): void => {
    if (event.key !== 'Tab') return
    const focusable = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])]
    const first = focusable[0]
    const last = focusable.at(-1)
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose() }}>
    <form ref={dialogRef} className="modal create-server-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={trapFocus} onSubmit={(event) => void submit(event)}>
      <header><div><span className="eyebrow">НОВЫЙ МИР</span><h2 id={titleId}>Создать новый сервер</h2></div><button type="button" className="modal-close" aria-label="Закрыть" onClick={onClose}><X size={18}/></button></header>
      <label className="field-label" htmlFor={`${titleId}-name`}>Название сервера</label>
      <input ref={initialFocus} id={`${titleId}-name`} value={name} maxLength={80} onChange={(event) => setName(event.target.value)}/>
      <fieldset className="placement-options"><legend>Где хранить сервер</legend>
        <label className={`placement-card ${placement === 'standard' ? 'selected' : ''}`}><input type="radio" name="placement" checked={placement === 'standard'} onChange={() => setPlacement('standard')}/><span className="placement-icon"><HardDrive size={22}/></span><span><strong>Стандартное размещение</strong><small>{defaultRoot}</small></span></label>
        <label className={`placement-card ${placement === 'custom' ? 'selected' : ''}`}><input type="radio" name="placement" checked={placement === 'custom'} onChange={() => setPlacement('custom')}/><span className="placement-icon"><FolderOpen size={22}/></span><span><strong>Своё размещение</strong><small>{customRoot || 'Выберите любую папку на компьютере'}</small></span></label>
      </fieldset>
      {placement === 'custom' && <button type="button" className="folder-picker" onClick={() => void chooseCustom()}><FolderOpen size={17}/> Выбрать папку</button>}
      <footer><button type="button" onClick={onClose}>Отмена</button><button type="submit" className="primary" disabled={!name.trim() || !templateServerId || placement === 'custom' && !customRoot}><Server size={17}/> Создать</button></footer>
    </form>
  </div>
}
