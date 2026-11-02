import { readFile, rename, rm, writeFile } from 'node:fs/promises'

export type WorldPackEntry = {
  pack_id: string
  version: [number, number, number]
  subpack?: string
  [key: string]: unknown
}

function entryKey(entry: Pick<WorldPackEntry, 'pack_id' | 'version'>): string {
  return `${entry.pack_id}@${entry.version.join('.')}`
}

async function atomicWrite(filePath: string, original: string, next: WorldPackEntry[]): Promise<{ backupPath: string }> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupPath = `${filePath}.backup-${stamp}`
  const temporary = `${filePath}.tmp-${process.pid}-${Date.now()}`
  await writeFile(backupPath, original, 'utf8')
  try {
    await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
    await rename(temporary, filePath)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    throw error
  }
  return { backupPath }
}

export async function updateWorldPackList(filePath: string, entry: WorldPackEntry, enabled: boolean): Promise<{ backupPath: string }> {
  const original = await readFile(filePath, 'utf8').catch(() => '[]\n')
  const parsed = JSON.parse(original) as WorldPackEntry[]
  const existingIndex = parsed.findIndex((candidate) => candidate.pack_id === entry.pack_id)
  const next = parsed.filter((candidate, index) => candidate.pack_id !== entry.pack_id || index === existingIndex)
  if (enabled) {
    const existing = existingIndex >= 0 ? next[existingIndex] : undefined
    if (existing) next[existingIndex] = { ...existing, version: entry.version }
    else next.push({ ...entry })
  } else if (existingIndex >= 0) {
    next.splice(existingIndex, 1)
  }
  return atomicWrite(filePath, original, next)
}

export async function reorderWorldPackList(
  filePath: string,
  orderedEntries: Array<Pick<WorldPackEntry, 'pack_id' | 'version'>>
): Promise<{ backupPath: string }> {
  const original = await readFile(filePath, 'utf8')
  const parsed = JSON.parse(original) as WorldPackEntry[]
  const existingByKey = new Map(parsed.map((entry) => [entryKey(entry), entry]))
  const requestedKeys = orderedEntries.map(entryKey)
  const existingKeys = parsed.map(entryKey)
  const exactSet = existingByKey.size === parsed.length
    && new Set(requestedKeys).size === requestedKeys.length
    && requestedKeys.length === existingKeys.length
    && requestedKeys.every((key) => existingByKey.has(key))
  if (!exactSet) throw new Error('WORLD_PACK_ORDER_MISMATCH')
  return atomicWrite(filePath, original, requestedKeys.map((key) => existingByKey.get(key)!))
}
