import { mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { KnownPlayerService } from '../../src/main/services/known-player-service'

describe('KnownPlayerService', () => {
  it('persists and case-insensitively updates players per server', async () => {
    const root = await mkdtemp(join(tmpdir(), 'known-players-'))
    const file = join(root, 'known-players.json')
    const first = new KnownPlayerService(file, () => new Date('2026-08-24T10:00:00.000Z'))
    await first.observe('server-a', { name: 'Asta', xuid: '123' })

    const second = new KnownPlayerService(file, () => new Date('2026-08-24T11:00:00.000Z'))
    await second.observe('server-a', { name: 'ASTA', xuid: '123' })
    await second.observe('server-b', { name: 'Other', xuid: '456' })

    expect(await second.list('server-a')).toEqual([{
      name: 'ASTA', xuid: '123', firstSeen: '2026-08-24T10:00:00.000Z', lastSeen: '2026-08-24T11:00:00.000Z'
    }])
    expect((await second.list('server-b')).map((player) => player.name)).toEqual(['Other'])
  })
})
