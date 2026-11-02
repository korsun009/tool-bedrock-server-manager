import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RegistryService } from '../../src/main/services/registry-service'

describe('RegistryService', () => {
  afterEach(() => vi.useRealTimers())

  it('persists the public v2 file format while keeping the legacy controller contract', async () => {
    const root = await mkdtemp(join(tmpdir(), 'registry-'))
    const path = join(root, 'registry.json')
    const service = new RegistryService(path, {
      defaultServersRoot: 'C:\\BedrockServerManager\\servers',
      defaultBackupRoot: 'C:\\BedrockServerManager\\backups'
    })
    await service.save({ version: 1, servers: [] })
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
      version: 2,
      servers: [],
      settings: {
        defaultServersRoot: 'C:\\BedrockServerManager\\servers',
        defaultBackupRoot: 'C:\\BedrockServerManager\\backups',
        minecraftRoots: []
      }
    })
    expect(await service.load()).toEqual({ version: 1, servers: [] })
  })

  it('migrates a v1 registry once and preserves the original backup', async () => {
    const root = await mkdtemp(join(tmpdir(), 'registry-v1-'))
    const path = join(root, 'registry.json')
    await writeFile(path, '{"version":1,"servers":[]}', 'utf8')
    const service = new RegistryService(path, {
      defaultServersRoot: 'D:\\Bedrock\\servers',
      defaultBackupRoot: 'D:\\Bedrock\\backups'
    })

    expect(await service.load()).toEqual({ version: 1, servers: [] })
    expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({
      version: 2,
      settings: { defaultServersRoot: 'D:\\Bedrock\\servers', defaultBackupRoot: 'D:\\Bedrock\\backups' }
    })
    const backup = (await readdir(root)).find((name) => /^registry\.json\.backup-v1-/.test(name))
    expect(backup).toBeDefined()
    expect(JSON.parse(await readFile(join(root, backup!), 'utf8'))).toEqual({ version: 1, servers: [] })
  })

  it('quarantines corrupt data and starts with a valid empty v2 registry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'registry-corrupt-'))
    const path = join(root, 'registry.json')
    await writeFile(path, '{broken', 'utf8')
    const service = new RegistryService(path)

    expect(await service.load()).toEqual({ version: 1, servers: [] })
    expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({ version: 2, servers: [] })
    expect((await readdir(root)).some((name) => /^registry\.json\.corrupt-/.test(name))).toBe(true)
  })

  it('does not quarantine a valid v1 registry when writing its migration backup fails', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-26T12:34:56.789Z'))
    const root = await mkdtemp(join(tmpdir(), 'registry-backup-failure-'))
    const path = join(root, 'registry.json')
    const source = '{"version":1,"servers":[]}'
    await writeFile(path, source, 'utf8')
    await mkdir(`${path}.backup-v1-2026-08-26T12-34-56-789Z`)

    await expect(new RegistryService(path).load()).rejects.toThrow()

    expect(await readFile(path, 'utf8')).toBe(source)
    expect((await readdir(root)).some((name) => /^registry\.json\.corrupt-/.test(name))).toBe(false)
  })

  it('does not quarantine a valid v1 registry when writing the migrated registry fails', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-26T12:34:56.789Z'))
    const root = await mkdtemp(join(tmpdir(), 'registry-write-failure-'))
    const path = join(root, 'registry.json')
    const source = '{"version":1,"servers":[]}'
    await writeFile(path, source, 'utf8')
    await mkdir(`${path}.tmp-${process.pid}-${Date.now()}`)

    await expect(new RegistryService(path).load()).rejects.toThrow()

    expect(await readFile(path, 'utf8')).toBe(source)
    expect((await readdir(root)).some((name) => /^registry\.json\.corrupt-/.test(name))).toBe(false)
  })
})
