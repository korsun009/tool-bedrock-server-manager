import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { discoverPackFolders, scanPackFolder } from '../../src/main/services/pack-scanner'
import { groupPackFamilies, PackCatalogService } from '../../src/main/services/pack-catalog-service'
import { reorderWorldPackList, updateWorldPackList } from '../../src/main/services/world-pack-service'
import type { ServerProfile } from '../../src/shared/schemas'

const manifest = {
  format_version: 2,
  header: { name: 'Красивые блоки', description: 'Тест', uuid: '95fe9d0b-ddf1-4524-844f-438aacfd0b17', version: [1, 2, 3] as [number, number, number] },
  modules: [{ type: 'resources', uuid: 'a0c9472e-4104-472e-9630-7ac042f52806', version: [1, 2, 3] }]
}

describe('pack scanner', () => {
  it('reads metadata and icon from a resource-pack directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pack-'))
    await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest))
    await writeFile(join(root, 'pack_icon.png'), Buffer.from([137, 80, 78, 71]))
    const result = await scanPackFolder(root, 'minecraft')
    expect(result).toMatchObject({ name: 'Красивые блоки', kind: 'resource', version: [1, 2, 3] })
    expect(result.iconDataUrl).toMatch(/^data:image\/png;base64,/)
    expect(result.variantId).toContain(`${manifest.header.uuid}@1.2.3`)
    expect(result.familyId).toBe(`resource:${manifest.header.uuid}`)
    expect(result.category).toBe('resource')
  })

  it('keeps pack UUID dependencies separate from Script API module dependencies', async () => {
    const root = await mkdtemp(join(tmpdir(), 'script-pack-'))
    await writeFile(join(root, 'manifest.json'), JSON.stringify({
      format_version: 2,
      header: { name: 'Script Pack', uuid: '0be9ea84-e7ac-4a8f-9a7a-d208ac5ed900', version: [1, 1, 0] },
      modules: [{ type: 'script', uuid: '7eab692d-4121-4358-bc1e-5a83df8f8323', version: [1, 1, 0] }],
      dependencies: [
        { module_name: '@minecraft/server', version: '2.9.0' },
        { uuid: 'ef661401-5753-4f65-b5e2-5ab63d236f1d', version: [2, 0, 0] }
      ]
    }))
    await writeFile(join(root, 'pack_icon.png'), Buffer.from([137, 80, 78, 71]))

    const result = await scanPackFolder(root, 'server')

    expect(result.kind).toBe('behavior')
    expect(result.dependencies).toEqual(['ef661401-5753-4f65-b5e2-5ab63d236f1d'])
    expect(result.packDependencies).toEqual([{ uuid: 'ef661401-5753-4f65-b5e2-5ab63d236f1d', version: [2, 0, 0] }])
    expect(result.moduleDependencies).toEqual([{ moduleName: '@minecraft/server', version: '2.9.0' }])
    expect(result.category).toBe('addon')
  })

  it('reads JSONC comments and trailing commas used by bundled BDS packs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'jsonc-pack-'))
    await writeFile(join(root, 'manifest.json'), `{
      // Built-in dependency comment
      "format_version": 2,
      "header": { "name": "JSONC Pack", "uuid": "0fba4063-dba1-4281-9b89-ff9390653530", "version": [1, 0, 0], },
      "modules": [{ "type": "resources", "uuid": "d4646532-92b7-4b69-b7eb-5c20159b854c", "version": [1, 0, 0] }],
      "dependencies": [{ /* paired behavior */ "uuid": "6baf8b62-8948-4c99-bb1e-a0cb35dc4579", "version": [1, 0, 0] }],
    }`)

    const result = await scanPackFolder(root, 'server')

    expect(result.name).toBe('JSONC Pack')
    expect(result.packDependencies).toEqual([{ uuid: '6baf8b62-8948-4c99-bb1e-a0cb35dc4579', version: [1, 0, 0] }])
  })

  it('rejects oversized manifests and ignores oversized preview icons', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bounded-pack-'))
    await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest))
    await writeFile(join(root, 'pack_icon.png'), Buffer.alloc(4 * 1024 * 1024 + 1))
    expect((await scanPackFolder(root, 'server')).iconDataUrl).toBeUndefined()

    await writeFile(join(root, 'manifest.json'), `${JSON.stringify(manifest)}${' '.repeat(2 * 1024 * 1024)}`)
    const discovery = await discoverPackFolders(root)
    expect(discovery.roots).toEqual([])
    expect(discovery.diagnostics[0]?.message).toContain('FILE_TOO_LARGE')
  })

  it('discovers wrapped pack folders recursively and reports invalid manifests', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pack-discovery-'))
    const wrapped = join(root, 'wrapper', 'actual-pack')
    const invalid = join(root, 'broken-pack')
    await Promise.all([mkdir(wrapped, { recursive: true }), mkdir(invalid, { recursive: true })])
    await writeFile(join(wrapped, 'manifest.json'), JSON.stringify(manifest))
    await writeFile(join(invalid, 'manifest.json'), '{bad json')

    const result = await discoverPackFolders(root, { maxDepth: 3 })

    expect(result.roots).toEqual([wrapped])
    expect(result.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'invalid-manifest', path: invalid })
    ]))
  })

  it('stops recursive discovery at the configured depth', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pack-depth-'))
    const tooDeep = join(root, 'one', 'two')
    await mkdir(tooDeep, { recursive: true })
    await writeFile(join(tooDeep, 'manifest.json'), JSON.stringify(manifest))

    const result = await discoverPackFolders(root, { maxDepth: 1 })

    expect(result.roots).toEqual([])
    expect(result.diagnostics.some((item) => item.code === 'depth-limit')).toBe(true)
  })
})

