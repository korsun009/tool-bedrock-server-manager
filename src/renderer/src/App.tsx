import { useCallback, useEffect, useState } from 'react'
import {
  Archive, Boxes, ChevronRight, CircleStop, Copy, DatabaseBackup, FolderSearch, Gamepad2,
  Globe2, HardDrive, Network, PackagePlus, Play, Plus, RefreshCw, Save, Send,
  Server, Settings, ShieldCheck, TerminalSquare, Trash2, UserRoundCog, UsersRound, Wifi
} from 'lucide-react'
import type { BackupInfo, ServerSettings } from '../../shared/api'
import type { ServerOverview } from '../../shared/schemas'
import { BrandMark } from './components/BrandMark'
import { IconTile } from './components/IconTile'
import { ToastViewport, useToastQueue } from './components/Toasts'
import { CreateServerDialog } from './features/servers/CreateServerDialog'
import { DeleteServerDialog } from './features/servers/DeleteServerDialog'
import { PacksPage } from './features/packs/PacksPage'
import { PlayersPage } from './features/players/PlayersPage'

type Page = 'overview' | 'packs' | 'console' | 'players' | 'backups' | 'settings'
const pages: Array<{ id: Page; title: string; icon: typeof Server }> = [
  { id: 'overview', title: 'Обзор', icon: Server }, { id: 'packs', title: 'Пакеты', icon: Boxes },
  { id: 'console', title: 'Консоль', icon: TerminalSquare }, { id: 'players', title: 'Игроки', icon: UsersRound },
  { id: 'backups', title: 'Копии', icon: DatabaseBackup }, { id: 'settings', title: 'Настройки', icon: Settings }
]

const stateLabel = { stopped: 'Остановлен', starting: 'Запускается', running: 'Работает', stopping: 'Останавливается', crashed: 'Ошибка', external: 'Запущен вне панели' }

