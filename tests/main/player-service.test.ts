import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { PlayerService } from '../../src/main/services/player-service'
import type { ServerProfile } from '../../src/shared/schemas'

async function fixture(): Promise<ServerProfile> {
  const rootPath = await mkdtemp(join(tmpdir(), 'players-'))
  await writeFile(join(rootPath, 'allowlist.json'), '[]')
  await writeFile(join(rootPath, 'permissions.json'), '[]')
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Test', rootPath, executablePath: join(rootPath, 'bedrock_server.exe'),
    levelName: 'world', port: 19132, portV6: 19133, host: '', color: '#52a535'
  }
}

describe('PlayerService', () => {
  it('rejects duplicate Gamertags regardless of case', async () => {
    const server = await fixture()
    const service = new PlayerService()
    await expect(service.save(server, {
      allowlist: [{ name: 'Asta', xuid: '123' }, { name: 'asta', xuid: '123' }],
      permissions: []
    })).rejects.toThrow('PLAYER_DUPLICATE')
  })

  it('saves allowlist and roles atomically after validation', async () => {
    const server = await fixture()
    const service = new PlayerService()
    await service.save(server, {
      allowlist: [{ name: 'Asta', xuid: '123', ignoresPlayerLimit: false }],
      permissions: [{ xuid: '123', permission: 'operator' }]
    })
    expect(JSON.parse(await readFile(join(server.rootPath, 'allowlist.json'), 'utf8'))).toEqual([{ name: 'Asta', xuid: '123', ignoresPlayerLimit: false }])
    expect(JSON.parse(await readFile(join(server.rootPath, 'permissions.json'), 'utf8'))).toEqual([{ xuid: '123', permission: 'operator' }])
  })
})
