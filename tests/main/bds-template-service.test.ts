import { access, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { BdsTemplateService } from '../../src/main/services/bds-template-service'

describe('BdsTemplateService', () => {
  it('creates a clean server from runtime files without worlds or custom packs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bds-template-'))
    const source = join(root, 'source')
    const destination = join(root, 'servers', 'new-server')
    await mkdir(join(source, 'resource_packs', 'vanilla_1.26.40'), { recursive: true })
    await mkdir(join(source, 'resource_packs', 'codex_custom'), { recursive: true })
    await mkdir(join(source, 'behavior_packs', 'server_library'), { recursive: true })
    await mkdir(join(source, 'behavior_packs', 'third_party'), { recursive: true })
    await mkdir(join(source, 'worlds', 'old-world'), { recursive: true })
    await writeFile(join(source, 'bedrock_server.exe'), 'binary')
    await writeFile(join(source, 'server.properties'), 'server-name=Old\nlevel-name=old-world\nserver-port=19132\nserver-portv6=19133\n')
    await writeFile(join(source, 'allowlist.json'), '[{"name":"Old"}]')
    await writeFile(join(source, 'resource_packs', 'vanilla_1.26.40', 'manifest.json'), '{}')
    await writeFile(join(source, 'resource_packs', 'codex_custom', 'manifest.json'), '{}')
    await writeFile(join(source, 'behavior_packs', 'server_library', 'manifest.json'), '{}')
    await writeFile(join(source, 'behavior_packs', 'third_party', 'manifest.json'), '{}')

    const service = new BdsTemplateService()
    await service.create(source, destination, { name: 'Новый сервер', levelName: 'world-19140', port: 19140, portV6: 19141 })

    expect(await readFile(join(destination, 'bedrock_server.exe'), 'utf8')).toBe('binary')
    expect(await readFile(join(destination, 'allowlist.json'), 'utf8')).toBe('[]\n')
    const properties = await readFile(join(destination, 'server.properties'), 'utf8')
    expect(properties).toContain('server-name=Новый сервер')
    expect(properties).toContain('level-name=world-19140')
    expect(properties).toContain('server-port=19140')
    await expect(access(join(destination, 'resource_packs', 'vanilla_1.26.40', 'manifest.json'))).resolves.toBeUndefined()
    await expect(access(join(destination, 'behavior_packs', 'server_library', 'manifest.json'))).resolves.toBeUndefined()
    await expect(access(join(destination, 'resource_packs', 'codex_custom'))).rejects.toThrow()
    await expect(access(join(destination, 'behavior_packs', 'third_party'))).rejects.toThrow()
    await expect(access(join(destination, 'worlds', 'old-world'))).rejects.toThrow()
  })

  it('refuses to overwrite an existing destination', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bds-template-existing-'))
    const source = join(root, 'source')
    const destination = join(root, 'destination')
    await mkdir(source)
    await mkdir(destination)
    await writeFile(join(source, 'bedrock_server.exe'), '')
    await writeFile(join(source, 'server.properties'), 'level-name=world\n')
    await expect(new BdsTemplateService().create(source, destination, { name: 'X', levelName: 'world', port: 19132, portV6: 19133 })).rejects.toThrow('DESTINATION_ALREADY_EXISTS')
  })
})
