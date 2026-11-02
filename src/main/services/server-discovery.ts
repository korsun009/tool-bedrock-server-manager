import { access, readFile, readdir } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'

export function parseProperties(input: string): Map<string, string> {
  const values = new Map<string, string>()
  for (const line of input.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const separator = line.indexOf('=')
    if (separator <= 0) continue
    values.set(line.slice(0, separator).trim(), line.slice(separator + 1).trim())
  }
  return values
}

export function serializeProperties(original: string, values: Map<string, string>): string {
  const seen = new Set<string>()
  const lines = original.split(/\r?\n/).map((line) => {
    const separator = line.indexOf('=')
    if (separator <= 0 || line.trimStart().startsWith('#')) return line
    const key = line.slice(0, separator).trim()
    if (!values.has(key)) return line
    seen.add(key)
    return `${key}=${values.get(key)}`
  })
  for (const [key, value] of values) if (!seen.has(key)) lines.push(`${key}=${value}`)
  return `${lines.filter((line, index) => !(index === lines.length - 1 && line === '')).join('\n')}\n`
}

export async function detectServer(rootPath: string): Promise<{ rootPath: string; executablePath: string; levelName: string; port: number; portV6: number; properties: Map<string, string> }> {
  const root = resolve(rootPath)
  const executablePath = join(root, 'bedrock_server.exe')
  const propertiesPath = join(root, 'server.properties')
  await Promise.all([access(executablePath), access(propertiesPath)])
  const properties = parseProperties(await readFile(propertiesPath, 'utf8'))
  const levelName = properties.get('level-name') || 'Bedrock level'
  if (levelName === '.' || levelName === '..' || basename(levelName) !== levelName || /[<>:"/\\|?*\u0000-\u001f]/.test(levelName)) throw new Error('INVALID_LEVEL_NAME')
  const port = Number(properties.get('server-port') || 19132)
  const portV6 = Number(properties.get('server-portv6') || 19133)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('INVALID_SERVER_PORT')
  if (!Number.isInteger(portV6) || portV6 < 1 || portV6 > 65535) throw new Error('INVALID_SERVER_PORT_V6')
  await access(join(root, 'worlds', levelName))
  return { rootPath: root, executablePath, levelName, port, portV6, properties }
}

export async function discoverServerRoots(parentPath: string): Promise<string[]> {
  const parent = resolve(parentPath)
  const entries = await readdir(parent, { withFileTypes: true }).catch(() => [])
  const result: string[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const candidate = join(parent, entry.name)
    try { await detectServer(candidate); result.push(candidate) } catch { /* not a BDS root */ }
  }
  return result
}
