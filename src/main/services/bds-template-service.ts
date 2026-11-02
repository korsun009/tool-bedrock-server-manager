import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { parseProperties, serializeProperties } from './server-discovery'

type CreateServerOptions = {
  name: string
  levelName: string
  port: number
  portV6: number
}

const runtimePackName = /^(?:vanilla(?:_|$)|chemistry(?:_|$)|editor$|experimental_|server_)/i

function canCopy(sourceRoot: string, source: string): boolean {
  const normalized = relative(sourceRoot, source).split(sep).filter(Boolean)
  if (normalized.length === 0) return true
  const first = normalized[0]
  if (!first) return true
  const top = first.toLowerCase()
  if (top === 'worlds' || top === 'backups' || top === 'logs') return false
  if (/^(?:allowlist|permissions)\.json$/i.test(first) || /\.log$/i.test(first)) return false
  const packFolder = normalized[1]
  if ((top === 'resource_packs' || top === 'behavior_packs') && packFolder) return runtimePackName.test(packFolder)
  return true
}

export class BdsTemplateService {
  async create(sourceRoot: string, destination: string, options: CreateServerOptions): Promise<void> {
    try {
      await access(destination)
      throw new Error('DESTINATION_ALREADY_EXISTS')
    } catch (error) {
      if ((error as Error).message === 'DESTINATION_ALREADY_EXISTS') throw error
    }

    await access(join(sourceRoot, 'bedrock_server.exe'))
    await access(join(sourceRoot, 'server.properties'))
    await mkdir(dirname(destination), { recursive: true })
    try {
      await cp(sourceRoot, destination, {
        recursive: true,
        force: false,
        errorOnExist: true,
        filter: (source) => canCopy(sourceRoot, source)
      })
      const propertiesPath = join(destination, 'server.properties')
      const original = await readFile(propertiesPath, 'utf8')
      const properties = parseProperties(original)
      properties.set('server-name', options.name)
      properties.set('level-name', options.levelName)
      properties.set('server-port', String(options.port))
      properties.set('server-portv6', String(options.portV6))
      properties.set('enable-lan-visibility', 'false')
      await writeFile(propertiesPath, serializeProperties(original, properties), 'utf8')
      await mkdir(join(destination, 'worlds', options.levelName), { recursive: true })
      await writeFile(join(destination, 'allowlist.json'), '[]\n', 'utf8')
      await writeFile(join(destination, 'permissions.json'), '[]\n', 'utf8')
    } catch (error) {
      await rm(destination, { recursive: true, force: true })
      throw error
    }
  }
}
