import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { BackupInfo, PlayersFile, ServerSettings } from '../../shared/api'
import { addServerRequestSchema, createServerRequestSchema, endpointRequestSchema, serverProfileSchema, type PackInfo, type Registry, type ServerOverview, type ServerProfile } from '../../shared/schemas'
import { BackupService } from './backup-service'
import { detectServer, parseProperties, serializeProperties } from './server-discovery'
import { findExternalBedrockPid } from './external-process-service'
import { RegistryService } from './registry-service'
import { ServerProcessService } from './server-process-service'
import { PackCatalogService } from './pack-catalog-service'
import { PlayerService } from './player-service'
import { SettingsService } from './settings-service'
import { reorderWorldPackList, updateWorldPackList } from './world-pack-service'
import { extractPackArchive } from './archive-service'
import { discoverPackFolders, scanPackFolder } from './pack-scanner'
import { safeName } from './file-utils'
import { findAvailablePort, validateUniquePorts } from './port-service'
import { BdsTemplateService } from './bds-template-service'
import { KnownPlayerService } from './known-player-service'
import { resolvePackDependencyClosure } from './pack-dependency-service'
import { dedupeArchivePackVariants } from './pack-dedupe-service'

export class AppController {
  private registry: Registry = { version: 1, servers: [] }
  readonly processes = new ServerProcessService()
  constructor(
    private readonly registryService: RegistryService,
    private readonly packs: PackCatalogService,
    private readonly backups: BackupService,
    private readonly players = new PlayerService(),
    private readonly settings = new SettingsService(),
    private readonly options: {
      defaultServersRoot?: string
      templates?: BdsTemplateService
      knownPlayers?: KnownPlayerService
      trashItem?: (path: string) => Promise<void>
    } = {}
  ) {
    this.processes.on('player', (event: { serverId: string; action: string; name: string; xuid: string }) => {
      if (event.action === 'connected') void this.options.knownPlayers?.observe(event.serverId, event).catch(() => undefined)
    })
  }

  async initialize(): Promise<void> {
    this.registry = await this.registryService.load()
    for (const root of this.registryService.getSettings().minecraftRoots) this.packs.addMinecraftRoot(root)
  }

  private server(id: string): ServerProfile { const value = this.registry.servers.find((server) => server.id === id); if (!value) throw new Error('SERVER_NOT_FOUND'); return value }
  private runtime(server: ServerProfile): ServerOverview['runtime'] {
    const managed = this.processes.status(server.id)
    if (managed.state !== 'stopped') return managed
    const pid = findExternalBedrockPid(server.executablePath)
    return pid ? { state: 'external', pid, players: [] } : managed
  }
  private requireStopped(server: ServerProfile): void { const state = this.runtime(server).state; if (state !== 'stopped' && state !== 'crashed') throw new Error('Сначала безопасно остановите сервер') }

