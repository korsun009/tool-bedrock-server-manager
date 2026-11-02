'use strict'

const { execFileSync } = require('node:child_process')
const { readFileSync } = require('node:fs')
const { extname } = require('node:path')

const textExtensions = new Set(['.cjs', '.css', '.html', '.js', '.json', '.md', '.mjs', '.ts', '.tsx', '.yaml', '.yml'])
const forbidden = [
  /Работа с ProstoPC/iu,
  /achievement-experiment/iu,
  /mc\.tunyx\.ru/iu,
  /192\.168\.\d{1,3}\.\d{1,3}/iu,
  /[A-Z]:\\Users\\[^\\\s]+/iu,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/u,
  /\b(?:sk-[a-z0-9_-]{20,}|ghp_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|xox[baprs]-[a-z0-9-]{20,})\b/iu
]

const checkerPath = 'scripts/check-public-source.cjs'
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', '.'], { encoding: 'utf8' })
  .split(/\r?\n/)
  .filter((file) => file && file !== checkerPath)
const failures = []
for (const file of files) {
  if (!textExtensions.has(extname(file).toLowerCase())) continue
  const value = readFileSync(file, 'utf8')
  for (const pattern of forbidden) if (pattern.test(value)) failures.push(`${file}: ${pattern}`)
}
if (failures.length) {
  console.error(`Public-source check failed:\n${failures.join('\n')}`)
  process.exitCode = 1
} else {
  console.log(`Public-source check passed (${files.length} tracked files inspected)`)
}
