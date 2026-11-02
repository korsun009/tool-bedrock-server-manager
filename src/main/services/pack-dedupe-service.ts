import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { PackInfo } from '../../shared/schemas'

function logicalPackKey(pack: PackInfo): string {
  return `${pack.kind}:${pack.id}@${pack.version.join('.')}`
}

async function hashDirectory(rootPath: string): Promise<string> {
  const hash = createHash('sha256')
  const walk = async (directory: string): Promise<void> => {
    const entries = (await readdir(directory, { withFileTypes: true }))
      .sort((left, right) => left.name.localeCompare(right.name, 'en-US'))
    for (const entry of entries) {
      const path = join(directory, entry.name)
      const logicalPath = relative(rootPath, path).replace(/\\/g, '/')
      if (entry.isDirectory()) {
        hash.update(`directory\0${logicalPath}\0`)
        await walk(path)
      } else if (entry.isFile()) {
        hash.update(`file\0${logicalPath}\0`)
        for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer)
        hash.update('\0')
      } else {
        throw new Error('PACK_UNSUPPORTED_FILE_TYPE')
      }
    }
  }
  await walk(rootPath)
  return hash.digest('hex')
}

export async function dedupeArchivePackVariants(packs: PackInfo[]): Promise<PackInfo[]> {
  const selected = new Map<string, { pack: PackInfo; digest: string }>()
  for (const pack of packs) {
    const key = logicalPackKey(pack)
    const digest = await hashDirectory(pack.rootPath)
    const current = selected.get(key)
    if (!current) {
      selected.set(key, { pack, digest })
      continue
    }
    if (current.digest !== digest) throw new Error(`PACK_DUPLICATE_CONFLICT:${key}`)
  }
  return [...selected.values()].map(({ pack }) => pack)
}
