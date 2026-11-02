import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ServerSettings } from '../../shared/api'
import type { ServerProfile } from '../../shared/schemas'
import { parseProperties, serializeProperties } from './server-discovery'

const editable = new Set(['server-name','gamemode','difficulty','allow-cheats','max-players','online-mode','allow-list','view-distance','tick-distance','player-idle-timeout','texturepack-required','default-player-permission-level'])
export class SettingsService {
  async read(server: ServerProfile): Promise<ServerSettings> { const values = parseProperties(await readFile(join(server.rootPath, 'server.properties'), 'utf8')); return Object.fromEntries([...values].filter(([key]) => editable.has(key))) }
  async save(server: ServerProfile, changes: ServerSettings): Promise<void> {
    for (const key of Object.keys(changes)) if (!editable.has(key)) throw new Error(`SETTING_NOT_ALLOWED:${key}`)
    const path = join(server.rootPath, 'server.properties'); const original = await readFile(path, 'utf8'); const values = parseProperties(original)
    for (const [key, value] of Object.entries(changes)) values.set(key, String(value).replace(/[\r\n]/g, ''))
    await writeFile(`${path}.backup-${Date.now()}`, original, 'utf8'); await writeFile(path, serializeProperties(original, values), 'utf8')
  }
}
