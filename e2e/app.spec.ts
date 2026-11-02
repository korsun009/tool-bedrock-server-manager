import { _electron as electron, expect, test } from '@playwright/test'
import electronPath from 'electron'
import { copyFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function createPublicFixture(): Promise<string> {
  const userData = await mkdtemp(join(tmpdir(), 'bedrock-manager-e2e-'))
  const serverRoot = join(userData, 'fixture-server')
  const resourceRoot = join(serverRoot, 'resource_packs', 'public-textures')
  await mkdir(join(serverRoot, 'worlds', 'public-world'), { recursive: true })
  await mkdir(resourceRoot, { recursive: true })
  await writeFile(join(serverRoot, 'bedrock_server.exe'), '')
  await writeFile(join(serverRoot, 'server.properties'), 'server-name=Public Test Server\nlevel-name=public-world\nserver-port=19132\nserver-portv6=19133\n')
  await writeFile(join(serverRoot, 'allowlist.json'), '[]\n')
  await writeFile(join(serverRoot, 'permissions.json'), '[]\n')
  await writeFile(join(resourceRoot, 'manifest.json'), JSON.stringify({
    format_version: 2,
    header: { name: 'Public Texture Demo', description: 'Safe public fixture', uuid: '11111111-1111-4111-8111-111111111111', version: [1, 0, 0] },
    modules: [{ type: 'resources', uuid: '22222222-2222-4222-8222-222222222222', version: [1, 0, 0] }]
  }))
  await copyFile(join(process.cwd(), 'resources', 'icon-source.png'), join(resourceRoot, 'pack_icon.png'))
  await writeFile(join(userData, 'registry.json'), `${JSON.stringify({
    version: 2,
    servers: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Публичный тестовый сервер', rootPath: serverRoot, executablePath: join(serverRoot, 'bedrock_server.exe'), levelName: 'public-world', port: 19132, portV6: 19133, host: 'play.example.test', color: '#52a535' }],
    settings: { minecraftRoots: [] }
  }, null, 2)}\n`)
  return userData
}

test('opens a real Electron window with Russian server controls', async () => {
  test.setTimeout(60_000)
  const consoleErrors: string[] = []
  const userData = await createPublicFixture()
  const application = await electron.launch({ executablePath: electronPath as unknown as string, args: ['.'], cwd: process.cwd(), env: { ...process.env, BEDROCK_MANAGER_TEST_USER_DATA: userData } })
  try {
    const window = await application.firstWindow()
    window.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    window.on('pageerror', (error) => consoleErrors.push(error.message))
    await expect(window).toHaveTitle('Bedrock Серверы')
    await expect(window.getByText('BEDROCK', { exact: true })).toBeVisible()
    await expect(window.getByRole('heading', { name: 'Публичный тестовый сервер' })).toBeVisible({ timeout: 15_000 })
    await expect(window.getByText('play.example.test:19132')).toBeVisible()
    const tile = await window.locator('.info-card').first().locator('.icon-tile').boundingBox()
    const glyph = await window.locator('.info-card').first().locator('.icon-tile svg').boundingBox()
    expect(tile).not.toBeNull()
    expect(glyph).not.toBeNull()
    expect(Math.abs((tile!.x + tile!.width / 2) - (glyph!.x + glyph!.width / 2))).toBeLessThanOrEqual(1)
    expect(Math.abs((tile!.y + tile!.height / 2) - (glyph!.y + glyph!.height / 2))).toBeLessThanOrEqual(1)
    await window.screenshot({ path: 'artifacts/preview-overview.png' })
    await window.setViewportSize({ width: 920, height: 620 })
    await expect(window.getByRole('heading', { name: 'Публичный тестовый сервер' })).toBeVisible()
    await window.screenshot({ path: 'artifacts/preview-overview-compact.png' })
    await window.setViewportSize({ width: 1440, height: 900 })
    await window.screenshot({ path: 'artifacts/preview-overview-wide.png' })
    await window.setViewportSize({ width: 1120, height: 720 })
    await expect(window.getByRole('button', { name: 'Пакеты' })).toBeVisible()
    await window.getByRole('button', { name: 'Пакеты' }).click()
    await expect(window.getByRole('heading', { name: 'Аддоны и ресурсы' })).toBeVisible()
    await expect(window.getByRole('heading', { name: 'Public Texture Demo' })).toBeVisible({ timeout: 15_000 })
    await window.screenshot({ path: 'artifacts/preview-packs.png' })
    expect(consoleErrors).toEqual([])
  } finally {
    await application.close()
  }
})
