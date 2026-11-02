import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Boxes, FileArchive, GripVertical, HardDriveDownload, LayoutGrid, Link2, Search, SlidersHorizontal } from 'lucide-react'
import type { PackInfo, ServerOverview } from '../../../../shared/schemas'

type Action = (operation: () => Promise<unknown>, message: string) => Promise<void>
type SourceTab = 'server' | 'minecraft' | 'iconless'
type KindTab = 'all' | 'behavior' | 'resource'
type ViewMode = 'cards' | 'priority'

const sourceTitle: Record<SourceTab, string> = { server: 'На сервере', minecraft: 'Из Minecraft', iconless: 'Без иконки' }
const kindTitle: Record<KindTab, string> = { all: 'Все', behavior: 'Аддоны', resource: 'Ресурс-паки' }

export function PacksPage({ server, action }: { server: ServerOverview; action: Action }): React.JSX.Element {
  const [packs, setPacks] = useState<PackInfo[]>([])
  const [source, setSource] = useState<SourceTab>('server')
  const [kind, setKind] = useState<KindTab>('all')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<ViewMode>('cards')
  const load = useCallback(() => window.bedrock.listPacks(server.id).then(setPacks), [server.id])
  useEffect(() => { void load() }, [load])

  const matchesSource = useCallback((pack: PackInfo, value: SourceTab): boolean => {
    if (value === 'iconless') return !pack.iconDataUrl
    if (value === 'minecraft') return pack.source === 'minecraft' && Boolean(pack.iconDataUrl)
    return pack.source === 'server' && Boolean(pack.iconDataUrl)
  }, [])
  const iconlessFamilies = useMemo(() => new Set(packs.filter((pack) => matchesSource(pack, 'iconless')).map((pack) => pack.familyId)).size, [matchesSource, packs])
  const counts = useMemo(() => ({
    server: packs.filter((pack) => matchesSource(pack, 'server')).length,
    minecraft: packs.filter((pack) => matchesSource(pack, 'minecraft')).length,
    iconless: iconlessFamilies
  }), [iconlessFamilies, matchesSource, packs])
  const shown = useMemo(() => {
    const filtered = packs.filter((pack) => matchesSource(pack, source))
      .filter((pack) => kind === 'all' || pack.kind === kind)
      .filter((pack) => `${pack.name} ${pack.description}`.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')))
    if (source !== 'iconless') return filtered
    const latest = new Map<string, PackInfo>()
    for (const pack of filtered) {
      const current = latest.get(pack.familyId)
      if (!current || pack.version.join('.').localeCompare(current.version.join('.'), undefined, { numeric: true }) > 0) latest.set(pack.familyId, pack)
    }
    return [...latest.values()]
  }, [kind, matchesSource, packs, query, source])

  return <><PageHeader count={packs.length}/>
    <section className="pack-workspace" aria-label="Каталог пакетов">
      <div className="pack-source-tabs" role="tablist" aria-label="Расположение пакетов">
        {(Object.keys(sourceTitle) as SourceTab[]).map((id) => <button key={id} role="tab" aria-selected={source === id} className={source === id ? 'active' : ''} onClick={() => setSource(id)}>{sourceTitle[id]} <span>{counts[id]}</span></button>)}
      </div>
      <div className="pack-toolbar">
        <div className="pack-kind-tabs" role="tablist" aria-label="Тип пакета">
          {(Object.keys(kindTitle) as KindTab[]).map((id) => <button key={id} role="tab" aria-selected={kind === id} className={kind === id ? 'active' : ''} onClick={() => setKind(id)}>{kindTitle[id]}</button>)}
        </div>
        <label className="pack-search"><Search size={16} aria-hidden="true"/><input type="search" aria-label="Поиск пакетов" placeholder="Найти пакет…" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
        <div className="view-switch" aria-label="Вид списка">
          <button type="button" aria-pressed={view === 'cards'} onClick={() => setView('cards')}><LayoutGrid size={16}/> Карточки</button>
          <button type="button" aria-pressed={view === 'priority'} onClick={() => setView('priority')}><SlidersHorizontal size={16}/> Приоритет</button>
        </div>
        <button className="archive-import" onClick={() => void action(async () => { const imported = await window.bedrock.selectAndImportPack(server.id); if (!imported) return false; await load(); return true }, 'Пакеты из архива импортированы')}><FileArchive size={17}/> Из архива</button>
      </div>
      {source === 'iconless' && <div className="technical-note"><Boxes size={18}/><div><strong>Служебные и пакеты без обложки</strong><span>Здесь отдельно собраны встроенные компоненты BDS и сторонние пакеты без `pack_icon.png`.</span></div></div>}
      {view === 'priority' ? <PriorityView packs={packs.filter((pack) => pack.source === 'server' && pack.enabled)} server={server} load={load} action={action}/> : <PackCards packs={shown} server={server} load={load} action={action}/>}
    </section>
  </>
}

function PageHeader({ count }: { count: number }): React.JSX.Element {
  return <div className="page-header pack-page-header"><div><span className="eyebrow">СОДЕРЖИМОЕ МИРА</span><h1>Аддоны и ресурсы</h1><p>{count} пакетов найдено · источники и типы разделены</p></div><span className="redstone-chip"><i/><i/><i/> СИГНАЛ ПАКЕТОВ</span></div>
}

function PackCards({ packs, server, load, action }: { packs: PackInfo[]; server: ServerOverview; load: () => Promise<void>; action: Action }): React.JSX.Element {
  if (packs.length === 0) return <div className="panel empty-row"><Boxes size={28}/><strong>Здесь пока пусто</strong><span>Измените фильтры или импортируйте `.mcpack`, `.mcaddon` либо `.zip`.</span></div>
  return <section className="pack-grid" role="tabpanel">{packs.map((pack) => <article className="pack-card" key={pack.variantId}>
    <div className={`pack-icon ${pack.iconDataUrl ? '' : 'placeholder'}`}>{pack.iconDataUrl ? <img src={pack.iconDataUrl} alt=""/> : <Boxes size={26}/>}</div>
    <div className="pack-main"><div className="pack-tags"><span>{pack.kind === 'resource' ? 'РЕСУРСЫ' : 'АДДОН'}</span><i>{pack.source === 'minecraft' ? 'ИЗ MINECRAFT' : 'НА СЕРВЕРЕ'}</i>{pack.dependencies.length > 0 && <b title={pack.dependencies.join('\n')}><Link2 size={10}/> {pack.dependencies.length}</b>}</div><h3>{pack.name}</h3><p>{pack.description || `Версия ${pack.version.join('.')}`}</p></div>
    {pack.source === 'minecraft' ? <button className="small-primary" onClick={() => void action(() => window.bedrock.importFromMinecraft(server.id, pack.variantId).then(load), 'Пак и его зависимости скопированы на сервер')}><HardDriveDownload size={16}/> Скопировать</button> : <label className="switch"><span className="visually-hidden">{pack.enabled ? `Выключить ${pack.name}` : `Включить ${pack.name}`}</span><input type="checkbox" checked={Boolean(pack.enabled)} onChange={(event) => void action(() => window.bedrock.togglePack(server.id, pack.variantId, pack.kind, event.target.checked).then(load), event.target.checked ? 'Пак и его зависимости включены' : 'Пак выключен')}/><i/></label>}
  </article>)}</section>
}

function PriorityView({ packs, server, load, action }: { packs: PackInfo[]; server: ServerOverview; load: () => Promise<void>; action: Action }): React.JSX.Element {
  const columns = [{ kind: 'resource' as const, title: 'Ресурс-паки' }, { kind: 'behavior' as const, title: 'Аддоны' }]
  const move = async (kind: PackInfo['kind'], index: number, offset: -1 | 1): Promise<void> => {
    const ordered = packs.filter((pack) => pack.kind === kind).sort((left, right) => (left.order ?? 9999) - (right.order ?? 9999))
    const target = index + offset
    if (target < 0 || target >= ordered.length) return
    const current = ordered[index]
    const destination = ordered[target]
    if (!current || !destination) return
    ordered[index] = destination
    ordered[target] = current
    await action(() => window.bedrock.reorderPacks(server.id, kind, ordered.map((pack) => pack.variantId)).then(load), 'Приоритет пакетов сохранён')
  }
  return <section className="priority-view" role="tabpanel"><div className="priority-unavailable"><SlidersHorizontal size={18}/><span><strong>Порядок применения</strong> Верхний пакет имеет высший приоритет. Кнопки сразу сохраняют порядок в файлах мира.</span></div><div className="priority-columns">
    {columns.map((column) => { const ordered = packs.filter((pack) => pack.kind === column.kind).sort((left, right) => (left.order ?? 9999) - (right.order ?? 9999)); return <div className="priority-column" key={column.kind}><header><h2>{column.title}</h2><span>Выше — важнее</span></header>{ordered.map((pack, index) => <div className="priority-row" key={pack.variantId}><GripVertical size={16}/><b>{index + 1}</b><span>{pack.name}</span><button disabled={index === 0} aria-label={`Поднять ${pack.name}`} onClick={() => void move(column.kind, index, -1)}><ArrowUp size={15}/></button><button disabled={index === ordered.length - 1} aria-label={`Опустить ${pack.name}`} onClick={() => void move(column.kind, index, 1)}><ArrowDown size={15}/></button></div>)}</div> })}
  </div></section>
}
