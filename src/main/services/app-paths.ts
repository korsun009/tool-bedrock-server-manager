import { join } from 'node:path'

export type AppPathInput = {
  userDataRoot: string
  localAppDataRoot?: string
}

export type AppPaths = {
  registryFile: string
  localDataRoot: string
  defaultServersRoot: string
  defaultBackupRoot: string
}

export function resolveAppPaths(input: AppPathInput): AppPaths {
  const localDataRoot = input.localAppDataRoot?.trim()
    ? join(input.localAppDataRoot, 'BedrockServerManager')
    : join(input.userDataRoot, 'local-data')

  return {
    registryFile: join(input.userDataRoot, 'registry.json'),
    localDataRoot,
    defaultServersRoot: join(localDataRoot, 'servers'),
    defaultBackupRoot: join(localDataRoot, 'backups')
  }
}
