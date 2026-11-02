import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ dialog: {}, ipcMain: {} }))

import { isTrustedRendererUrl, normalizeDevRendererUrl } from '../../src/main/ipc/register-ipc'

describe('renderer trust policy', () => {
  it('rejects non-loopback development renderer URLs', () => {
    expect(normalizeDevRendererUrl('https://attacker.example/renderer')).toBeUndefined()
    expect(normalizeDevRendererUrl('http://127.0.0.1:5173')).toBe('http://127.0.0.1:5173/')
  })

  it('trusts an exact packaged entry and ignores hash navigation only', () => {
    const entry = 'file:///C:/Program%20Files/Bedrock/resources/app.asar/out/renderer/index.html'
    expect(isTrustedRendererUrl(`${entry}#packs`, entry)).toBe(true)
    expect(isTrustedRendererUrl('file:///C:/tmp/other.html', entry)).toBe(false)
  })

  it('trusts only the configured loopback origin in development', () => {
    const entry = 'file:///C:/app/index.html'
    expect(isTrustedRendererUrl('http://127.0.0.1:5173/packs', entry, 'http://127.0.0.1:5173/')).toBe(true)
    expect(isTrustedRendererUrl('http://localhost:5173/packs', entry, 'http://127.0.0.1:5173/')).toBe(false)
  })
})
