import { describe, expect, it } from 'vitest'
import { resolveAppPaths } from '../../src/main/services/app-paths'

describe('resolveAppPaths', () => {
  it('keeps large managed data under generic LocalAppData defaults', () => {
    const paths = resolveAppPaths({
      userDataRoot: 'C:\\Users\\Public\\AppData\\Roaming\\BedrockServers',
      localAppDataRoot: 'C:\\Users\\Public\\AppData\\Local'
    })

    expect(paths.registryFile).toBe('C:\\Users\\Public\\AppData\\Roaming\\BedrockServers\\registry.json')
    expect(paths.defaultServersRoot).toBe('C:\\Users\\Public\\AppData\\Local\\BedrockServerManager\\servers')
    expect(paths.defaultBackupRoot).toBe('C:\\Users\\Public\\AppData\\Local\\BedrockServerManager\\backups')
  })
})
