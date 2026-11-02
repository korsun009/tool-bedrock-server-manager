import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { detectServer, discoverServerRoots, parseProperties, serializeProperties } from '../../src/main/services/server-discovery'
import { findAvailablePort, validateUniquePorts } from '../../src/main/services/port-service'

describe('server discovery', () => {
  it('detects a valid BDS root and reads the active world and port', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bds-'))
    await writeFile(join(root, 'bedrock_server.exe'), '')
    await mkdir(join(root, 'worlds', 'my-world'), { recursive: true })
    await writeFile(join(root, 'server.properties'), 'level-name=my-world\nserver-port=19140\nserver-portv6=19141\n')
    const result = await detectServer(root)
    expect(result).toMatchObject({ levelName: 'my-world', port: 19140, portV6: 19141 })
  })

  it('round-trips comments while changing allowed settings', () => {
    const original = '# title\nserver-name=Old\nallow-cheats=false\n'
    const parsed = parseProperties(original)
    parsed.set('server-name', 'Новый')
    const output = serializeProperties(original, parsed)
    expect(output).toContain('# title')
    expect(output).toContain('server-name=Новый')
    expect(output).toContain('allow-cheats=false')
  })

  it('rejects a level name that escapes the worlds directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bds-unsafe-'))
    await writeFile(join(root, 'bedrock_server.exe'), '')
    await mkdir(join(root, 'outside'), { recursive: true })
    await writeFile(join(root, 'server.properties'), 'level-name=..\\outside\nserver-port=19132\nserver-portv6=19133\n')

    await expect(detectServer(root)).rejects.toThrow('INVALID_LEVEL_NAME')
  })

  it('discovers valid managed servers in immediate child folders', async () => {
    const root = await mkdtemp(join(tmpdir(), 'managed-bds-'))
    const valid = join(root, 'survival')
    await mkdir(join(valid, 'worlds', 'world'), { recursive: true })
    await writeFile(join(valid, 'bedrock_server.exe'), '')
    await writeFile(join(valid, 'server.properties'), 'level-name=world\nserver-port=19132\nserver-portv6=19133\n')
    await mkdir(join(root, 'not-a-server'), { recursive: true })

    expect(await discoverServerRoots(root)).toEqual([valid])
  })

  it('rejects an invalid IPv6 UDP port', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bds-port-v6-'))
    await writeFile(join(root, 'bedrock_server.exe'), '')
    await mkdir(join(root, 'worlds', 'world'), { recursive: true })
    await writeFile(join(root, 'server.properties'), 'level-name=world\nserver-port=19132\nserver-portv6=70000\n')

    await expect(detectServer(root)).rejects.toThrow('INVALID_SERVER_PORT_V6')
  })
})

describe('port service', () => {
  it('finds the first free pair and rejects duplicates', () => {
    expect(findAvailablePort([19132, 19133, 19134], 19132)).toBe(19135)
    expect(() => validateUniquePorts([{ id: 'a', port: 19132, portV6: 19133 }, { id: 'b', port: 19132, portV6: 19135 }])).toThrow(/19132/)
  })
})
