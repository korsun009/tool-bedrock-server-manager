import { cp, mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { BackupService } from '../../src/main/services/backup-service'
import type { ServerProfile } from '../../src/shared/schemas'

describe('BackupService', () => {
  it('never lists an interrupted temporary backup as complete', async () => {
    const root = await mkdtemp(join(tmpdir(), 'backup-interrupted-'))
    const serverRoot = join(root, 'server')
    const backupRoot = join(root, 'backups')
    const server: ServerProfile = {
      id: '11111111-1111-4111-8111-111111111111', name: 'Test server', rootPath: serverRoot,
      executablePath: join(serverRoot, 'bedrock_server.exe'), levelName: 'world', port: 19132,
      portV6: 19133, host: '', color: '#52a535'
    }
    await mkdir(join(backupRoot, server.id, '.tmp-interrupted'), { recursive: true })
    await writeFile(join(backupRoot, server.id, '.tmp-interrupted', 'partial.dat'), 'partial')

    expect(await new BackupService(backupRoot).list(server)).toEqual([])
  })

  it('does not expose or retain a partial backup when copying the world fails', async () => {
    const root = await mkdtemp(join(tmpdir(), 'backup-failure-'))
    const serverRoot = join(root, 'server')
    const backupRoot = join(root, 'backups')
    await mkdir(serverRoot)
    await writeFile(join(serverRoot, 'server.properties'), 'level-name=missing-world\n', 'utf8')
    const server: ServerProfile = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Test server',
      rootPath: serverRoot,
      executablePath: join(serverRoot, 'bedrock_server.exe'),
      levelName: 'missing-world',
      port: 19132,
      portV6: 19133,
      host: '',
      color: '#52a535'
    }
    const service = new BackupService(backupRoot)

    await expect(service.create(server)).rejects.toThrow()

    expect(await service.list(server)).toEqual([])
    expect(await readdir(join(backupRoot, server.id)).catch(() => [])).toEqual([])
  })

  it('rolls back when a present metadata file fails for a reason other than ENOENT', async () => {
    const root = await mkdtemp(join(tmpdir(), 'backup-metadata-failure-'))
    const serverRoot = join(root, 'server')
    const backupRoot = join(root, 'backups')
    await mkdir(join(serverRoot, 'worlds', 'world'), { recursive: true })
    await writeFile(join(serverRoot, 'worlds', 'world', 'level.dat'), 'world')
    await writeFile(join(serverRoot, 'server.properties'), 'level-name=world\n')
    await writeFile(join(serverRoot, 'allowlist.json'), '[]')
    const server: ServerProfile = {
      id: '11111111-1111-4111-8111-111111111111', name: 'Test server', rootPath: serverRoot,
      executablePath: join(serverRoot, 'bedrock_server.exe'), levelName: 'world', port: 19132,
      portV6: 19133, host: '', color: '#52a535'
    }
    const copy: typeof cp = async (source, destination, options) => {
      if (String(source).endsWith('allowlist.json')) throw Object.assign(new Error('access denied'), { code: 'EACCES' })
      return cp(source, destination, options)
    }
    const service = new BackupService(backupRoot, copy)

    await expect(service.create(server)).rejects.toThrow('access denied')
    expect(await service.list(server)).toEqual([])
    expect(await readdir(join(backupRoot, server.id))).toEqual([])
  })
})