describe('world pack list', () => {
  it('creates a backup and atomically enables one pack without duplicates', async () => {
    const root = await mkdtemp(join(tmpdir(), 'world-'))
    const target = join(root, 'world_resource_packs.json')
    await writeFile(target, '[]\n')
    const first = await updateWorldPackList(target, { pack_id: manifest.header.uuid, version: manifest.header.version }, true)
    await updateWorldPackList(target, { pack_id: manifest.header.uuid, version: manifest.header.version }, true)
    const actual = JSON.parse(await readFile(target, 'utf8'))
    expect(actual).toHaveLength(1)
    expect(first.backupPath).toContain('.backup-')
  })

  it('keeps an enabled pack in place and preserves its subpack and unknown fields', async () => {
    const root = await mkdtemp(join(tmpdir(), 'world-preserve-'))
    const target = join(root, 'world_resource_packs.json')
    const secondId = 'f514eb9f-c3cc-4f70-9a52-f53ec5756716'
    await writeFile(target, `${JSON.stringify([
      { pack_id: manifest.header.uuid, version: manifest.header.version, subpack: 'quality', custom: true },
      { pack_id: secondId, version: [1, 0, 0] }
    ], null, 2)}\n`)

    await updateWorldPackList(target, { pack_id: manifest.header.uuid, version: [1, 2, 4] }, true)

    const actual = JSON.parse(await readFile(target, 'utf8'))
    expect(actual).toEqual([
      { pack_id: manifest.header.uuid, version: [1, 2, 4], subpack: 'quality', custom: true },
      { pack_id: secondId, version: [1, 0, 0] }
    ])
  })

  it('reorders the exact active pack set without losing subpack metadata', async () => {
    const root = await mkdtemp(join(tmpdir(), 'world-reorder-'))
    const target = join(root, 'world_resource_packs.json')
    const second = { pack_id: 'f514eb9f-c3cc-4f70-9a52-f53ec5756716', version: [1, 0, 0] as [number, number, number] }
    await writeFile(target, `${JSON.stringify([
      { pack_id: manifest.header.uuid, version: manifest.header.version, subpack: 'quality' },
      second
    ], null, 2)}\n`)

    await reorderWorldPackList(target, [second, { pack_id: manifest.header.uuid, version: manifest.header.version }])

    const actual = JSON.parse(await readFile(target, 'utf8'))
    expect(actual.map((entry: { pack_id: string }) => entry.pack_id)).toEqual([second.pack_id, manifest.header.uuid])
    expect(actual[1].subpack).toBe('quality')
  })

  it('refuses a reorder that changes the active pack set', async () => {
    const root = await mkdtemp(join(tmpdir(), 'world-invalid-reorder-'))
    const target = join(root, 'world_resource_packs.json')
    const original = `${JSON.stringify([{ pack_id: manifest.header.uuid, version: manifest.header.version }], null, 2)}\n`
    await writeFile(target, original)

    await expect(reorderWorldPackList(target, [{ pack_id: 'f514eb9f-c3cc-4f70-9a52-f53ec5756716', version: [1, 0, 0] }])).rejects.toThrow('WORLD_PACK_ORDER_MISMATCH')
    expect(await readFile(target, 'utf8')).toBe(original)
  })
})

