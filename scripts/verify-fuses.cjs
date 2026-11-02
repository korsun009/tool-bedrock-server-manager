'use strict'

const { existsSync } = require('node:fs')
const { resolve } = require('node:path')
const { FuseState, FuseV1Options, getCurrentFuseWire } = require('@electron/fuses')

async function main() {
  const executableArgument = process.argv.slice(2).find((argument) => argument !== '--')
  const executable = resolve(executableArgument || 'release/win-unpacked/BedrockServers.exe')
  if (!existsSync(executable)) throw new Error(`Packaged executable not found: ${executable}`)
  const current = await getCurrentFuseWire(executable)
  const expected = new Map([
    [FuseV1Options.RunAsNode, FuseState.DISABLE],
    [FuseV1Options.EnableCookieEncryption, FuseState.ENABLE],
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable, FuseState.DISABLE],
    [FuseV1Options.EnableNodeCliInspectArguments, FuseState.DISABLE],
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation, FuseState.ENABLE],
    [FuseV1Options.OnlyLoadAppFromAsar, FuseState.ENABLE],
    [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot, FuseState.DISABLE],
    [FuseV1Options.GrantFileProtocolExtraPrivileges, FuseState.ENABLE]
  ])
  const invalid = [...expected].filter(([option, state]) => current[option] !== state)
  if (invalid.length) throw new Error(`Unexpected Electron fuse states: ${invalid.map(([option]) => FuseV1Options[option]).join(', ')}`)
  console.log(`Electron fuses verified: ${executable}`)
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1 })
