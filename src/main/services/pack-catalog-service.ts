import { access, cp, mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { PackCategory, PackInfo, PackScanDiagnostic, PackScope, ServerProfile } from '../../shared/schemas'
import { readJson } from './file-utils'
import { discoverPackFolders, scanPackFolder } from './pack-scanner'
import { resolvePackDependencyClosure } from './pack-dependency-service'

type Entry = { pack_id: string; version: [number, number, number]; subpack?: string; [key: string]: unknown }
type PackRoot = { path: string; source: PackInfo['source']; scope?: PackScope }
type PackScanResult = { packs: PackInfo[]; diagnostics: PackScanDiagnostic[] }

export type PackFamily = { familyId: string; category: PackCategory; variants: PackInfo[] }

function logicalPackKey(pack: PackInfo): string {
  return `${pack.kind}:${pack.id}@${pack.version.join('.')}`
}

export function dedupeLogicalPackVariants(packs: PackInfo[]): PackInfo[] {
  const selected = new Map<string, PackInfo>()
  for (const pack of packs) {
    const key = logicalPackKey(pack)
    const current = selected.get(key)
    if (!current || (pack.scope === 'world' && current.scope !== 'world')) selected.set(key, pack)
  }
  return [...selected.values()]
}

export function groupPackFamilies(packs: PackInfo[]): PackFamily[] {
  const families = new Map<string, PackInfo[]>()
  for (const pack of packs) families.set(pack.familyId, [...(families.get(pack.familyId) ?? []), pack])
  return [...families.entries()].map(([familyId, variants]) => ({
    familyId,
    category: variants.every((variant) => variant.category === 'technical') ? 'technical' : variants[0]?.category ?? 'technical',
    variants
  }))
}

export async function scanPackRoots(roots: PackRoot[]): Promise<PackScanResult> {
  const results: PackInfo[] = []
  const diagnostics: PackScanDiagnostic[] = []
  for (const root of roots) {
    try { await access(root.path) } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      diagnostics.push({ code: 'unreadable-root', path: root.path, message: (error as Error).message })
      continue
    }
    const discovered = await discoverPackFolders(root.path)
    diagnostics.push(...discovered.diagnostics)
    for (const packRoot of discovered.roots) {
      try {
        results.push(await scanPackFolder(packRoot, root.source, root.scope ?? 'shared'))
      } catch (error) {
        diagnostics.push({ code: 'invalid-manifest', path: packRoot, message: (error as Error).message })
      }
    }
  }
  return { packs: results, diagnostics }
}

export class PackCatalogService {
  private readonly minecraftRoots: string[]
  private diagnostics: PackScanDiagnostic[] = []

  constructor(minecraftRoots: string | string[]) {
    this.minecraftRoots = [...new Set(Array.isArray(minecraftRoots) ? minecraftRoots : [minecraftRoots])]
  }

  getDiagnostics(): PackScanDiagnostic[] { return [...this.diagnostics] }
  getMinecraftRoots(): string[] { return [...this.minecraftRoots] }
  addMinecraftRoot(rootPath: string): void {
    if (!this.minecraftRoots.some((path) => path.toLocaleLowerCase('en-US') === rootPath.toLocaleLowerCase('en-US'))) this.minecraftRoots.push(rootPath)
  }

  async list(server: ServerProfile): Promise<PackInfo[]> {
    const world = join(server.rootPath, 'worlds', server.levelName)
    const serverScan = await scanPackRoots([
      { path: join(server.rootPath, 'resource_packs'), source: 'server' },
      { path: join(server.rootPath, 'behavior_packs'), source: 'server' },
      { path: join(world, 'resource_packs'), source: 'server', scope: 'world' },
      { path: join(world, 'behavior_packs'), source: 'server', scope: 'world' }
    ])
    const minecraftWorldRoots: PackRoot[] = []
    for (const root of this.minecraftRoots) {
      const worlds = await readdir(join(root, 'minecraftWorlds'), { withFileTypes: true }).catch(() => [])
      for (const entry of worlds) if (entry.isDirectory()) minecraftWorldRoots.push(
        { path: join(root, 'minecraftWorlds', entry.name, 'resource_packs'), source: 'minecraft', scope: 'world' },
        { path: join(root, 'minecraftWorlds', entry.name, 'behavior_packs'), source: 'minecraft', scope: 'world' }
      )
    }
    const minecraftScan = await scanPackRoots([...this.minecraftRoots.flatMap((root) => [
      { path: join(root, 'resource_packs'), source: 'minecraft' as const },
      { path: join(root, 'behavior_packs'), source: 'minecraft' as const },
      { path: join(root, 'development_resource_packs'), source: 'minecraft' as const },
      { path: join(root, 'development_behavior_packs'), source: 'minecraft' as const }
    ]), ...minecraftWorldRoots])
    this.diagnostics = [...serverScan.diagnostics, ...minecraftScan.diagnostics]
    const enabledResources = await readJson<Entry[]>(join(world, 'world_resource_packs.json'), [])
    const enabledBehaviors = await readJson<Entry[]>(join(world, 'world_behavior_packs.json'), [])
    const active = (pack: PackInfo, entries: Entry[]): Partial<PackInfo> => {
      const index = entries.findIndex((entry) => entry.pack_id === pack.id && entry.version.join('.') === pack.version.join('.'))
      return index < 0 ? { enabled: false } : { enabled: true, order: index, subpack: entries[index]?.subpack }
    }
    const serverPacks = dedupeLogicalPackVariants(serverScan.packs)
      .map((pack) => ({ ...pack, ...active(pack, pack.kind === 'resource' ? enabledResources : enabledBehaviors) }))
    const seenMinecraft = new Set<string>()
    const minecraftPacks = minecraftScan.packs.filter((pack) => {
      const key = `${pack.familyId}@${pack.version.join('.')}:${pack.scope}`
      if (seenMinecraft.has(key)) return false
      seenMinecraft.add(key)
      return true
    })
    return [...serverPacks, ...minecraftPacks]
  }

  async importFromMinecraft(server: ServerProfile, packId: string): Promise<void> {
    const catalog = await this.list(server)
    const pack = catalog.find((candidate) => candidate.source === 'minecraft' && (candidate.variantId === packId || candidate.id === packId))
    if (!pack) throw new Error('PACK_NOT_FOUND')
    const closure = resolvePackDependencyClosure(catalog, [pack.variantId])
    if (closure.missing.length) throw new Error(`PACK_DEPENDENCY_MISSING:${closure.missing.map((item) => `${item.uuid}@${item.version?.join('.') ?? '*'}`).join(',')}`)
    const installed = catalog.filter((candidate) => candidate.source === 'server')
    const created: string[] = []
    try {
      for (const member of closure.packs.filter((candidate) => candidate.source === 'minecraft')) {
        if (installed.some((candidate) => candidate.id === member.id && candidate.version.join('.') === member.version.join('.'))) continue
        const destinationRoot = join(server.rootPath, member.kind === 'resource' ? 'resource_packs' : 'behavior_packs')
        const destination = join(destinationRoot, `managed_${member.id}_${member.version.join('_')}`)
        await mkdir(destinationRoot, { recursive: true })
        await cp(member.rootPath, destination, { recursive: true, force: false, errorOnExist: true })
        created.push(destination)
      }
    } catch (error) {
      await Promise.all(created.reverse().map((path) => rm(path, { recursive: true, force: true })))
      throw error
    }
  }
}
