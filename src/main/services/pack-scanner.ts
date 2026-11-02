import { readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { packManifestSchema, type PackInfo, type PackScanDiagnostic, type PackScope } from '../../shared/schemas'
import { parseJsonWithComments, readBufferLimited, readTextFileLimited } from './file-utils'

const MAX_MANIFEST_SIZE = 2 * 1024 * 1024
const MAX_ICON_SIZE = 4 * 1024 * 1024

export type PackDiscoveryResult = { roots: string[]; diagnostics: PackScanDiagnostic[] }

export async function discoverPackFolders(rootPath: string, options: { maxDepth?: number } = {}): Promise<PackDiscoveryResult> {
  const root = resolve(rootPath)
  const maxDepth = options.maxDepth ?? 4
  const roots: string[] = []
  const diagnostics: PackScanDiagnostic[] = []

  const visit = async (directory: string, depth: number): Promise<void> => {
    let rawManifest: string | undefined
    try {
      rawManifest = await readTextFileLimited(join(directory, 'manifest.json'), MAX_MANIFEST_SIZE)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        diagnostics.push({ code: 'unreadable-root', path: directory, message: (error as Error).message })
        return
      }
    }
    if (rawManifest !== undefined) {
      try {
        packManifestSchema.parse(parseJsonWithComments(rawManifest))
        roots.push(directory)
      } catch (error) {
        diagnostics.push({ code: 'invalid-manifest', path: directory, message: (error as Error).message })
      }
      return
    }

    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch (error) {
      diagnostics.push({ code: 'unreadable-root', path: directory, message: (error as Error).message })
      return
    }
    const directories = entries.filter((entry) => entry.isDirectory() || entry.isSymbolicLink()).sort((left, right) => left.name.localeCompare(right.name))
    if (depth >= maxDepth) {
      if (directories.length > 0) diagnostics.push({ code: 'depth-limit', path: directory, message: `Maximum discovery depth ${maxDepth} reached` })
      return
    }
    for (const entry of directories) {
      const child = join(directory, entry.name)
      if (entry.isSymbolicLink()) {
        diagnostics.push({ code: 'symlink-skipped', path: child, message: 'Symbolic links and junctions are not scanned' })
        continue
      }
      await visit(child, depth + 1)
    }
  }

  await visit(root, 0)
  return { roots, diagnostics }
}

export async function scanPackFolder(rootPath: string, source: PackInfo['source'], scope: PackScope = 'shared'): Promise<PackInfo> {
  const root = resolve(rootPath)
  const manifest = packManifestSchema.parse(parseJsonWithComments(await readTextFileLimited(join(root, 'manifest.json'), MAX_MANIFEST_SIZE)))
  const moduleTypes = manifest.modules.map((module) => module.type)
  const kind = moduleTypes.includes('resources') ? 'resource' : 'behavior'
  let iconDataUrl: string | undefined
  try {
    const icon = await readBufferLimited(join(root, 'pack_icon.png'), MAX_ICON_SIZE)
    iconDataUrl = `data:image/png;base64,${icon.toString('base64')}`
  } catch { /* optional */ }
  const packDependencies = manifest.dependencies.flatMap((dependency) => 'uuid' in dependency
    ? [{ uuid: dependency.uuid, version: dependency.version }]
    : [])
  const moduleDependencies = manifest.dependencies.flatMap((dependency) => 'module_name' in dependency
    ? [{ moduleName: dependency.module_name, version: dependency.version }]
    : [])
  const versionKey = manifest.header.version.join('.')
  const pathKey = createHash('sha256').update(root.toLocaleLowerCase('en-US')).digest('hex').slice(0, 12)
  return {
    id: manifest.header.uuid,
    variantId: `${manifest.header.uuid}@${versionKey}:${pathKey}`,
    familyId: `${kind}:${manifest.header.uuid}`,
    name: manifest.header.name,
    description: manifest.header.description,
    version: manifest.header.version,
    kind,
    category: iconDataUrl ? (kind === 'resource' ? 'resource' : 'addon') : 'technical',
    scope,
    rootPath: root,
    source,
    iconDataUrl,
    dependencies: packDependencies.map((dependency) => dependency.uuid),
    packDependencies,
    moduleDependencies
  }
}
