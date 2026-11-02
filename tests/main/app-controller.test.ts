import { access, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { AppController } from '../../src/main/services/app-controller'
import { BackupService } from '../../src/main/services/backup-service'
import { PackCatalogService } from '../../src/main/services/pack-catalog-service'
import { RegistryService } from '../../src/main/services/registry-service'

async function createBdsFixture(root: string): Promise<string> {
  const server = join(root, 'template')
  await mkdir(join(server, 'worlds', 'template-world'), { recursive: true })
  await mkdir(join(server, 'resource_packs', 'vanilla_1.26.40'), { recursive: true })
  await mkdir(join(server, 'resource_packs', 'codex_custom'), { recursive: true })
  await writeFile(join(server, 'bedrock_server.exe'), '')
  await writeFile(join(server, 'server.properties'), 'server-name=Template\nlevel-name=template-world\nserver-port=19132\nserver-portv6=19133\n')
  await writeFile(join(server, 'allowlist.json'), '[]')
  await writeFile(join(server, 'permissions.json'), '[]')
  await writeFile(join(server, 'resource_packs', 'vanilla_1.26.40', 'manifest.json'), '{}')
  await writeFile(join(server, 'resource_packs', 'codex_custom', 'manifest.json'), '{}')
  return server
}

describe('AppController server creation', () => {
  it('starts empty without seeding any personal server', async () => {
    const root = await mkdtemp(join(tmpdir(), 'controller-empty-'))
    const controller = new AppController(
      new RegistryService(join(root, 'registry.json')),
      new PackCatalogService([]),
      new BackupService(join(root, 'backups')),
      undefined,
      undefined,
      { defaultServersRoot: join(root, 'servers') }
    )
    await controller.initialize()
    expect(await controller.listServers()).toEqual([])
  })

  it('creates a clean server in the standard root from the selected template', async () => {
    const root = await mkdtemp(join(tmpdir(), 'controller-create-'))
    const defaultServersRoot = join(root, 'managed-servers')
    const controller = new AppController(
      new RegistryService(join(root, 'registry.json')),
      new PackCatalogService([]),
      new BackupService(join(root, 'backups')),
      undefined,
      undefined,
      { defaultServersRoot }
    )
    await controller.initialize()
    const template = await controller.addServer({ rootPath: await createBdsFixture(root), name: 'Template', host: '' })
    const created = await controller.createServer({
      name: 'Новый сервер', host: '', templateServerId: template.id, placement: 'standard'
    })

    expect(created.rootPath.toLowerCase().startsWith(defaultServersRoot.toLowerCase())).toBe(true)
    expect(await readFile(join(created.rootPath, 'allowlist.json'), 'utf8')).toBe('[]\n')
    await expect(access(join(created.rootPath, 'resource_packs', 'vanilla_1.26.40'))).resolves.toBeUndefined()
    await expect(access(join(created.rootPath, 'resource_packs', 'codex_custom'))).rejects.toThrow()
  })

  it('accepts only a recognizable games\\com.mojang root and persists it', async () => {
    const root = await mkdtemp(join(tmpdir(), 'controller-minecraft-root-'))
    const registryPath = join(root, 'registry.json')
    const controller = new AppController(
      new RegistryService(registryPath),
      new PackCatalogService([]),
      new BackupService(join(root, 'backups'))
    )
    await controller.initialize()
    const minecraftRoot = join(root, 'games', 'com.mojang')
    await mkdir(join(minecraftRoot, 'resource_packs'), { recursive: true })

    await controller.addMinecraftRoot(minecraftRoot)
    expect(controller.listMinecraftRoots()).toEqual([minecraftRoot])
    expect(JSON.parse(await readFile(registryPath, 'utf8')).settings.minecraftRoots).toEqual([minecraftRoot])

    const unrelated = join(root, 'unrelated')
    await mkdir(unrelated)
    await expect(controller.addMinecraftRoot(unrelated)).rejects.toThrow('MINECRAFT_ROOT_NOT_RECOGNIZED')
  })

  it('moves a stopped server to trash before removing it from the registry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'controller-delete-'))
    const trashed: string[] = []
    const controller = new AppController(
      new RegistryService(join(root, 'registry.json')),
      new PackCatalogService([]),
      new BackupService(join(root, 'backups')),
      undefined,
      undefined,
      { trashItem: async (path) => { trashed.push(path) } }
    )
    await controller.initialize()
    const server = await controller.addServer({ rootPath: await createBdsFixture(root), name: 'Disposable', host: '' })

    await controller.deleteServer(server.id)

    expect(trashed).toEqual([server.rootPath])
    expect(await controller.listServers()).toEqual([])
  })
})
