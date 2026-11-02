import type { PackInfo, PackModuleDependency, PackReference } from '../../shared/schemas'

export type PackDependencyClosure = {
  packs: PackInfo[]
  missing: PackReference[]
  moduleDependencies: PackModuleDependency[]
}

function sameVersion(left: [number, number, number], right: [number, number, number]): boolean {
  return left[0] === right[0] && left[1] === right[1] && left[2] === right[2]
}

function referenceKey(reference: PackReference): string {
  return `${reference.uuid}@${reference.version?.join('.') ?? '*'}`
}

function moduleKey(dependency: PackModuleDependency): string {
  return `${dependency.moduleName}@${Array.isArray(dependency.version) ? dependency.version.join('.') : dependency.version ?? '*'}`
}

function findDependency(packs: PackInfo[], requester: PackInfo, reference: PackReference): PackInfo | undefined {
  return packs
    .filter((candidate) => candidate.id === reference.uuid && (!reference.version || sameVersion(candidate.version, reference.version)))
    .sort((left, right) => {
      const leftRank = left.source === requester.source ? 0 : left.source === 'server' ? 1 : 2
      const rightRank = right.source === requester.source ? 0 : right.source === 'server' ? 1 : 2
      if (leftRank !== rightRank) return leftRank - rightRank
      if (!reference.version) {
        for (let index = 0; index < 3; index += 1) {
          const leftPart = left.version[index] ?? 0
          const rightPart = right.version[index] ?? 0
          if (leftPart !== rightPart) return rightPart - leftPart
        }
      }
      return left.variantId.localeCompare(right.variantId)
    })[0]
}

export function resolvePackDependencyClosure(packs: PackInfo[], selectedVariantIds: string[]): PackDependencyClosure {
  const byVariant = new Map(packs.map((pack) => [pack.variantId, pack]))
  const queue = selectedVariantIds.map((variantId) => {
    const pack = byVariant.get(variantId)
    if (!pack) throw new Error(`PACK_VARIANT_NOT_FOUND:${variantId}`)
    return pack
  })
  const resolved: PackInfo[] = []
  const seenVariants = new Set<string>()
  const missing = new Map<string, PackReference>()
  const modules = new Map<string, PackModuleDependency>()

  while (queue.length > 0) {
    const pack = queue.shift()!
    if (seenVariants.has(pack.variantId)) continue
    seenVariants.add(pack.variantId)
    resolved.push(pack)
    for (const moduleDependency of pack.moduleDependencies) modules.set(moduleKey(moduleDependency), moduleDependency)
    for (const reference of pack.packDependencies) {
      const dependency = findDependency(packs, pack, reference)
      if (dependency) queue.push(dependency)
      else missing.set(referenceKey(reference), reference)
    }
  }

  return { packs: resolved, missing: [...missing.values()], moduleDependencies: [...modules.values()] }
}
