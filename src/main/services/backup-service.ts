import { cp, mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { BackupInfo } from '../../shared/api'
import type { ServerProfile } from '../../shared/schemas'

async function directorySize(path: string): Promise<number> {
  let size = 0
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const child = join(path, entry.name)
    size += entry.isDirectory() ? await directorySize(child) : (await stat(child)).size
  }
  return size
}

export class BackupService {
  constructor(private readonly backupRoot: string, private readonly copy: typeof cp = cp) {}
  private serverRoot(server: ServerProfile): string { return join(this.backupRoot, server.id) }
  async create(server: ServerProfile): Promise<BackupInfo> {
    const createdAt = new Date().toISOString()
    const id = `${createdAt.replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`
    const root = this.serverRoot(server)
    const path = join(root, id)
    const temporary = join(root, `.tmp-${id}`)
    await mkdir(root, { recursive: true })
    await mkdir(temporary)
    try {
      await this.copy(join(server.rootPath, 'worlds', server.levelName), join(temporary, 'world'), { recursive: true })
      for (const name of ['server.properties', 'allowlist.json', 'permissions.json']) {
        try {
          await this.copy(join(server.rootPath, name), join(temporary, name))
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
      }
      const sizeBytes = await directorySize(temporary)
      await rename(temporary, path)
      return { id, createdAt, path, sizeBytes }
    } catch (error) {
      await rm(temporary, { recursive: true, force: true })
      throw error
    }
  }
  async list(server: ServerProfile): Promise<BackupInfo[]> {
    const root = this.serverRoot(server)
    const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
    const output: BackupInfo[] = []
    for (const entry of entries) if (entry.isDirectory() && !entry.name.startsWith('.tmp-')) {
      const path = join(root, entry.name)
      const createdAt = entry.name.slice(0, 24).replace(/-(\d\d)-(\d\d)-(\d\d)-(\d\d)-(\d\d)$/, ':$1:$2.$3')
      output.push({ id: entry.name, path, createdAt: Number.isNaN(Date.parse(createdAt)) ? (await stat(path)).birthtime.toISOString() : createdAt, sizeBytes: await directorySize(path) })
    }
    return output.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
}
