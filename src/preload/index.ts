import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { BedrockDesktopApi } from '../shared/api'
import { channels } from '../shared/channels'

const invoke = <T>(channel: string, value?: unknown): Promise<T> => ipcRenderer.invoke(channel, value) as Promise<T>
const event = <T>(channel: string, callback: (value: T) => void): (() => void) => { const listener = (_event: IpcRendererEvent, value: T): void => callback(value); ipcRenderer.on(channel, listener); return () => ipcRenderer.removeListener(channel, listener) }

const api: BedrockDesktopApi = {
  listServers: () => invoke(channels.registryList), getDefaultServerRoot: () => invoke(channels.appDefaultServerRoot), listMinecraftRoots: () => invoke(channels.minecraftRootsList), selectAndAddMinecraftRoot: () => invoke(channels.minecraftRootAdd), selectBdsFolder: () => invoke(channels.dialogSelectBds), selectDestinationFolder: () => invoke(channels.dialogSelectDestination), addServer: (value) => invoke(channels.serverAdd, value), createServer: (value) => invoke(channels.serverCreate, value), removeServer: (serverId) => invoke(channels.serverRemove, { serverId }), deleteServer: (serverId) => invoke(channels.serverDelete, { serverId }),
  startServer: (serverId) => invoke(channels.serverStart, { serverId }), stopServer: (serverId) => invoke(channels.serverStop, { serverId }), restartServer: (serverId) => invoke(channels.serverRestart, { serverId }), sendCommand: (serverId, command) => invoke(channels.serverCommand, { serverId, command }), saveEndpoint: (serverId, value) => invoke(channels.serverEndpoint, { serverId, ...value }), getLogs: (serverId) => invoke(channels.serverLog, { serverId }),
  onStatus: (callback) => event(channels.serverStatus, callback), onLog: (callback) => event(channels.serverLog, callback),
  listPacks: (serverId) => invoke(channels.packList, { serverId }), importFromMinecraft: (serverId, packId) => invoke(channels.packImportMinecraft, { serverId, packId }), selectAndImportPack: (serverId) => invoke(channels.packImportArchive, { serverId }), togglePack: (serverId, packId, kind, enabled) => invoke(channels.packToggle, { serverId, packId, kind, enabled }), reorderPacks: (serverId, kind, orderedPackIds) => invoke(channels.packReorder, { serverId, kind, orderedPackIds }),
  listBackups: (serverId) => invoke(channels.backupList, { serverId }), createBackup: (serverId) => invoke(channels.backupCreate, { serverId }),
  readPlayers: (serverId) => invoke(channels.playersRead, { serverId }), savePlayers: (serverId, value) => invoke(channels.playersSave, { serverId, value }), readSettings: (serverId) => invoke(channels.settingsRead, { serverId }), saveSettings: (serverId, value) => invoke(channels.settingsSave, { serverId, value })
}
contextBridge.exposeInMainWorld('bedrock', api)
