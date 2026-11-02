import { describe, expect, it } from 'vitest'
import { packManifestSchema, registrySchema, serverProfileSchema } from '../../src/shared/schemas'

describe('serverProfileSchema', () => {
  it('accepts a valid local Bedrock server profile', () => {
    const value = serverProfileSchema.parse({
      id: 'e6420955-52e4-4a46-987c-0e286adbda29',
      name: 'Основной сервер',
      rootPath: 'C:\\Servers\\Main',
      executablePath: 'C:\\Servers\\Main\\bedrock_server.exe',
      levelName: 'world',
      port: 19132,
      portV6: 19133,
      host: 'play.example.test',
      color: '#52a535'
    })
    expect(value.port).toBe(19132)
  })

  it('rejects invalid ports and relative roots', () => {
    expect(() => serverProfileSchema.parse({
      id: crypto.randomUUID(), name: 'x', rootPath: '..\\bad', executablePath: 'bedrock_server.exe',
      levelName: 'world', port: 70000, portV6: 19133, host: '', color: '#fff'
    })).toThrow()
  })
})

describe('registrySchema', () => {
  it('defaults to an empty versioned registry', () => {
    expect(registrySchema.parse({ version: 1 }).servers).toEqual([])
  })
})

describe('packManifestSchema', () => {
  it('reads UUID, version and module type', () => {
    const manifest = packManifestSchema.parse({
      format_version: 2,
      header: { name: 'Pack', uuid: '95fe9d0b-ddf1-4524-844f-438aacfd0b17', version: [1, 2, 3] },
      modules: [{ type: 'resources', uuid: 'a0c9472e-4104-472e-9630-7ac042f52806', version: [1, 2, 3] }]
    })
    expect(manifest.modules[0]?.type).toBe('resources')
  })

  it('accepts Script API module dependencies without treating them as pack UUIDs', () => {
    const manifest = packManifestSchema.parse({
      format_version: 2,
      header: { name: 'Script Pack', uuid: '0be9ea84-e7ac-4a8f-9a7a-d208ac5ed900', version: [1, 1, 0] },
      modules: [{ type: 'script', uuid: '7eab692d-4121-4358-bc1e-5a83df8f8323', version: [1, 1, 0] }],
      dependencies: [
        { module_name: '@minecraft/server', version: '2.9.0' },
        { uuid: 'ef661401-5753-4f65-b5e2-5ab63d236f1d', version: [2, 0, 0] }
      ]
    })

    expect(manifest.dependencies).toEqual([
      { module_name: '@minecraft/server', version: '2.9.0' },
      { uuid: 'ef661401-5753-4f65-b5e2-5ab63d236f1d', version: [2, 0, 0] }
    ])
  })

  it('normalizes Bedrock format 3 string versions and non-RFC UUID variants', () => {
    const manifest = packManifestSchema.parse({
      format_version: 3,
      header: { name: 'Modern Pack', uuid: 'a0909a90-e0c2-9a52-1390-157157157157', version: '3.0.0' },
      modules: [{ type: 'resources', uuid: 'a1709a90-2cc1-9a50-1390-157157157157', version: '3.0.0' }],
      dependencies: [{ uuid: 'b2c3d4e5-6f7a-8b9c-0d1e-2f3a4b5c6d7e', version: '2.0.0' }]
    })

    expect(manifest.header.version).toEqual([3, 0, 0])
    expect(manifest.modules[0]?.version).toEqual([3, 0, 0])
    expect(manifest.dependencies[0]).toEqual({ uuid: 'b2c3d4e5-6f7a-8b9c-0d1e-2f3a4b5c6d7e', version: [2, 0, 0] })
  })
})
