import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { LogBuffer, ServerProcessService, parsePlayerEvent } from '../../src/main/services/server-process-service'

class FakeStream extends EventEmitter {
  writes: string[] = []
  write(value: string): boolean { this.writes.push(value); return true }
}

class FakeChild extends EventEmitter {
  pid = 42
  stdin = new FakeStream()
  stdout = new FakeStream()
  stderr = new FakeStream()
  exitCode: number | null = null
  kill = vi.fn(() => true)
}

describe('LogBuffer', () => {
  it('keeps only the latest configured lines', () => {
    const buffer = new LogBuffer(3)
    buffer.push('a\nb\nc\nd')
    expect(buffer.lines()).toEqual(['b', 'c', 'd'])
  })
})

describe('ServerProcessService', () => {
  it('starts without shell and stops with the Bedrock stop command', async () => {
    const child = new FakeChild()
    const spawn = vi.fn(() => child as never)
    const service = new ServerProcessService(spawn)
    service.start({ id: 'server', executablePath: 'C:\\BDS\\bedrock_server.exe', rootPath: 'C:\\BDS' })
    expect(spawn).toHaveBeenCalledWith('C:\\BDS\\bedrock_server.exe', [], expect.objectContaining({ cwd: 'C:\\BDS', shell: false }))
    const stopPromise = service.stop('server', 1000)
    expect(child.stdin.writes).toEqual(['stop\r\n'])
    child.emit('exit', 0)
    await expect(stopPromise).resolves.toBeUndefined()
    expect(service.status('server').state).toBe('stopped')
  })

  it('rejects commands with control characters', () => {
    const service = new ServerProcessService(() => new FakeChild() as never)
    expect(() => service.command('missing', 'say hi\u0000')).toThrow()
  })

  it('tracks connected players from real BDS log lines', () => {
    const child = new FakeChild()
    const service = new ServerProcessService(() => child as never)
    service.start({ id: 'server', executablePath: 'C:\\BDS\\bedrock_server.exe', rootPath: 'C:\\BDS' })

    child.stdout.emit('data', '[2026-08-23 21:56:51:010 INFO] Player connected: TestBuilder, xuid: 2535407139960851\n')
    expect(service.status('server').players).toEqual(['TestBuilder'])

    child.stdout.emit('data', '[2026-08-23 22:01:32:162 INFO] Player disconnected: TestBuilder, xuid: 2535407139960851, pfid: DE4A36DF59AE6338\n')
    expect(service.status('server').players).toEqual([])
  })

  it('tracks a player event split across multiple stdout chunks', () => {
    const child = new FakeChild()
    const service = new ServerProcessService(() => child as never)
    service.start({ id: 'server', executablePath: 'C:\\BDS\\bedrock_server.exe', rootPath: 'C:\\BDS' })

    child.stdout.emit('data', '[2026-08-23 21:56:51:010 INFO] Player con')
    expect(service.status('server').players).toEqual([])
    child.stdout.emit('data', 'nected: Chunked Builder, xuid: 2535407139960851\n')

    expect(service.status('server').players).toEqual(['Chunked Builder'])
  })

  it('preserves a Cyrillic player name when a UTF-8 character is split between buffers', () => {
    const child = new FakeChild()
    const service = new ServerProcessService(() => child as never)
    service.start({ id: 'server', executablePath: 'C:\\BDS\\bedrock_server.exe', rootPath: 'C:\\BDS' })
    const line = Buffer.from('[INFO] Player connected: Игрок, xuid: 2535407139960851\n', 'utf8')
    const character = line.indexOf(Buffer.from('г', 'utf8'))

    child.stdout.emit('data', line.subarray(0, character + 1))
    child.stdout.emit('data', line.subarray(character + 1))

    expect(service.status('server').players).toEqual(['Игрок'])
  })
})

describe('parsePlayerEvent', () => {
  it('parses connect/disconnect while preserving spaces in Gamertag', () => {
    expect(parsePlayerEvent('Player connected: Alex Pro, xuid: 123456')).toEqual({ action: 'connected', name: 'Alex Pro', xuid: '123456' })
    expect(parsePlayerEvent('Player disconnected: Alex Pro, xuid: 123456, pfid: A1')).toEqual({ action: 'disconnected', name: 'Alex Pro', xuid: '123456' })
    expect(parsePlayerEvent('IPv6 supported, port: 19133')).toBeNull()
  })
})
