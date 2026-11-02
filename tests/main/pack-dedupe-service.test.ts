import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { dedupeArchivePackVariants } from '../../src/main/services/pack-dedupe-service'
import type { PackInfo } from '../../src/shared/schemas'

const pack = (rootPath: string): PackInfo => ({
  id: 'c3994f22-e5c3-4f32-bdaf-1518b8eb22dc',
  variantId: `resource:c3994f22-e5c3-4f32-bdaf-1518b8eb22dc@1.0.0:${rootPath}`,
  familyId: 'resource:c3994f22-e5c3-4f32-bdaf-1518b8eb22dc',
  name: 'Duplicate', description: '', version: [1, 0, 0], kind: 'resource',
  rootPath, source: 'archive', scope: 'shared', category: 'resource',
  dependencies: [], packDependencies: [], moduleDependencies: []
})

describe('archive pack deduplication', () => {
  it('keeps one copy when a nested archive contains the same logical pack twice', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pack-dedupe-'))
    const first = join(root, 'first')
    const second = join(root, 'second')
    await Promise.all([mkdir(first), mkdir(second)])
    await Promise.all([
      writeFile(join(first, 'manifest.json'), '{"same":true}'),
      writeFile(join(second, 'manifest.json'), '{"same":true}')
    ])

    await expect(dedupeArchivePackVariants([pack(first), pack(second)])).resolves.toHaveLength(1)
  })

  it('rejects conflicting content with the same kind, UUID and version', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pack-conflict-'))
    const first = join(root, 'first')
    const second = join(root, 'second')
    await Promise.all([mkdir(first), mkdir(second)])
    await Promise.all([
      writeFile(join(first, 'manifest.json'), '{"content":"first"}'),
      writeFile(join(second, 'manifest.json'), '{"content":"second"}')
    ])

    await expect(dedupeArchivePackVariants([pack(first), pack(second)])).rejects.toThrow('PACK_DUPLICATE_CONFLICT')
  })
})
