import AdmZip from 'adm-zip'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { extractPackArchive } from '../../src/main/services/archive-service'
import { discoverPackFolders, scanPackFolder } from '../../src/main/services/pack-scanner'

function archiveWithRawName(entryName: string): Buffer {
  const placeholder = 'x'.repeat(Buffer.byteLength(entryName))
  const zip = new AdmZip()
  zip.addFile(placeholder, Buffer.from('unsafe'))
  const buffer = zip.toBuffer()
  const from = Buffer.from(placeholder)
  const to = Buffer.from(entryName)
  let cursor = 0
  let replacements = 0
  while ((cursor = buffer.indexOf(from, cursor)) >= 0) {
    to.copy(buffer, cursor)
    cursor += from.length
    replacements += 1
  }
  expect(replacements).toBe(2)
  return buffer
}

const resourceManifest = {
  format_version: 2,
  header: { name: 'Nested resources', uuid: 'c3994f22-e5c3-4f32-bdaf-1518b8eb22dc', version: [1, 0, 0] },
  modules: [{ type: 'resources', uuid: '7611820d-4c09-4a8a-8021-0d33b8207241', version: [1, 0, 0] }]
}
const behaviorManifest = {
  format_version: 2,
  header: { name: 'Nested behavior', uuid: 'f7a38d85-9931-43b7-bde8-6d6f2bbdc643', version: [1, 0, 0] },
  modules: [{ type: 'script', uuid: '1748b47c-2673-4961-81e2-53e1a6e96ed1', version: [1, 0, 0] }],
  dependencies: [{ uuid: resourceManifest.header.uuid, version: resourceManifest.header.version }]
}

describe('secure pack archive extraction', () => {
  it.each([
    'C:/evil.txt',
    'C:\\evil.txt',
    '\\\\server\\share\\evil.txt',
    '/absolute.txt',
    '\\\\?\\C:\\evil.txt',
    'file:ads',
    'CON.txt',
    'aux.json',
    '../escape.txt'
  ])('rejects unsafe Windows path %s', async (entryName) => {
    const root = await mkdtemp(join(tmpdir(), 'unsafe-archive-'))
    const archive = join(root, 'unsafe.mcpack')
    await writeFile(archive, archiveWithRawName(entryName))

    await expect(extractPackArchive(archive)).rejects.toThrow('ARCHIVE_UNSAFE_PATH')
    await rm(root, { recursive: true, force: true })
  })

  it.each([
    ['Pack/file.txt', 'pack/FILE.TXT'],
    ['folder/foo', 'folder/foo.'],
    ['folder/bar', 'folder/bar ']
  ])('rejects Windows-normalized collisions between %s and %s', async (first, second) => {
    const root = await mkdtemp(join(tmpdir(), 'collision-archive-'))
    const archive = join(root, 'collision.mcpack')
    const zip = new AdmZip()
    zip.addFile(first, Buffer.from('first'))
    zip.addFile(second, Buffer.from('second'))
    zip.writeZip(archive)

    await expect(extractPackArchive(archive)).rejects.toThrow('ARCHIVE_PATH_COLLISION')
    await rm(root, { recursive: true, force: true })
  })

  it('recursively extracts mcpack files contained in an mcaddon bundle', async () => {
    const root = await mkdtemp(join(tmpdir(), 'nested-addon-'))
    const archive = join(root, 'bundle.mcaddon')
    const resources = new AdmZip()
    resources.addFile('manifest.json', Buffer.from(JSON.stringify(resourceManifest)))
    const behavior = new AdmZip()
    behavior.addFile('wrapped/manifest.json', Buffer.from(JSON.stringify(behaviorManifest)))
    const outer = new AdmZip()
    outer.addFile('Nested resources.mcpack', resources.toBuffer())
    outer.addFile('Nested behavior.mcpack', behavior.toBuffer())
    outer.writeZip(archive)

    const destination = await extractPackArchive(archive)
    const discovered = await discoverPackFolders(destination, { maxDepth: 4 })
    const packs = await Promise.all(discovered.roots.map((packRoot) => scanPackFolder(packRoot, 'archive')))

    expect(packs.map((pack) => pack.kind).sort()).toEqual(['behavior', 'resource'])
    expect(packs.find((pack) => pack.kind === 'behavior')?.packDependencies).toEqual([
      { uuid: resourceManifest.header.uuid, version: resourceManifest.header.version }
    ])
    await Promise.all([rm(destination, { recursive: true, force: true }), rm(root, { recursive: true, force: true })])
  })
})
