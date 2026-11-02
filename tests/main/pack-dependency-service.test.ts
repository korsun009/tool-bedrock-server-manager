import { describe, expect, it } from 'vitest'
import { resolvePackDependencyClosure } from '../../src/main/services/pack-dependency-service'
import type { PackInfo, PackReference } from '../../src/shared/schemas'

function pack(overrides: Partial<PackInfo> & Pick<PackInfo, 'id' | 'variantId' | 'kind'>): PackInfo {
  return {
    familyId: `${overrides.kind}:${overrides.id}`,
    name: overrides.variantId,
    description: '',
    version: [1, 0, 0],
    category: overrides.kind === 'resource' ? 'resource' : 'addon',
    scope: 'shared',
    rootPath: `C:\\packs\\${overrides.variantId}`,
    source: 'server',
    dependencies: [],
    packDependencies: [],
    moduleDependencies: [],
    ...overrides
  }
}

describe('pack dependency closure', () => {
  it('resolves a cyclic resource/behavior pair exactly once', () => {
    const resourceId = 'bd9c1166-2801-4228-b3ac-c80a3232ca69'
    const behaviorId = '434468a2-adc3-47ac-9bf6-949441b09a6f'
    const resource = pack({
      id: resourceId, variantId: 'rp', kind: 'resource',
      dependencies: [behaviorId], packDependencies: [{ uuid: behaviorId, version: [1, 0, 0] }]
    })
    const behavior = pack({
      id: behaviorId, variantId: 'bp', kind: 'behavior',
      dependencies: [resourceId], packDependencies: [{ uuid: resourceId, version: [1, 0, 0] }]
    })

    const result = resolvePackDependencyClosure([resource, behavior], ['bp'])

    expect(result.packs.map((candidate) => candidate.variantId)).toEqual(['bp', 'rp'])
    expect(result.missing).toEqual([])
  })

  it('reports Script API modules separately rather than as missing packs', () => {
    const script = pack({
      id: '83c8c307-984a-4e98-867c-a825b6fed4c0', variantId: 'script', kind: 'behavior',
      moduleDependencies: [{ moduleName: '@minecraft/server', version: '2.9.0' }]
    })

    const result = resolvePackDependencyClosure([script], ['script'])

    expect(result.missing).toEqual([])
    expect(result.moduleDependencies).toEqual([{ moduleName: '@minecraft/server', version: '2.9.0' }])
  })

  it('requires an exact dependency version even when another version exists', () => {
    const dependencyId = '09ce7c0a-f0ed-4b6b-af29-3aa83c02420f'
    const required: PackReference = { uuid: dependencyId, version: [2, 0, 0] }
    const root = pack({
      id: '160a35d3-5de0-412d-a202-001ebf4a7964', variantId: 'root', kind: 'behavior',
      dependencies: [dependencyId], packDependencies: [required]
    })
    const oldDependency = pack({ id: dependencyId, variantId: 'old-rp', kind: 'resource', version: [1, 0, 0] })

    const result = resolvePackDependencyClosure([root, oldDependency], ['root'])

    expect(result.packs.map((candidate) => candidate.variantId)).toEqual(['root'])
    expect(result.missing).toEqual([required])
  })
})
