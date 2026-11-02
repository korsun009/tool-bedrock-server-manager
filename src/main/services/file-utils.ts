import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(path, 'utf8')) as T } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback; throw error }
}

export async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.tmp-${process.pid}-${Date.now()}`
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temporary, path)
}

async function assertFileSize(path: string, maximumBytes: number): Promise<void> {
  const size = (await stat(path)).size
  if (size > maximumBytes) throw new Error(`FILE_TOO_LARGE:${size}:${maximumBytes}`)
}

export async function readTextFileLimited(path: string, maximumBytes: number): Promise<string> {
  await assertFileSize(path, maximumBytes)
  return readFile(path, 'utf8')
}

export async function readBufferLimited(path: string, maximumBytes: number): Promise<Buffer> {
  await assertFileSize(path, maximumBytes)
  return readFile(path)
}

export function parseJsonWithComments<T = unknown>(source: string): T {
  const input = source.replace(/^\uFEFF/, '')
  let withoutComments = ''
  let inString = false
  let escaped = false
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index]
    const next = input[index + 1]
    if (inString) {
      withoutComments += character
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') inString = false
      continue
    }
    if (character === '"') { inString = true; withoutComments += character; continue }
    if (character === '/' && next === '/') {
      index += 1
      while (index + 1 < input.length && input[index + 1] !== '\n' && input[index + 1] !== '\r') index += 1
      continue
    }
    if (character === '/' && next === '*') {
      index += 1
      while (index + 1 < input.length && !(input[index] === '*' && input[index + 1] === '/')) {
        if (input[index] === '\n' || input[index] === '\r') withoutComments += input[index]
        index += 1
      }
      index += 1
      continue
    }
    withoutComments += character
  }

  let normalized = ''
  inString = false
  escaped = false
  for (let index = 0; index < withoutComments.length; index += 1) {
    const character = withoutComments[index]
    if (inString) {
      normalized += character
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') inString = false
      continue
    }
    if (character === '"') { inString = true; normalized += character; continue }
    if (character === ',') {
      let lookahead = index + 1
      while (/\s/.test(withoutComments[lookahead] ?? '')) lookahead += 1
      if (withoutComments[lookahead] === '}' || withoutComments[lookahead] === ']') continue
    }
    normalized += character
  }
  return JSON.parse(normalized) as T
}

export function safeName(value: string): string { return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').slice(0, 70) || 'pack' }
