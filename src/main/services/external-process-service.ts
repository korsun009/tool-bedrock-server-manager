import { spawnSync } from 'node:child_process'
export function findExternalBedrockPid(executablePath: string): number | undefined {
  if (process.platform !== 'win32') return undefined
  const script = "$target=[IO.Path]::GetFullPath($env:BEDROCK_TARGET_PATH); Get-CimInstance Win32_Process -Filter \"Name='bedrock_server.exe'\" | Where-Object { $_.ExecutablePath -and ([IO.Path]::GetFullPath($_.ExecutablePath) -ieq $target) } | Select-Object -First 1 -ExpandProperty ProcessId"
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, env: { ...process.env, BEDROCK_TARGET_PATH: executablePath }, timeout: 5000 })
  const pid = Number(result.stdout.trim())
  return Number.isInteger(pid) && pid > 0 ? pid : undefined
}
