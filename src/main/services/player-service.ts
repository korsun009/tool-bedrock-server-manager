import { join } from 'node:path'
import { z } from 'zod'
import type { PlayersFile } from '../../shared/api'
import type { ServerProfile } from '../../shared/schemas'
import { readJson, writeJsonAtomic } from './file-utils'

const playersSchema = z.object({
  allowlist: z.array(z.object({ name: z.string().trim().min(1).max(64), xuid: z.string().optional(), ignoresPlayerLimit: z.boolean().optional() })),
  permissions: z.array(z.object({ xuid: z.string().min(1), permission: z.enum(['visitor', 'member', 'operator']) }))
})
export class PlayerService {
  async read(server: ServerProfile): Promise<PlayersFile> { return playersSchema.parse({ allowlist: await readJson(join(server.rootPath, 'allowlist.json'), []), permissions: await readJson(join(server.rootPath, 'permissions.json'), []) }) }
  async save(server: ServerProfile, value: PlayersFile): Promise<void> {
    const valid = playersSchema.parse(value)
    const names = new Set<string>()
    const xuids = new Set<string>()
    for (const player of valid.allowlist) {
      const key = player.name.toLocaleLowerCase('en-US')
      if (names.has(key)) throw new Error('PLAYER_DUPLICATE')
      names.add(key)
    }
    for (const permission of valid.permissions) {
      if (xuids.has(permission.xuid)) throw new Error('PLAYER_PERMISSION_DUPLICATE')
      xuids.add(permission.xuid)
    }
    await writeJsonAtomic(join(server.rootPath, 'allowlist.json'), valid.allowlist)
    await writeJsonAtomic(join(server.rootPath, 'permissions.json'), valid.permissions)
  }
}