  async listServers(): Promise<ServerOverview[]> { return this.registry.servers.map((server) => ({ ...server, runtime: this.runtime(server), endpoint: `${server.host || '127.0.0.1'}:${server.port}` })) }
  getDefaultServerRoot(): string { if (!this.options.defaultServersRoot) throw new Error('DEFAULT_SERVER_ROOT_NOT_CONFIGURED'); return this.options.defaultServersRoot }
  listMinecraftRoots(): string[] { return this.packs.getMinecraftRoots() }
  async addMinecraftRoot(rootPath: string): Promise<void> {
    const knownLayout = ['resource_packs', 'behavior_packs', 'development_resource_packs', 'development_behavior_packs', 'minecraftWorlds']
    const entries = await readdir(rootPath, { withFileTypes: true }).catch(() => [])
    if (!entries.some((entry) => entry.isDirectory() && knownLayout.includes(entry.name))) throw new Error('MINECRAFT_ROOT_NOT_RECOGNIZED')
    await this.registryService.addMinecraftRoot(rootPath)
    this.packs.addMinecraftRoot(rootPath)
  }
  async addServer(raw: unknown): Promise<ServerOverview> {
    const input = addServerRequestSchema.parse(raw); const detected = await detectServer(input.rootPath)
    const profile = serverProfileSchema.parse({ id: randomUUID(), name: input.name, ...detected, host: input.host, color: '#52a535', createdAt: new Date().toISOString() })
    if (this.registry.servers.some((server) => server.rootPath.toLowerCase() === profile.rootPath.toLowerCase())) throw new Error('SERVER_ALREADY_REGISTERED')
    validateUniquePorts([...this.registry.servers, profile]); this.registry.servers.push(profile); await this.registryService.save(this.registry)
    return { ...profile, runtime: this.runtime(profile), endpoint: `${profile.host || '127.0.0.1'}:${profile.port}` }
  }
  async createServer(raw: unknown): Promise<ServerOverview> {
    const input = createServerRequestSchema.parse(raw)
    const template = this.server(input.templateServerId)
    this.requireStopped(template)
    const parentPath = input.placement === 'standard' ? this.getDefaultServerRoot() : input.parentPath!
    const used = this.registry.servers.flatMap((server) => [server.port, server.portV6])
    const port = findAvailablePort(used, 19132); const portV6 = findAvailablePort([...used, port], port + 1)
    const destination = join(parentPath, `${safeName(input.name)}-${port}`)
    const levelName = `server-${port}`
    const templates = this.options.templates ?? new BdsTemplateService()
    await templates.create(template.rootPath, destination, { name: input.name, levelName, port, portV6 })
    try {
      return await this.addServer({ rootPath: destination, name: input.name, host: input.host })
    } catch (error) {
      await rm(destination, { recursive: true, force: true })
      throw error
    }
  }
  async removeServer(id: string): Promise<void> { const server = this.server(id); this.requireStopped(server); this.registry.servers = this.registry.servers.filter((item) => item.id !== id); await this.registryService.save(this.registry) }
  async deleteServer(id: string): Promise<void> {
    const server = this.server(id)
    this.requireStopped(server)
    if (!this.options.trashItem) throw new Error('TRASH_NOT_CONFIGURED')
    await this.options.trashItem(server.rootPath)
    this.registry.servers = this.registry.servers.filter((item) => item.id !== id)
    await this.registryService.save(this.registry)
  }
  startServer(id: string): void { const server = this.server(id); if (this.runtime(server).state === 'external') throw new Error('Сервер уже запущен вне панели'); this.processes.start(server) }
  async stopServer(id: string): Promise<void> { const server = this.server(id); if (this.runtime(server).state === 'external') throw new Error('Внешний процесс нужно один раз остановить в его консоли командой stop'); await this.processes.stop(id) }
  async restartServer(id: string): Promise<void> { const server = this.server(id); if (this.runtime(server).state === 'external') throw new Error('Внешний процесс нужно один раз остановить в его консоли командой stop'); await this.processes.restart(server) }
  sendCommand(id: string, command: string): void { this.processes.command(id, command) }
  async saveEndpoint(id: string, raw: unknown): Promise<void> {
    const server = this.server(id); this.requireStopped(server); const value = endpointRequestSchema.parse({ ...(raw as object), serverId: id })
    const next = this.registry.servers.map((item) => item.id === id ? { ...item, host: value.host, port: value.port, portV6: value.portV6 } : item)
    validateUniquePorts(next); this.registry.servers = next
    const path = join(server.rootPath, 'server.properties'); const original = await readFile(path, 'utf8'); const properties = parseProperties(original); properties.set('server-port', String(value.port)); properties.set('server-portv6', String(value.portV6)); await writeFile(`${path}.backup-${Date.now()}`, original, 'utf8'); await writeFile(path, serializeProperties(original, properties), 'utf8'); await this.registryService.save(this.registry)
  }
  getLogs(id: string): string[] { this.server(id); return this.processes.logs(id) }
  listPacks(id: string): Promise<PackInfo[]> { return this.packs.list(this.server(id)) }
  importFromMinecraft(id: string, packId: string): Promise<void> { const server = this.server(id); this.requireStopped(server); return this.packs.importFromMinecraft(server, packId) }
  async importArchive(id: string, archivePath: string): Promise<void> {
    const server = this.server(id); this.requireStopped(server); const extracted = await extractPackArchive(archivePath)
    const created: string[] = []
    try {
      const discovery = await discoverPackFolders(extracted, { maxDepth: 6 })
      if (!discovery.roots.length) throw new Error('PACK_MANIFEST_NOT_FOUND')
      const archivePacks = await dedupeArchivePackVariants(await Promise.all(discovery.roots.map((root) => scanPackFolder(root, 'archive'))))
      const installed = (await this.packs.list(server)).filter((pack) => pack.source === 'server')
      const closure = resolvePackDependencyClosure([...installed, ...archivePacks], archivePacks.map((pack) => pack.variantId))
      if (closure.missing.length) throw new Error(`PACK_DEPENDENCY_MISSING:${closure.missing.map((item) => `${item.uuid}@${item.version?.join('.') ?? '*'}`).join(',')}`)
      for (const pack of archivePacks) {
        if (installed.some((candidate) => candidate.id === pack.id && candidate.version.join('.') === pack.version.join('.'))) continue
        const destinationRoot = join(server.rootPath, pack.kind === 'resource' ? 'resource_packs' : 'behavior_packs')
        const destination = join(destinationRoot, `managed_${pack.id}_${pack.version.join('_')}`)
        await mkdir(destinationRoot, { recursive: true })
        await cp(pack.rootPath, destination, { recursive: true, force: false, errorOnExist: true })
        created.push(destination)
      }
    } catch (error) {
      await Promise.all(created.reverse().map((path) => rm(path, { recursive: true, force: true })))
      throw error
    } finally { await rm(extracted, { recursive: true, force: true }) }
  }
  async togglePack(id: string, packId: string, kind: 'resource'|'behavior', enabled: boolean): Promise<void> {
    const server = this.server(id)
    this.requireStopped(server)
    let catalog = await this.packs.list(server)
    let pack = catalog.find((item) => item.source === 'server' && (item.variantId === packId || item.id === packId))
    if (!pack) throw new Error('PACK_NOT_FOUND')
    if (pack.kind !== kind) throw new Error('PACK_KIND_MISMATCH')
    const worldFile = (packKind: PackInfo['kind']): string => join(server.rootPath, 'worlds', server.levelName, packKind === 'resource' ? 'world_resource_packs.json' : 'world_behavior_packs.json')

    if (enabled) {
      const closure = resolvePackDependencyClosure(catalog, [pack.variantId])
      if (closure.missing.length) throw new Error(`PACK_DEPENDENCY_MISSING:${closure.missing.map((item) => `${item.uuid}@${item.version?.join('.') ?? '*'}`).join(',')}`)
      for (const dependency of closure.packs.filter((candidate) => candidate.source === 'minecraft')) await this.packs.importFromMinecraft(server, dependency.variantId)
      catalog = await this.packs.list(server)
      pack = catalog.find((item) => item.source === 'server' && item.id === pack!.id && item.version.join('.') === pack!.version.join('.'))
      if (!pack) throw new Error('PACK_IMPORT_VERIFICATION_FAILED')
      const installedClosure = resolvePackDependencyClosure(catalog.filter((item) => item.source === 'server'), [pack.variantId])
      if (installedClosure.missing.length) throw new Error('PACK_IMPORT_VERIFICATION_FAILED')
      for (const member of installedClosure.packs) {
        await updateWorldPackList(worldFile(member.kind), { pack_id: member.id, version: member.version, ...(member.subpack ? { subpack: member.subpack } : {}) }, true)
      }
      return
    }

    const dependent = catalog.find((candidate) => candidate.source === 'server' && candidate.enabled && candidate.variantId !== pack!.variantId && candidate.packDependencies.some((reference) => reference.uuid === pack!.id && (!reference.version || reference.version.join('.') === pack!.version.join('.'))))
    if (dependent) throw new Error(`PACK_REQUIRED_BY:${dependent.name}`)
    await updateWorldPackList(worldFile(pack.kind), { pack_id: pack.id, version: pack.version, ...(pack.subpack ? { subpack: pack.subpack } : {}) }, false)
  }
  async reorderPacks(id: string, kind: 'resource' | 'behavior', orderedPackIds: string[]): Promise<void> {
    const server = this.server(id)
    this.requireStopped(server)
    const enabled = (await this.packs.list(server)).filter((pack) => pack.source === 'server' && pack.kind === kind && pack.enabled)
    const byId = new Map(enabled.flatMap((pack) => [[pack.variantId, pack], [pack.id, pack]] as Array<[string, PackInfo]>))
    const ordered = orderedPackIds.map((packId) => byId.get(packId))
    if (ordered.some((pack) => !pack) || new Set(ordered.map((pack) => pack?.variantId)).size !== enabled.length || ordered.length !== enabled.length) throw new Error('WORLD_PACK_ORDER_MISMATCH')
    const file = join(server.rootPath, 'worlds', server.levelName, kind === 'resource' ? 'world_resource_packs.json' : 'world_behavior_packs.json')
    await reorderWorldPackList(file, ordered.map((pack) => ({ pack_id: pack!.id, version: pack!.version })))
  }
  async createBackup(id: string): Promise<BackupInfo> { const server = this.server(id); this.requireStopped(server); return this.backups.create(server) }
  listBackups(id: string): Promise<BackupInfo[]> { return this.backups.list(this.server(id)) }
  async readPlayers(id: string): Promise<PlayersFile> {
    const server = this.server(id)
    const value = await this.players.read(server)
    return { ...value, online: this.runtime(server).players, known: await this.options.knownPlayers?.list(id) ?? [] }
  }
  async savePlayers(id: string, value: PlayersFile): Promise<void> { const server = this.server(id); this.requireStopped(server); await this.players.save(server, value) }
  readSettings(id: string): Promise<ServerSettings> { return this.settings.read(this.server(id)) }
  async saveSettings(id: string, value: ServerSettings): Promise<void> { const server = this.server(id); this.requireStopped(server); await this.settings.save(server, value) }
}
