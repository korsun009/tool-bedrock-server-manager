'use strict'

/* global fetch, setTimeout */

const { spawn } = require('node:child_process')
const { existsSync } = require('node:fs')
const { mkdtemp, rm } = require('node:fs/promises')
const { createServer } = require('node:net')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { chromium } = require('@playwright/test')

async function freePort() {
  const server = createServer()
  await new Promise((resolveListen, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolveListen))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  await new Promise((resolveClose) => server.close(resolveClose))
  if (!port) throw new Error('PACKAGED_SMOKE_PORT_UNAVAILABLE')
  return port
}

async function waitForCdp(port, child, stderr) {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`PACKAGED_APP_EXITED:${child.exitCode}\n${stderr()}`)
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (response.ok) return
    } catch { /* CDP is not ready yet. */ }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100))
  }
  throw new Error(`PACKAGED_SMOKE_CDP_TIMEOUT\n${stderr()}`)
}

async function main() {
  const executableArgument = process.argv.slice(2).find((argument) => argument !== '--')
  const executable = resolve(executableArgument || join('release', 'win-unpacked', 'BedrockServers.exe'))
  if (!existsSync(executable)) throw new Error(`Packaged executable not found: ${executable}`)
  const profile = await mkdtemp(join(tmpdir(), 'bedrock-servers-packaged-smoke-'))
  const port = await freePort()
  let stderr = ''
  const child = spawn(executable, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--enable-logging=stderr'], {
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe']
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { stderr += chunk })
  let browser
  try {
    await waitForCdp(port, child, () => stderr)
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
    const page = browser.contexts().flatMap((context) => context.pages())[0]
    if (!page) throw new Error('PACKAGED_SMOKE_WINDOW_MISSING')
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    await page.getByText('BEDROCK', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 })
    const rootChildren = await page.locator('#root').evaluate((root) => root.children.length)
    if (rootChildren < 1) throw new Error('PACKAGED_SMOKE_EMPTY_RENDERER')
    if (errors.length) throw new Error(`PACKAGED_SMOKE_RENDERER_ERRORS:${errors.join(' | ')}`)
    if (/ERR_FILE_NOT_FOUND|UnhandledPromiseRejection/i.test(stderr)) throw new Error(`PACKAGED_SMOKE_MAIN_ERRORS\n${stderr}`)
    console.log(`Packaged renderer smoke passed: ${executable}`)
  } finally {
    await browser?.close().catch(() => undefined)
    if (child.exitCode === null) child.kill()
    await new Promise((resolveWait) => setTimeout(resolveWait, 500))
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
