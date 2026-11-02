import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'

export type KnownPlayer = {
  name: string
  xuid: string
  firstSeen: string
  lastSeen: string
}

const playerSchema = z.object({
  name: z.string().trim().min(1).max(64),
  xuid: z.string().regex(/^[0-9]+$/),
  firstSeen: z.string().datetime(),
  lastSeen: z.string().datetime()
})

const storeSchema = z.object({
  version: z.literal(1),
  servers: z.record(z.string(), z.array(playerSchema)).default({})
})

type Store = z.infer<typeof storeSchema>

export class KnownPlayerService {
  constructor(
    private readonly filePath: string,
    private readonly now: () => Date = () => new Date()
  ) {}

  private async load(): Promise<Store> {
    try {
      return storeSchema.parse(JSON.parse(await readFile(this.filePath, 'utf8')))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, servers: {} }
      throw error
    }
  }

  private async save(store: Store): Promise<void> {
    const valid = storeSchema.parse(store)
    await mkdir(dirname(this.filePath), { recursive: true })
    const temporary = `${this.filePath}.tmp-${process.pid}-${Date.now()}`
    await writeFile(temporary, `${JSON.stringify(valid, null, 2)}\n`, 'utf8')
    await rename(temporary, this.filePath)
  }

  async list(serverId: string): Promise<KnownPlayer[]> {
    const store = await this.load()
    return [...(store.servers[serverId] ?? [])].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))
  }

  async observe(serverId: string, value: { name: string; xuid: string }): Promise<void> {
    const store = await this.load()
    const now = this.now().toISOString()
    const players = store.servers[serverId] ?? []
    const index = players.findIndex((player) => player.xuid === value.xuid || player.name.localeCompare(value.name, undefined, { sensitivity: 'accent' }) === 0)
    const existing = index >= 0 ? players[index] : undefined
    if (existing) players[index] = { ...existing, name: value.name.trim(), xuid: value.xuid, lastSeen: now }
    else players.push({ name: value.name.trim(), xuid: value.xuid, firstSeen: now, lastSeen: now })
    store.servers[serverId] = players
    await this.save(store)
  }
}
