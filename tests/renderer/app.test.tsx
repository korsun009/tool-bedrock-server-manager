// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/renderer/src/App'

const server = {
  id: 'e6420955-52e4-4a46-987c-0e286adbda29', name: 'Тестовый сервер', rootPath: 'C:\\BDS',
  executablePath: 'C:\\BDS\\bedrock_server.exe', levelName: 'world', port: 19132, portV6: 19133,
  host: 'play.example.test', color: '#52a535', runtime: { state: 'stopped' as const, players: ['TestBuilder'] }, endpoint: 'play.example.test:19132'
}

const packs = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'Красивые блоки', description: 'Текстуры', version: [1, 0, 0] as [number, number, number], kind: 'resource' as const, rootPath: 'C:\\BDS\\resource_packs\\pretty', source: 'server' as const, iconDataUrl: 'data:image/png;base64,aQ==', dependencies: [], enabled: true },
  { id: '00000000-0000-4000-8000-000000000002', name: 'Умные сундуки', description: 'Аддон', version: [1, 0, 0] as [number, number, number], kind: 'behavior' as const, rootPath: 'C:\\BDS\\behavior_packs\\smart', source: 'server' as const, iconDataUrl: 'data:image/png;base64,aQ==', dependencies: ['00000000-0000-4000-8000-000000000001'], enabled: true },
  { id: '00000000-0000-4000-8000-000000000003', name: 'vanilla_1.26.40', description: '', version: [1, 0, 0] as [number, number, number], kind: 'resource' as const, rootPath: 'C:\\BDS\\resource_packs\\vanilla_1.26.40', source: 'server' as const, dependencies: [], enabled: false },
  { id: '00000000-0000-4000-8000-000000000004', name: 'Локальный HUD', description: 'Из Minecraft', version: [1, 0, 0] as [number, number, number], kind: 'resource' as const, rootPath: 'C:\\Minecraft\\resource_packs\\hud', source: 'minecraft' as const, iconDataUrl: 'data:image/png;base64,aQ==', dependencies: [] },
  { id: '00000000-0000-4000-8000-000000000005', name: 'Локальный аддон', description: 'Из Minecraft', version: [1, 0, 0] as [number, number, number], kind: 'behavior' as const, rootPath: 'C:\\Minecraft\\behavior_packs\\addon', source: 'minecraft' as const, iconDataUrl: 'data:image/png;base64,aQ==', dependencies: [] }
]

let api: Record<string, ReturnType<typeof vi.fn>>

beforeEach(() => {
  api = {
    listServers: vi.fn().mockResolvedValue([server]),
    getDefaultServerRoot: vi.fn().mockResolvedValue('C:\\Users\\User\\Documents\\Bedrock Servers'),
    listMinecraftRoots: vi.fn().mockResolvedValue(['C:\\Minecraft\\games\\com.mojang']), selectAndAddMinecraftRoot: vi.fn().mockResolvedValue(null),
    addServer: vi.fn(), createServer: vi.fn().mockResolvedValue(server), removeServer: vi.fn(), deleteServer: vi.fn(), selectBdsFolder: vi.fn(), selectDestinationFolder: vi.fn().mockResolvedValue('D:\\Servers'),
    startServer: vi.fn().mockResolvedValue(undefined), stopServer: vi.fn(), restartServer: vi.fn(), sendCommand: vi.fn(), saveEndpoint: vi.fn(),
    listPacks: vi.fn().mockResolvedValue(packs), importFromMinecraft: vi.fn(), selectAndImportPack: vi.fn().mockResolvedValue(false), togglePack: vi.fn(), reorderPacks: vi.fn(),
    listBackups: vi.fn().mockResolvedValue([]), createBackup: vi.fn().mockResolvedValue({}),
    readPlayers: vi.fn().mockResolvedValue({ allowlist: [{ name: 'Builder', xuid: '42' }], permissions: [{ xuid: '42', permission: 'operator' }] }), savePlayers: vi.fn(),
    readSettings: vi.fn().mockResolvedValue({}), saveSettings: vi.fn(),
    getLogs: vi.fn().mockResolvedValue([]), onStatus: vi.fn(() => () => {}), onLog: vi.fn(() => () => {})
  }
  Object.defineProperty(window, 'bedrock', { configurable: true, value: api })
})

afterEach(() => { cleanup(); vi.useRealTimers() })

async function renderReady(): Promise<void> {
  render(<App />)
  await screen.findByRole('heading', { name: 'Тестовый сервер' })
}

