import { useEffect, useMemo, useState } from 'react'
import { Gamepad2, Plus, Save, ShieldCheck, Trash2, UserPlus, UsersRound } from 'lucide-react'
import type { PlayersFile } from '../../../../shared/api'
import type { ServerOverview } from '../../../../shared/schemas'

type Action = (operation: () => Promise<unknown>, message: string) => Promise<void>

const permissionName = { visitor: 'Посетитель', member: 'Игрок', operator: 'Оператор' }

export function PlayersPage({ server, action }: { server: ServerOverview; action: Action }): React.JSX.Element {
  const [players, setPlayers] = useState<PlayersFile>({ allowlist: [], permissions: [] })
  const [name, setName] = useState('')
  useEffect(() => { void window.bedrock.readPlayers(server.id).then(setPlayers) }, [server.id])
  const allowlistNames = useMemo(() => new Set(players.allowlist.map((player) => player.name.toLocaleLowerCase('ru'))), [players.allowlist])
  const recent = useMemo(() => (players.known ?? []).filter((player) => !allowlistNames.has(player.name.toLocaleLowerCase('ru'))).slice(0, 8), [allowlistNames, players.known])
  const add = (gamertag: string, xuid?: string): void => {
    const clean = gamertag.trim()
    if (!clean || allowlistNames.has(clean.toLocaleLowerCase('ru'))) return
    setPlayers((current) => ({ ...current, allowlist: [...current.allowlist, { name: clean, ...(xuid ? { xuid } : {}) }] }))
    setName('')
  }
  const permission = (xuid?: string): PlayersFile['permissions'][number]['permission'] => players.permissions.find((item) => item.xuid === xuid)?.permission ?? 'member'
  const setPermission = (xuid: string, value: PlayersFile['permissions'][number]['permission']): void => setPlayers((current) => ({ ...current, permissions: [...current.permissions.filter((item) => item.xuid !== xuid), { xuid, permission: value }] }))

  return <><div className="page-header"><div><span className="eyebrow">ДОСТУП И РОЛИ</span><h1>Игроки сервера</h1><p>Онлайн, белый список и операторские права в одном месте</p></div></div>
    <div className="player-summary">
      <article><span><Gamepad2 size={20}/></span><div><small>Сейчас онлайн</small><strong>{server.runtime.players.length}</strong></div></article>
      <article><span><UsersRound size={20}/></span><div><small>Белый список</small><strong>{players.allowlist.length}</strong></div></article>
      <article className="xbox-status"><span><ShieldCheck size={20}/></span><div><small>Каталог друзей</small><strong>Xbox не подключён</strong><p>Интеграция появится только через безопасную официальную авторизацию.</p></div></article>
    </div>
    <div className="players-layout">
      <section className="panel online-panel"><div className="panel-title"><div><span className="eyebrow">ЖИВОЙ СЕРВЕР</span><h2>Сейчас на сервере</h2></div><span className="counter">{server.runtime.players.length}</span></div>
        {server.runtime.players.length === 0 ? <div className="subtle-empty"><Gamepad2 size={24}/><span>Сейчас никто не играет</span></div> : <div className="rows">{server.runtime.players.map((player) => <div className="data-row online-row" key={player}><span className="avatar online-avatar">{player.slice(0, 1).toUpperCase()}</span><div><strong>{player}</strong><small>{allowlistNames.has(player.toLocaleLowerCase('ru')) ? 'Уже в белом списке' : 'Можно добавить одним нажатием'}</small></div>{!allowlistNames.has(player.toLocaleLowerCase('ru')) && <button className="row-action" aria-label={`Добавить ${player} в белый список`} onClick={() => add(player)}><UserPlus size={16}/> Добавить</button>}</div>)}</div>}
        {recent.length > 0 && <><div className="recent-heading"><span className="eyebrow">НЕДАВНО ЗАХОДИЛИ</span><small>Распознаны по журналу BDS</small></div><div className="rows">{recent.map((player) => <div className="data-row online-row" key={player.xuid}><span className="avatar">{player.name.slice(0, 1).toUpperCase()}</span><div><strong>{player.name}</strong><small>{new Date(player.lastSeen).toLocaleString('ru-RU')}</small></div><button className="row-action" aria-label={`Добавить ${player.name} в белый список`} onClick={() => add(player.name, player.xuid)}><UserPlus size={16}/> Добавить</button></div>)}</div></>}
      </section>
      <section className="panel allowlist-panel"><div className="panel-title"><div><span className="eyebrow">БЕЛЫЙ СПИСОК</span><h2>Разрешённые игроки</h2></div><span className="counter">{players.allowlist.length}</span></div>
        <form className="inline-form" onSubmit={(event) => { event.preventDefault(); add(name) }}><label className="visually-hidden" htmlFor="player-gamertag">Gamertag</label><input id="player-gamertag" value={name} onChange={(event) => setName(event.target.value)} placeholder="Gamertag, например Builder#1234"/><button className="primary" disabled={!name.trim() || allowlistNames.has(name.trim().toLocaleLowerCase('ru'))}><Plus size={17}/> Добавить</button></form>
        <div className="rows">{players.allowlist.length === 0 ? <div className="subtle-empty"><UsersRound size={24}/><span>Белый список пока пуст</span></div> : players.allowlist.map((player, index) => <div className="data-row player-row" key={`${player.name}-${index}`}><span className="avatar">{player.name.slice(0, 1).toUpperCase()}</span><div><strong>{player.name}</strong><small>{player.xuid || 'XUID появится после входа'}</small></div>{player.xuid ? <label className="permission-select"><span className="visually-hidden">Роль {player.name}</span><select aria-label={`Роль ${player.name}`} value={permission(player.xuid)} onChange={(event) => setPermission(player.xuid!, event.target.value as PlayersFile['permissions'][number]['permission'])}><option value="visitor">Посетитель</option><option value="member">Игрок</option><option value="operator">Оператор</option></select><i>{permissionName[permission(player.xuid)]}</i></label> : <span className="role-badge">Игрок</span>}<button className="remove-player" aria-label={`Удалить ${player.name}`} onClick={() => setPlayers((current) => ({ ...current, allowlist: current.allowlist.filter((_, itemIndex) => itemIndex !== index) }))}><Trash2 size={16}/></button></div>)}</div>
        <button className="save-button" onClick={() => void action(() => window.bedrock.savePlayers(server.id, players), 'Список игроков сохранён')}><Save size={17}/> Сохранить изменения</button>
      </section>
    </div>
  </>
}
