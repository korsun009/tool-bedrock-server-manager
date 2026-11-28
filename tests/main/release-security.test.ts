import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const projectRoot = join(import.meta.dirname, '..', '..')
const require = createRequire(import.meta.url)

describe('public release security', () => {
  it('declares MIT metadata and points to the public source repository', async () => {
    const value = JSON.parse(await readFile(join(projectRoot, 'package.json'), 'utf8')) as Record<string, unknown>
    expect(value).toMatchObject({ license: 'MIT', private: true })
    expect(value).toHaveProperty('repository.url', 'https://github.com/korsun009/tool-bedrock-server-manager.git')
  })

  it('applies hardened Electron fuses after packaging', async () => {
    const builder = await readFile(join(projectRoot, 'electron-builder.yml'), 'utf8')
    expect(builder).toContain('afterPack: scripts/apply-fuses.cjs')
    const hook = require(join(projectRoot, 'scripts', 'apply-fuses.cjs')) as { fuseConfig: Record<string, boolean | number> }
    expect(hook.fuseConfig).toMatchObject({ RunAsNode: false, EnableNodeOptionsEnvironmentVariable: false, EnableNodeCliInspectArguments: false, EnableEmbeddedAsarIntegrityValidation: true, OnlyLoadAppFromAsar: true, LoadBrowserProcessSpecificV8Snapshot: false, GrantFileProtocolExtraPrivileges: true })
  })
})