export default function App(): React.JSX.Element {
  const [servers, setServers] = useState<ServerOverview[]>([])
  const [selectedId, setSelectedId] = useState<string>()
  const [page, setPage] = useState<Page>('overview')
  const [busy, setBusy] = useState(false)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const { toasts, pushToast, dismissToast } = useToastQueue()
  const refresh = useCallback(async () => {
    const values = await window.bedrock.listServers()
    setServers(values)
    setSelectedId((current) => current && values.some((item) => item.id === current) ? current : values[0]?.id)
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => window.bedrock.onStatus(({ serverId, runtime }) => setServers((current) => current.map((server) => server.id === serverId ? { ...server, runtime } : server))), [])
  const selected = servers.find((server) => server.id === selectedId)
  const action = async (operation: () => Promise<unknown>, message: string): Promise<void> => {
    setBusy(true)
    try {
      const result = await operation()
      if (result !== false && result !== null) pushToast(message)
      await refresh()
    } catch (error) { pushToast(error instanceof Error ? error.message : 'Операция не выполнена', 'error') } finally { setBusy(false) }
  }
  const addServer = async (): Promise<void> => {
    const rootPath = await window.bedrock.selectBdsFolder()
    if (!rootPath) return
    await action(() => window.bedrock.addServer({ rootPath, name: 'Новый сервер', host: '' }), 'Сервер добавлен')
  }
  return <div className="app-shell">
    <header className="titlebar">
      <div className="brand"><BrandMark/><div><strong>BEDROCK</strong><small>СЕРВЕРЫ</small></div></div>
      <div className="title-status"><span className="status-dot online"/> Панель готова</div>
    </header>
    <aside className="server-rail">
      <div className="rail-heading"><span>СЕРВЕРЫ</span><button className="icon-button" aria-label="Добавить сервер" onClick={() => void addServer()}><Plus size={18}/></button></div>
      <div className="server-list">{servers.map((server) => <button key={server.id} className={`server-item ${server.id === selectedId ? 'active' : ''}`} onClick={() => setSelectedId(server.id)}>
        <span className="server-glyph" style={{ background: server.color }}><Server size={19}/></span><span className="server-copy"><strong>{server.name}</strong><small><i className={`state ${server.runtime.state}`}/>{stateLabel[server.runtime.state]}</small></span><ChevronRight size={16}/>
      </button>)}</div>
      <button className="add-server" onClick={() => void addServer()}><Plus size={18}/> Добавить папку BDS</button>
      <button className="create-server" disabled={!selected} title={!selected ? 'Сначала добавьте папку BDS как шаблон' : ''} onClick={() => setCreateDialogOpen(true)}><Server size={18}/> Создать сервер</button>
      <div className="rail-footer"><ShieldCheck size={15}/> Локальное управление</div>
    </aside>
    <nav className="page-nav" aria-label="Разделы">{pages.map(({ id, title, icon: Icon }) => <button key={id} aria-label={title} className={page === id ? 'active' : ''} onClick={() => setPage(id)}><Icon size={18}/><span>{title}</span></button>)}</nav>
    <main className="content">
      {!selected ? <EmptyState onAdd={addServer}/> : <PageContent page={page} server={selected} busy={busy} action={action}/>}
    </main>
    <ToastViewport toasts={toasts} dismiss={dismissToast}/>
    <CreateServerDialog open={createDialogOpen} templateServerId={selected?.id} onClose={() => setCreateDialogOpen(false)} onCreate={(operation) => action(operation, 'Новый сервер создан')}/>
  </div>
}

function EmptyState({ onAdd }: { onAdd: () => Promise<void> }): React.JSX.Element {
  return <section className="empty-state"><div className="big-cube"><Server size={44}/></div><h1>Добавьте Bedrock-сервер</h1><p>Панель найдёт мир, настройки и установленные пакеты в выбранной папке BDS.</p><button className="primary" onClick={() => void onAdd()}><Plus size={18}/> Выбрать папку сервера</button></section>
}

function PageContent({ page, server, busy, action }: { page: Page; server: ServerOverview; busy: boolean; action: (operation: () => Promise<unknown>, message: string) => Promise<void> }): React.JSX.Element {
  if (page === 'packs') return <PacksPage server={server} action={action}/>
  if (page === 'console') return <ConsolePage server={server}/>
  if (page === 'players') return <PlayersPage server={server} action={action}/>
  if (page === 'backups') return <BackupsPage server={server} action={action}/>
  if (page === 'settings') return <SettingsPage server={server} action={action}/>
  const external = server.runtime.state === 'external'
  const running = server.runtime.state === 'running' || server.runtime.state === 'starting' || external
  return <><PageHeader eyebrow="ЦЕНТР УПРАВЛЕНИЯ" title={server.name} subtitle={server.levelName}/>
    <section className="hero-card">
      <div className="hero-status"><span className={`status-beacon ${server.runtime.state}`}/><div><span>Состояние сервера</span><strong>{stateLabel[server.runtime.state]}</strong></div></div>
      <div className="hero-actions">
        {!running && <button className="primary" disabled={busy} onClick={() => void action(() => window.bedrock.startServer(server.id), 'Сервер запускается')}><Play size={17}/> Запустить</button>}
        {running && <button disabled={busy || external} title={external ? 'Остановите текущую консоль BDS один раз командой stop' : ''} onClick={() => void action(() => window.bedrock.restartServer(server.id), 'Сервер перезапускается')}><RefreshCw size={17}/> Перезапустить</button>}
        {running && <button className="danger" disabled={busy || external} title={external ? 'Остановите текущую консоль BDS один раз командой stop' : ''} onClick={() => void action(() => window.bedrock.stopServer(server.id), 'Сервер остановлен')}><CircleStop size={17}/> Выключить</button>}
      </div>
    </section>
    <div className="card-grid">
      <InfoCard icon={Globe2} title="Адрес подключения" value={server.endpoint} detail={`UDP · порт ${server.port}`} copy/>
      <InfoCard icon={UsersRound} title="Игроки" value={`${server.runtime.players.length} / —`} detail="Сейчас на сервере"/>
      <InfoCard icon={Gamepad2} title="Мир" value={server.levelName} detail="Активное сохранение"/>
      <InfoCard icon={Wifi} title="Сеть" value="Не проверено" detail="Доступность извне зависит от роутера"/>
    </div>
    <section className="panel"><div className="panel-title"><div><span className="eyebrow">БЫСТРЫЙ СТАРТ</span><h2>Что можно сделать</h2></div></div><div className="quick-grid">
      <Quick icon={PackagePlus} title="Добавить пак" detail="Из Minecraft или архива"/>
      <Quick icon={DatabaseBackup} title="Создать копию" detail="Безопасный снимок мира"/>
      <Quick icon={UserRoundCog} title="Настроить игроков" detail="Белый список и операторы"/>
    </div></section></>
}

function PageHeader({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }): React.JSX.Element { return <div className="page-header"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div></div> }
function InfoCard({ icon: Icon, title, value, detail, copy, tone }: { icon: typeof Server; title: string; value: string; detail: string; copy?: boolean; tone?: string }): React.JSX.Element { return <article className={`info-card ${tone ?? ''}`}><IconTile icon={Icon}/><div className="info-copy"><small>{title}</small><strong>{value}</strong><span>{detail}</span></div>{copy && <button aria-label="Копировать адрес" onClick={() => void navigator.clipboard?.writeText(value)}><Copy size={16}/></button>}</article> }
function Quick({ icon: Icon, title, detail }: { icon: typeof Server; title: string; detail: string }): React.JSX.Element { return <div className="quick"><Icon size={21}/><div><strong>{title}</strong><span>{detail}</span></div><ChevronRight size={16}/></div> }

function ConsolePage({ server }: { server: ServerOverview }): React.JSX.Element {
  const [logs, setLogs] = useState<string[]>([]); const [command, setCommand] = useState('')
  useEffect(() => { void window.bedrock.getLogs(server.id).then(setLogs); return window.bedrock.onLog((event) => { if (event.serverId === server.id) setLogs((current) => [...current.slice(-499), ...event.text.replace(/\r/g, '').split('\n').filter(Boolean)]) }) }, [server.id])
  const send = async (): Promise<void> => { if (!command.trim()) return; await window.bedrock.sendCommand(server.id, command); setCommand('') }
  return <><PageHeader eyebrow="ЖИВОЙ ЖУРНАЛ" title="Консоль сервера" subtitle="Команды отправляются напрямую в BDS"/><section className="console"><div className="console-head"><span><TerminalSquare size={16}/> {server.name}</span><i>{stateLabel[server.runtime.state]}</i></div><pre>{logs.length ? logs.join('\n') : 'Сервер ещё не вывел сообщения.'}</pre><form onSubmit={(event) => { event.preventDefault(); void send() }}><span>/</span><input value={command} onChange={(event) => setCommand(event.target.value)} placeholder="list, say Привет, save hold…"/><button aria-label="Отправить команду"><Send size={17}/></button></form></section></>
}

function BackupsPage({ server, action }: { server: ServerOverview; action: (operation: () => Promise<unknown>, message: string) => Promise<void> }): React.JSX.Element {
  const [backups, setBackups] = useState<BackupInfo[]>([]); const load = useCallback(() => window.bedrock.listBackups(server.id).then(setBackups), [server.id]); useEffect(() => { void load() }, [load])
  return <><PageHeader eyebrow="ЗАЩИТА МИРА" title="Резервные копии" subtitle="Снимки создаются только после безопасной фиксации данных"/><section className="panel"><div className="backup-hero"><span><DatabaseBackup size={25}/></span><div><strong>Создать копию сейчас</strong><p>Мир, настройки игроков и списки пакетов.</p></div><button className="primary" onClick={() => void action(() => window.bedrock.createBackup(server.id).then(load), 'Резервная копия создана')}><Archive size={17}/> Создать</button></div><div className="rows">{backups.map((backup) => <div className="data-row" key={backup.id}><IconTile icon={Archive} size={17}/><div><strong>{new Date(backup.createdAt).toLocaleString('ru-RU')}</strong><small>{(backup.sizeBytes / 1024 / 1024).toFixed(1)} МБ</small></div></div>)}</div></section></>
}

function SettingsPage({ server, action }: { server: ServerOverview; action: (operation: () => Promise<unknown>, message: string) => Promise<void> }): React.JSX.Element {
  const [settings, setSettings] = useState<ServerSettings>({}); useEffect(() => { void window.bedrock.readSettings(server.id).then(setSettings) }, [server.id])
  const [endpoint, setEndpoint] = useState({ host: server.host, port: server.port, portV6: server.portV6 }); useEffect(() => setEndpoint({ host: server.host, port: server.port, portV6: server.portV6 }), [server])
  const [minecraftRoots, setMinecraftRoots] = useState<string[]>([])
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const loadMinecraftRoots = useCallback(() => window.bedrock.listMinecraftRoots().then(setMinecraftRoots), [])
  useEffect(() => { void loadMinecraftRoots() }, [loadMinecraftRoots])
  const field = (key: string, value: string): void => setSettings((current) => ({ ...current, [key]: value }))
  const save = async (): Promise<void> => { await window.bedrock.saveSettings(server.id, settings); await window.bedrock.saveEndpoint(server.id, endpoint) }
  return <>
    <PageHeader eyebrow="КОНФИГУРАЦИЯ" title="Настройки сервера" subtitle="Только безопасные параметры server.properties"/>
    <div className="settings-grid">
      <section className="panel"><div className="panel-title"><div><span className="eyebrow">ОСНОВНОЕ</span><h2>Мир и игра</h2></div></div><label>Название сервера<input value={settings['server-name'] ?? ''} onChange={(e) => field('server-name', e.target.value)}/></label><label>Максимум игроков<input type="number" min="1" max="100" value={settings['max-players'] ?? '2'} onChange={(e) => field('max-players', e.target.value)}/></label><label>Дальность прорисовки<input type="number" min="4" max="96" value={settings['view-distance'] ?? '32'} onChange={(e) => field('view-distance', e.target.value)}/></label></section>
      <section className="panel network-panel"><div className="panel-title"><div><span className="eyebrow">СЕТЬ</span><h2>Адрес и правило роутера</h2></div><Network size={22}/></div><label>Поддомен или IP<input value={endpoint.host} onChange={(e) => setEndpoint((current) => ({ ...current, host: e.target.value }))} placeholder="mc.example.ru"/></label><div className="port-fields"><label>IPv4 UDP<input type="number" value={endpoint.port} onChange={(e) => setEndpoint((current) => ({ ...current, port: Number(e.target.value) }))}/></label><label>IPv6 UDP<input type="number" value={endpoint.portV6} onChange={(e) => setEndpoint((current) => ({ ...current, portV6: Number(e.target.value) }))}/></label></div><div className="nat-rule"><span>UDP</span><strong>{endpoint.port}</strong><ChevronRight size={16}/><strong>IP компьютера:{endpoint.port}</strong></div><p>Каждому одновременно работающему серверу нужен отдельный UDP-порт и правило роутера. Все поддомены могут указывать на один публичный IP.</p></section>
      <section className="panel minecraft-roots-panel"><div className="panel-title"><div><span className="eyebrow">ИМПОРТ</span><h2>Папки Minecraft</h2></div><FolderSearch size={22}/></div><p>Панель ищет все установки Bedrock автоматически. Если переносимая или нестандартная установка не найдена, добавьте её папку <code>games\com.mojang</code>.</p><div className="root-list">{minecraftRoots.length ? minecraftRoots.map((root) => <div className="root-row" key={root}><HardDrive size={16}/><span title={root}>{root}</span></div>) : <div className="root-empty">Дополнительные папки пока не добавлены</div>}</div><button className="folder-picker" onClick={() => void action(async () => { const selected = await window.bedrock.selectAndAddMinecraftRoot(); if (!selected) return null; await loadMinecraftRoots(); return selected }, 'Папка Minecraft добавлена')}><Plus size={16}/> Добавить папку Minecraft</button></section>
    </div>
    <div className="settings-actions"><button className="save-button" onClick={() => void action(save, 'Настройки сохранены')}><Save size={17}/> Сохранить настройки</button><button className="danger remove-button" onClick={() => void action(() => window.bedrock.removeServer(server.id), 'Сервер убран из панели; файлы сохранены')}><Trash2 size={17}/> Убрать из панели</button><button className="danger remove-button" onClick={() => setDeleteDialogOpen(true)}><Trash2 size={17}/> Удалить сервер с диска</button></div>
    <DeleteServerDialog open={deleteDialogOpen} serverName={server.name} onClose={() => setDeleteDialogOpen(false)} onDelete={() => action(() => window.bedrock.deleteServer(server.id), 'Сервер перемещён в Корзину')}/>
  </>
}
