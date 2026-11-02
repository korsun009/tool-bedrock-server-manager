import { readdir, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export type MinecraftRootSource = 'gdk-shared' | 'gdk-user' | 'uwp' | 'preview' | 'manual'
export type MinecraftRoot = { path: string; source: MinecraftRootSource }
export type MinecraftDiscoveryInput = {
  localAppDataRoot?: string
  roamingAppDataRoot?: string
  manualRoots?: string[]
}

async function isDirectory(path: string): Promise<boolean> {
  try { return (await stat(path)).isDirectory() } catch { return false }
}

export async function discoverMinecraftRoots(input: MinecraftDiscoveryInput): Promise<MinecraftRoot[]> {
  const candidates: MinecraftRoot[] = []
  const roaming = input.roamingAppDataRoot?.trim()
  if (roaming) {
    const usersRoot = join(roaming, 'Minecraft Bedrock', 'Users')
    candidates.push({ path: join(usersRoot, 'Shared', 'games', 'com.mojang'), source: 'gdk-shared' })
    const users = await readdir(usersRoot, { withFileTypes: true }).catch(() => [])
    for (const user of users) {
      if (!user.isDirectory() || user.name.toLowerCase() === 'shared') continue
      candidates.push({ path: join(usersRoot, user.name, 'games', 'com.mojang'), source: 'gdk-user' })
    }
  }

  const local = input.localAppDataRoot?.trim()
  if (local) {
    candidates.push(
      { path: join(local, 'Packages', 'Microsoft.MinecraftUWP_8wekyb3d8bbwe', 'LocalState', 'games', 'com.mojang'), source: 'uwp' },
      { path: join(local, 'Packages', 'Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe', 'LocalState', 'games', 'com.mojang'), source: 'preview' }
    )
  }

  for (const path of input.manualRoots ?? []) if (path.trim()) candidates.push({ path, source: 'manual' })

  const result: MinecraftRoot[] = []
  const seen = new Set<string>()
  for (const candidate of candidates) {
    const path = resolve(candidate.path)
    const key = path.toLowerCase()
    if (seen.has(key) || !(await isDirectory(path))) continue
    seen.add(key)
    result.push({ path, source: candidate.source })
  }
  return result
}
