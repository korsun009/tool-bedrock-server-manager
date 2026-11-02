import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { discoverMinecraftRoots } from '../../src/main/services/minecraft-discovery-service'
import { PackCatalogService, groupPackFamilies } from '../../src/main/services/pack-catalog-service'
import { resolvePackDependencyClosure } from '../../src/main/services/pack-dependency-service'
import { detectServer } from '../../src/main/services/server-discovery'

const liveRoot = process.env.BDS_LIVE_ROOT?.trim()

async function countManifests(root: string): Promise<number> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => [])
  return entries.filter((entry) => entry.isFile() && entry.name.toLocaleLowerCase('en-US') === 'manifest.json').length
}

describe.skipIf(!liveRoot)('live read-only pack catalog audit', () => {
  it('accounts for every server manifest and all active pack dependencies', async () => {
    const detected = await detectServer(liveRoot!)
    const roots = await discoverMinecraftRoots({ localAppDataRoot: process.env.LOCALAPPDATA, roamingAppDataRoot: process.env.APPDATA })
    const service = new PackCatalogService(roots.map((root) => root.path))
    const server = { id: '44444444-4444-4444-8444-444444444444', name: 'Live audit', ...detected, host: '', color: '#52a535' }
    const packs = await service.list(server)
    const serverPacks = packs.filter((pack) => pack.source === 'server')
    const minecraftPacks = packs.filter((pack) => pack.source === 'minecraft')
    const rawManifestCount = await Promise.all([
      join(server.rootPath, 'resource_packs'), join(server.rootPath, 'behavior_packs'),
      join(server.rootPath, 'worlds', server.levelName, 'resource_packs'), join(server.rootPath, 'worlds', server.levelName, 'behavior_packs')
    ].map(countManifests)).then((counts) => counts.reduce((total, value) => total + value, 0))
    const enabled = serverPacks.filter((pack) => pack.enabled)
    const closure = resolvePackDependencyClosure(serverPacks, enabled.map((pack) => pack.variantId))
    const diagnostics = service.getDiagnostics()
    const serverDiagnostics = diagnostics.filter((item) => item.path.toLocaleLowerCase('en-US').startsWith(server.rootPath.toLocaleLowerCase('en-US')))
    const report = {
      discoveredMinecraftRoots: roots.length,
      rawServerManifests: rawManifestCount,
      catalogServerPacks: serverPacks.length,
      serverResources: serverPacks.filter((pack) => pack.kind === 'resource').length,
      serverAddons: serverPacks.filter((pack) => pack.kind === 'behavior').length,
      enabledResources: enabled.filter((pack) => pack.kind === 'resource').length,
      enabledAddons: enabled.filter((pack) => pack.kind === 'behavior').length,
      technicalFamilies: groupPackFamilies(packs.filter((pack) => !pack.iconDataUrl)).length,
      minecraftPacks: minecraftPacks.length,
      missingEnabledDependencies: closure.missing,
      serverDiagnostics: serverDiagnostics.map((item) => ({ code: item.code, path: item.path.slice(server.rootPath.length), message: item.message.slice(0, 500) })),
      diagnosticsByCode: diagnostics.reduce<Record<string, number>>((counts, item) => ({ ...counts, [item.code]: (counts[item.code] ?? 0) + 1 }), {})
    }
    console.info(`LIVE_PACK_AUDIT=${JSON.stringify(report)}`)
    expect(serverPacks.length + serverDiagnostics.filter((item) => item.code === 'invalid-manifest').length).toBe(rawManifestCount)
    expect(closure.missing).toEqual([])
    expect(JSON.parse(await readFile(join(server.rootPath, 'worlds', server.levelName, 'world_resource_packs.json'), 'utf8'))).toHaveLength(report.enabledResources)
    expect(JSON.parse(await readFile(join(server.rootPath, 'worlds', server.levelName, 'world_behavior_packs.json'), 'utf8'))).toHaveLength(report.enabledAddons)
  }, 60_000)
})