describe('App shell', () => {
  it('uses the project brand artwork and structurally centred icon tiles', async () => {
    await renderReady()
    expect(screen.getByTestId('brand-mark')).toBeInTheDocument()
    const iconTiles = document.querySelectorAll('.icon-tile')
    expect(iconTiles.length).toBeGreaterThanOrEqual(4)
    expect(iconTiles[0]?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('opens an accessible create-server dialog with standard and custom placement', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Создать сервер' }))
    const dialog = screen.getByRole('dialog', { name: 'Создать новый сервер' })
    expect(dialog).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Стандартное размещение/ })).toBeChecked()
    expect(await screen.findByText('C:\\Users\\User\\Documents\\Bedrock Servers')).toBeVisible()
    expect(api.selectDestinationFolder).not.toHaveBeenCalled()
  })

  it('creates in standard placement without invoking a native folder picker', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Создать сервер' }))
    fireEvent.change(screen.getByLabelText('Название сервера'), { target: { value: 'Домашний мир' } })
    fireEvent.click(screen.getByRole('button', { name: /^Создать$/ }))
    await waitFor(() => expect(api.createServer).toHaveBeenCalledWith(expect.objectContaining({ name: 'Домашний мир', placement: 'standard' })))
    expect(api.selectDestinationFolder).not.toHaveBeenCalled()
  })

  it('lets the user choose a custom parent folder', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Создать сервер' }))
    fireEvent.click(screen.getByRole('radio', { name: /Своё размещение/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать папку' }))
    expect(await screen.findByText('D:\\Servers')).toBeVisible()
    expect(api.selectDestinationFolder).toHaveBeenCalledOnce()
  })
})

describe('Packages workspace', () => {
  it('does not show a success toast when archive selection is canceled', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Пакеты' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Из архива' }))

    await waitFor(() => expect(api.selectAndImportPack).toHaveBeenCalledWith(server.id))
    expect(screen.queryByText('Пакеты из архива импортированы')).not.toBeInTheDocument()
  })

  it('separates server, Minecraft and iconless packs, then filters by kind', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Пакеты' }))
    await screen.findByRole('heading', { name: 'Аддоны и ресурсы' })
    expect(screen.getByRole('tab', { name: /На сервере/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /Из Minecraft/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Без иконки/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Аддоны/ }))
    expect(screen.getByRole('heading', { name: 'Умные сундуки' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Красивые блоки' })).not.toBeInTheDocument()
  })

  it('searches packs and exposes a functional priority view', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Пакеты' }))
    await screen.findByRole('heading', { name: 'Красивые блоки' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск пакетов' }), { target: { value: 'сундуки' } })
    expect(screen.getByRole('heading', { name: 'Умные сундуки' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Красивые блоки' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Приоритет' }))
    expect(screen.getAllByText(/Выше — важнее/)).toHaveLength(2)
  })
})

describe('Settings workspace', () => {
  it('shows detected Minecraft roots and can add a custom location', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Настройки' }))
    expect(await screen.findByText('C:\\Minecraft\\games\\com.mojang')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Добавить папку Minecraft' }))
    await waitFor(() => expect(api.selectAndAddMinecraftRoot).toHaveBeenCalledOnce())
    expect(screen.queryByText('Папка Minecraft добавлена')).not.toBeInTheDocument()
  })

  it('requires confirmation before moving server files to the recycle bin', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Настройки' }))
    fireEvent.click(screen.getByRole('button', { name: 'Удалить сервер с диска' }))
    expect(screen.getByRole('dialog', { name: 'Удалить сервер' })).toBeVisible()
    expect(api.deleteServer).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Переместить в корзину' }))
    await waitFor(() => expect(api.deleteServer).toHaveBeenCalledWith(server.id))
  })
})

describe('Players workspace', () => {
  it('shows online suggestions, allowlist and permissions without pretending Xbox is connected', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Игроки' }))
    expect(await screen.findByRole('heading', { name: 'Сейчас на сервере' })).toBeVisible()
    expect(screen.getByText('TestBuilder')).toBeVisible()
    expect(screen.getByText('Builder')).toBeVisible()
    expect(screen.getByLabelText('Роль Builder')).toHaveValue('operator')
    expect(screen.getByText(/Xbox.*не подключён/i)).toBeVisible()
  })

  it('adds an online player to the allowlist without a duplicate', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Игроки' }))
    await screen.findByText('TestBuilder')
    fireEvent.click(screen.getByRole('button', { name: 'Добавить TestBuilder в белый список' }))
    expect(screen.getAllByText('TestBuilder')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Добавить TestBuilder в белый список' })).not.toBeInTheDocument()
  })
})

describe('Toasts', () => {
  it('stacks operation messages and removes them after ten seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: 'Запустить' }))
    await waitFor(() => expect(screen.getByText('Сервер запускается')).toBeVisible())
    fireEvent.click(screen.getByRole('button', { name: 'Копии' }))
    fireEvent.click(screen.getByRole('button', { name: /^Создать$/ }))
    await waitFor(() => expect(screen.getByText('Резервная копия создана')).toBeVisible())
    expect(screen.getByRole('region', { name: 'Уведомления' }).children).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(10_100)
    expect(screen.queryByText('Сервер запускается')).not.toBeInTheDocument()
    expect(screen.queryByText('Резервная копия создана')).not.toBeInTheDocument()
  })
})