describe('pack catalog', () => {
  it('prefers the world copy when the same active pack also exists in shared BDS storage', async () => {
    const root = await mkdtemp(join(tmpdir(), 'catalog-deduplicate-'))
    const serverRoot = join(root, 'server')
    const worldRoot = join(serverRoot, 'worlds', 'world')
    const sharedPack = join(serverRoot, 'resource_packs', 'shared-copy')
    const worldPack = join(worldRoot, 'resource_packs', 'world-copy')
    await Promise.all([mkdir(sharedPack, { recursive: true }), mkdir(worldPack, { recursive: true })])
    await writeFile(join(sharedPack, 'manifest.json'), JSON.stringify({ ...manifest, header: { ...manifest.header, name: 'Shared copy' } }))
    await writeFile(join(worldPack, 'manifest.json'), JSON.stringify({ ...manifest, header: { ...manifest.header, name: 'World copy' } }))
    await writeFile(join(worldRoot, 'world_resource_packs.json'), JSON.stringify([{ pack_id: manifest.header.uuid, version: manifest.header.version }]))
    const server: ServerProfile = {
      id: 'd582a0d4-5195-495e-a203-d969d9d0dc63', name: 'Тест', rootPath: serverRoot,
      executablePath: join(serverRoot, 'bedrock_server.exe'), levelName: 'world', port: 19132,
      portV6: 19133, host: '', color: '#52a535', createdAt: new Date(0).toISOString()
    }

    const matching = (await new PackCatalogService([]).list(server)).filter((pack) => pack.source === 'server' && pack.id === manifest.header.uuid)

    expect(matching).toHaveLength(1)
    expect(matching[0]).toMatchObject({ name: 'World copy', scope: 'world', enabled: true, order: 0 })
  })

  it('combines packs from the current GDK and legacy UWP Minecraft roots', async () => {
    const root = await mkdtemp(join(tmpdir(), 'catalog-'))
    const serverRoot = join(root, 'server')
    const worldRoot = join(serverRoot, 'worlds', 'world')
    const gdkPack = join(root, 'gdk', 'resource_packs', 'current-pack')
    const uwpPack = join(root, 'uwp', 'resource_packs', 'legacy-pack')
    await Promise.all([mkdir(worldRoot, { recursive: true }), mkdir(gdkPack, { recursive: true }), mkdir(uwpPack, { recursive: true })])
    await writeFile(join(gdkPack, 'manifest.json'), JSON.stringify(manifest))
    await writeFile(join(uwpPack, 'manifest.json'), JSON.stringify({ ...manifest, header: { ...manifest.header, name: 'Старый пак', uuid: 'f514eb9f-c3cc-4f70-9a52-f53ec5756716' } }))
    const server: ServerProfile = {
      id: 'd582a0d4-5195-495e-a203-d969d9d0dc63', name: 'Тест', rootPath: serverRoot,
      executablePath: join(serverRoot, 'bedrock_server.exe'), levelName: 'world', port: 19132,
      portV6: 19133, host: '', color: '#52a535', createdAt: new Date(0).toISOString()
    }

    const packs = await new PackCatalogService([join(root, 'gdk'), join(root, 'uwp')]).list(server)

    expect(packs.filter((pack) => pack.source === 'minecraft').map((pack) => pack.name)).toEqual(['Красивые блоки', 'Старый пак'])
  })

  it('includes packs stored inside the active world and nested Minecraft wrappers', async () => {
    const root = await mkdtemp(join(tmpdir(), 'catalog-world-'))
    const serverRoot = join(root, 'server')
    const worldRoot = join(serverRoot, 'worlds', 'world')
    const worldPack = join(worldRoot, 'resource_packs', 'world-only')
    const wrappedMinecraftPack = join(root, 'minecraft', 'behavior_packs', 'wrapper', 'actual')
    await Promise.all([mkdir(worldPack, { recursive: true }), mkdir(wrappedMinecraftPack, { recursive: true })])
    await writeFile(join(worldPack, 'manifest.json'), JSON.stringify({ ...manifest, header: { ...manifest.header, name: 'World pack', uuid: '58e55da4-8fba-441f-a7cf-f7079cc680ab' } }))
    await writeFile(join(wrappedMinecraftPack, 'manifest.json'), JSON.stringify({
      format_version: 2,
      header: { name: 'Wrapped behavior', uuid: '8c5ed66e-1cbe-4a70-970f-a9585e456d5a', version: [2, 1, 0] },
      modules: [{ type: 'script', uuid: '9ba795b8-b25c-470a-a380-4211225d4455', version: [2, 1, 0] }],
      dependencies: [{ module_name: '@minecraft/server', version: '1.15.0' }]
    }))
    const server: ServerProfile = {
      id: 'd582a0d4-5195-495e-a203-d969d9d0dc63', name: 'Тест', rootPath: serverRoot,
      executablePath: join(serverRoot, 'bedrock_server.exe'), levelName: 'world', port: 19132,
      portV6: 19133, host: '', color: '#52a535', createdAt: new Date(0).toISOString()
    }

    const packs = await new PackCatalogService(join(root, 'minecraft')).list(server)

    expect(packs).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'World pack', source: 'server', scope: 'world' }),
      expect.objectContaining({ name: 'Wrapped behavior', source: 'minecraft', kind: 'behavior' })
    ]))
  })

  it('groups iconless variants by family as technical packs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'family-'))
    const first = join(root, 'vanilla-1')
    const second = join(root, 'vanilla-2')
    await Promise.all([mkdir(first), mkdir(second)])
    await writeFile(join(first, 'manifest.json'), JSON.stringify(manifest))
    await writeFile(join(second, 'manifest.json'), JSON.stringify({ ...manifest, header: { ...manifest.header, version: [1, 2, 4] } }))
    const packs = await Promise.all([scanPackFolder(first, 'server'), scanPackFolder(second, 'server')])

    const families = groupPackFamilies(packs)

    expect(families).toHaveLength(1)
    expect(families[0]).toMatchObject({ familyId: `resource:${manifest.header.uuid}`, category: 'technical' })
    expect(families[0]?.variants).toHaveLength(2)
  })
})
