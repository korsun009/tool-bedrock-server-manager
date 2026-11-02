import type { PackInfo, ServerOverview } from './schemas'

export type BackupInfo = { id: string; createdAt: string; path: string; sizeBytes: number }
export type KnownPlayer = { name: string; xuid: string; firstSeen: string; lastSeen: string }
export type PlayersFile = {
  allowlist: Array<{ name: string; xuid?: string; ignoresPlayerLimit?: boolean }>
  permissions: Array<{ xuid: string; permission: 'visitor' | 'member' | 'operator' }>
  online?: string[]
  known?: KnownPlayer[]
}
export type ServerSettings = Record<string, string>
export type Unsubscribe = () => void

export interface BedrockDesktopApi {
  listServers(): Promise<ServerOverview[]>
  getDefaultServerRoot(): Promise<string>
  listMinecraftRoots(): Promise<string[]>
  selectAndAddMinecraftRoot(): Promise<string | null>
  selectBdsFolder(): Promise<string | null>
  addServer(input: { rootPath: string; name: string; host: string }): Promise<ServerOverview>
  createServer(input: { name: string; host: string; templateServerId: string; placement: 'standard' | 'custom'; parentPath?: string }): Promise<ServerOverview>
  selectDestinationFolder(): Promise<string | null>
  removeServer(serverId: string): Promise<void>
  deleteServer(serverId: string): Promise<void>
  startServer(serverId: string): Promise<void>
  stopServer(serverId: string): Promise<void>
  restartServer(serverId: string): Promise<void>
  sendCommand(serverId: string, command: string): Promise<void>
  saveEndpoint(serverId: string, value: { host: string; port: number; portV6: number }): Promise<void>
  getLogs(serverId: string): Promise<string[]>
  onStatus(callback: (event: { serverId: string; runtime: ServerOverview['runtime'] }) => void): Unsubscribe
  onLog(callback: (event: { serverId: string; text: string; stream: 'stdout' | 'stderr' }) => void): Unsubscribe
  listPacks(serverId: string): Promise<PackInfo[]>
  importFromMinecraft(serverId: string, packId: string): Promise<void>
  selectAndImportPack(serverId: string): Promise<boolean>
  togglePack(serverId: string, packId: string, kind: 'resource' | 'behavior', enabled: boolean): Promise<void>
  reorderPacks(serverId: string, kind: 'resource' | 'behavior', orderedPackIds: string[]): Promise<void>
  listBackups(serverId: string): Promise<BackupInfo[]>
  createBackup(serverId: string): Promise<BackupInfo>
  readPlayers(serverId: string): Promise<PlayersFile>
  savePlayers(serverId: string, value: PlayersFile): Promise<void>
  readSettings(serverId: string): Promise<ServerSettings>
  saveSettings(serverId: string, value: ServerSettings): Promise<void>
}

declare global {
  interface Window { bedrock: BedrockDesktopApi }
}
