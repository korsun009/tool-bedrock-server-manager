import AdmZip from 'adm-zip'
import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'

const MAX_FILES = 10_000
const MAX_TOTAL_SIZE = 512 * 1024 * 1024
const MAX_ENTRY_SIZE = 128 * 1024 * 1024
const MAX_NESTING = 4
const MAX_RATIO = 250
const windowsReservedName = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

type ArchiveBudget = { files: number; bytes: number }

function safeRelativePath(rawName: string): { relativePath: string; collisionKey: string } {
  if (!rawName || rawName.includes('\0') || /^[a-zA-Z]:/.test(rawName) || /^[\\/]/.test(rawName) || rawName.startsWith('\\\\?\\') || rawName.startsWith('\\\\.\\')) {
    throw new Error('ARCHIVE_UNSAFE_PATH')
  }
  const rawParts = rawName.replace(/\\/g, '/').split('/').filter((part) => part.length > 0)
  if (rawParts.length === 0) throw new Error('ARCHIVE_UNSAFE_PATH')
  const normalizedParts = rawParts.map((part) => {
    if (part === '.' || part === '..' || part.includes(':')) throw new Error('ARCHIVE_UNSAFE_PATH')
    const windowsName = part.replace(/[ .]+$/g, '')
    if (!windowsName || windowsReservedName.test(windowsName)) throw new Error('ARCHIVE_UNSAFE_PATH')
    return windowsName
  })
  return {
    relativePath: rawParts.join(sep),
    collisionKey: normalizedParts.join('\\').toLocaleLowerCase('en-US')
  }
}

function isZipBuffer(value: Buffer): boolean {
  return value.length >= 4 && value[0] === 0x50 && value[1] === 0x4b && (value[2] === 0x03 || value[2] === 0x05 || value[2] === 0x07)
}

async function extractZip(zip: AdmZip, destination: string, depth: number, budget: ArchiveBudget): Promise<void> {
  if (depth > MAX_NESTING) throw new Error('ARCHIVE_NESTING_TOO_DEEP')
  const collisionKeys = new Set<string>()
  for (const entry of zip.getEntries()) {
    budget.files += 1
    if (budget.files > MAX_FILES) throw new Error('ARCHIVE_TOO_MANY_FILES')
    const expanded = Number(entry.header.size)
    const compressed = Number(entry.header.compressedSize)
    if (!Number.isSafeInteger(expanded) || expanded < 0 || expanded > MAX_ENTRY_SIZE) throw new Error('ARCHIVE_ENTRY_TOO_LARGE')
    if (compressed > 0 && expanded / compressed > MAX_RATIO) throw new Error('ARCHIVE_COMPRESSION_RATIO')
    budget.bytes += expanded
    if (budget.bytes > MAX_TOTAL_SIZE) throw new Error('ARCHIVE_TOO_LARGE')

    const { relativePath, collisionKey } = safeRelativePath(entry.entryName)
    if (collisionKeys.has(collisionKey)) throw new Error('ARCHIVE_PATH_COLLISION')
    collisionKeys.add(collisionKey)
    const target = resolve(destination, relativePath)
    const relativeTarget = relative(destination, target)
    if (!relativeTarget || isAbsolute(relativeTarget) || relativeTarget === '..' || relativeTarget.startsWith(`..${sep}`)) throw new Error('ARCHIVE_UNSAFE_PATH')
    if (entry.isDirectory) {
      await mkdir(target, { recursive: true })
      continue
    }
    const data = entry.getData()
    if (data.length !== expanded) throw new Error('ARCHIVE_SIZE_MISMATCH')
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, data)

    const extension = extname(entry.entryName).toLocaleLowerCase('en-US')
    if (isZipBuffer(data) && ['.mcpack', '.mcaddon', '.zip'].includes(extension)) {
      const nestedDestination = `${target}.contents`
      await mkdir(nestedDestination, { recursive: true })
      await extractZip(new AdmZip(data), nestedDestination, depth + 1, budget)
    }
  }
}

export async function extractPackArchive(archivePath: string): Promise<string> {
  const archiveSize = (await stat(archivePath)).size
  if (archiveSize > MAX_TOTAL_SIZE) throw new Error('ARCHIVE_TOO_LARGE')
  const destination = await mkdtemp(join(tmpdir(), 'bedrock-pack-'))
  try {
    await extractZip(new AdmZip(archivePath), destination, 0, { files: 0, bytes: 0 })
    return destination
  } catch (error) {
    await rm(destination, { recursive: true, force: true })
    throw error
  }
}
