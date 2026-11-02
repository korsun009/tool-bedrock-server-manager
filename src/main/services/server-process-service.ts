import { EventEmitter } from 'node:events'
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams, type SpawnOptionsWithoutStdio } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import type { ServerRuntime } from '../../shared/schemas'

type SpawnLike = (command: string, args: readonly string[], options: SpawnOptionsWithoutStdio) => ChildProcessWithoutNullStreams
type StartTarget = { id: string; executablePath: string; rootPath: string }
type PlayerEvent = { action: 'connected' | 'disconnected'; name: string; xuid: string }
type Managed = {
  child: ChildProcessWithoutNullStreams
  startedAt: string
  state: ServerRuntime['state']
  log: LogBuffer
  players: Map<string, string>
  remainders: Record<'stdout' | 'stderr', string>
  decoders: Record<'stdout' | 'stderr', StringDecoder>
}

export function parsePlayerEvent(line: string): PlayerEvent | null {
  const match = line.match(/Player (connected|disconnected):\s*(.+?),\s*xuid:\s*([0-9]+)/i)
  if (!match) return null
  const [, rawAction, rawName, rawXuid] = match
  if (!rawAction || !rawName || !rawXuid) return null
  return {
    action: rawAction.toLowerCase() as PlayerEvent['action'],
    name: rawName.trim(),
    xuid: rawXuid
  }
}

export class LogBuffer {
  private readonly value: string[] = []
  constructor(private readonly limit = 2000) {}
  push(chunk: string): void {
    for (const line of chunk.replace(/\r/g, '').split('\n')) if (line) this.value.push(line)
    if (this.value.length > this.limit) this.value.splice(0, this.value.length - this.limit)
  }
  lines(): string[] { return [...this.value] }
}

export class ServerProcessService extends EventEmitter {
  private readonly managed = new Map<string, Managed>()
  constructor(private readonly spawnProcess: SpawnLike = nodeSpawn) { super() }

  start(target: StartTarget): ServerRuntime {
    const current = this.managed.get(target.id)
    if (current && ['starting', 'running', 'stopping'].includes(current.state)) throw new Error('SERVER_ALREADY_RUNNING')
    const child = this.spawnProcess(target.executablePath, [], {
      cwd: target.rootPath,
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    })
    const item: Managed = {
      child,
      startedAt: new Date().toISOString(),
      state: 'starting',
      log: new LogBuffer(),
      players: new Map(),
      remainders: { stdout: '', stderr: '' },
      decoders: { stdout: new StringDecoder('utf8'), stderr: new StringDecoder('utf8') }
    }
    this.managed.set(target.id, item)
    const processLine = (line: string): void => {
      const player = parsePlayerEvent(line)
      if (!player) return
      if (player.action === 'connected') item.players.set(player.xuid, player.name)
      else item.players.delete(player.xuid)
      this.emit('player', { serverId: target.id, ...player })
    }
    const onChunk = (stream: 'stdout' | 'stderr') => (data: Buffer | string): void => {
      const text = Buffer.isBuffer(data) ? item.decoders[stream].write(data) : data
      item.log.push(text)
      const lines = `${item.remainders[stream]}${text}`.replace(/\r/g, '').split('\n')
      item.remainders[stream] = lines.pop() ?? ''
      for (const line of lines) processLine(line)
      if (item.state === 'starting') item.state = 'running'
      this.emit('log', { serverId: target.id, stream, text })
      this.emit('status', { serverId: target.id, runtime: this.status(target.id) })
    }
    child.stdout.on('data', onChunk('stdout'))
    child.stderr.on('data', onChunk('stderr'))
    child.once('spawn', () => { item.state = 'running'; this.emit('status', { serverId: target.id, runtime: this.status(target.id) }) })
    child.once('error', (error) => { item.state = 'crashed'; item.log.push(error.message); this.emit('status', { serverId: target.id, runtime: this.status(target.id) }) })
    child.once('exit', (code) => {
      for (const stream of ['stdout', 'stderr'] as const) {
        const finalText = item.decoders[stream].end()
        if (finalText) {
          item.log.push(finalText)
          item.remainders[stream] += finalText
        }
        processLine(item.remainders[stream])
      }
      item.remainders = { stdout: '', stderr: '' }
      item.state = code === 0 || item.state === 'stopping' ? 'stopped' : 'crashed'
      item.players.clear()
      this.emit('status', { serverId: target.id, runtime: this.status(target.id) })
    })
    return this.status(target.id)
  }

  status(serverId: string): ServerRuntime {
    const item = this.managed.get(serverId)
    if (!item) return { state: 'stopped', players: [] }
    return { state: item.state, pid: item.child.pid, startedAt: item.startedAt, players: [...item.players.values()] }
  }

  logs(serverId: string): string[] { return this.managed.get(serverId)?.log.lines() ?? [] }

  command(serverId: string, command: string): void {
    const normalized = command.trim()
    if (!normalized || normalized.length > 256 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(normalized)) throw new Error('INVALID_COMMAND')
    const item = this.managed.get(serverId)
    if (!item || !['starting', 'running'].includes(item.state)) throw new Error('SERVER_NOT_RUNNING')
    item.child.stdin.write(`${normalized}\r\n`)
  }

  async stop(serverId: string, timeoutMs = 15000): Promise<void> {
    const item = this.managed.get(serverId)
    if (!item || item.state === 'stopped') return
    item.state = 'stopping'
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('STOP_TIMEOUT')), timeoutMs)
      item.child.once('exit', () => { clearTimeout(timer); resolve() })
      item.child.stdin.write('stop\r\n')
    })
  }

  async restart(target: StartTarget): Promise<ServerRuntime> {
    await this.stop(target.id)
    return this.start(target)
  }
}
