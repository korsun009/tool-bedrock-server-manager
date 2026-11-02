import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { discoverMinecraftRoots } from '../../src/main/services/minecraft-discovery-service'

describe('discoverMinecraftRoots', () => {
  it('finds GDK user, UWP, Preview and manual roots without duplicates', async () => {
    const root = await mkdtemp(join(tmpdir(), 'minecraft-roots-'))
    const local = join(root, 'Local')
    const roaming = join(root, 'Roaming')
    const shared = join(roaming, 'Minecraft Bedrock', 'Users', 'Shared', 'games', 'com.mojang')
    const account = join(roaming, 'Minecraft Bedrock', 'Users', '2533274800000000', 'games', 'com.mojang')
    const uwp = join(local, 'Packages', 'Microsoft.MinecraftUWP_8wekyb3d8bbwe', 'LocalState', 'games', 'com.mojang')
    const preview = join(local, 'Packages', 'Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe', 'LocalState', 'games', 'com.mojang')
    const manual = join(root, 'Custom', 'com.mojang')
    await Promise.all([shared, account, uwp, preview, manual].map((path) => mkdir(path, { recursive: true })))

    const values = await discoverMinecraftRoots({ localAppDataRoot: local, roamingAppDataRoot: roaming, manualRoots: [manual, manual.toUpperCase()] })

    expect(values.map((value) => value.path)).toEqual(expect.arrayContaining([shared, account, uwp, preview, manual]))
    expect(values.filter((value) => value.path.toLowerCase() === manual.toLowerCase())).toHaveLength(1)
    expect(values.find((value) => value.path === account)?.source).toBe('gdk-user')
  })
})
