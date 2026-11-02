import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent, type WebFrameMain } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { channels } from '../../shared/channels'
import { addServerRequestSchema, createServerRequestSchema, endpointRequestSchema, packImportRequestSchema, playersSaveRequestSchema, reorderPacksRequestSchema, serverCommandRequestSchema, serverIdRequestSchema, settingsSaveRequestSchema, togglePackRequestSchema } from '../../shared/schemas'
import type { AppController } from '../services/app-controller'

export function normalizeDevRendererUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  try {
    const value = new URL(raw)
    if (value.protocol !== 'http:' || value.hostname !== '127.0.0.1' || value.username || value.password) return undefined
    return value.href
  } catch { return undefined }
}

export function isTrustedRendererUrl(actualUrl: string, packagedEntryUrl: string, devRendererUrl?: string): boolean {
  try {
    const actual = new URL(actualUrl)
    if (devRendererUrl) return actual.origin === new URL(devRendererUrl).origin
    const expected = new URL(packagedEntryUrl)
    actual.hash = ''
    expected.hash = ''
    return actual.href === expected.href
  } catch { return false }
}

function assertTrustedSender(frame: WebFrameMain | null, window: BrowserWindow, devRendererUrl?: string): void {
  if (!frame || frame !== window.webContents.mainFrame) throw new Error('UNTRUSTED_SENDER')
  const packagedEntryUrl = pathToFileURL(join(__dirname, '../renderer/index.html')).href
  if (!isTrustedRendererUrl(frame.url, packagedEntryUrl, devRendererUrl)) throw new Error('UNTRUSTED_SENDER')
}

export function registerIpc(window: BrowserWindow, controller: AppController, devRendererUrl?: string): void {
  const handle = (channel: string, handler: (event: IpcMainInvokeEvent, raw: unknown) => unknown | Promise<unknown>): void => ipcMain.handle(channel, (event, raw) => { assertTrustedSender(event.senderFrame, window, devRendererUrl); return handler(event, raw) })
  handle(channels.registryList, () => controller.listServers())
  handle(channels.appDefaultServerRoot, () => controller.getDefaultServerRoot())
  handle(channels.minecraftRootsList, () => controller.listMinecraftRoots())
  handle(channels.minecraftRootAdd, async () => { const result = await dialog.showOpenDialog(window, { title: 'Выберите папку games\\com.mojang', properties: ['openDirectory'] }); const path = result.canceled ? undefined : result.filePaths[0]; if (!path) return null; await controller.addMinecraftRoot(path); return path })
  handle(channels.dialogSelectBds, async () => { const result = await dialog.showOpenDialog(window, { title: 'Выберите папку Bedrock Dedicated Server', properties: ['openDirectory'] }); return result.canceled ? null : result.filePaths[0] ?? null })
  handle(channels.dialogSelectDestination, async () => { const result = await dialog.showOpenDialog(window, { title: 'Куда создать новый Bedrock-сервер', properties: ['openDirectory', 'createDirectory'] }); return result.canceled ? null : result.filePaths[0] ?? null })
  handle(channels.serverAdd, (_event, raw) => controller.addServer(addServerRequestSchema.parse(raw)))
  handle(channels.serverCreate, (_event, raw) => controller.createServer(createServerRequestSchema.parse(raw)))
  handle(channels.serverRemove, (_event, raw) => controller.removeServer(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.serverDelete, (_event, raw) => controller.deleteServer(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.serverStart, (_event, raw) => controller.startServer(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.serverStop, (_event, raw) => controller.stopServer(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.serverRestart, (_event, raw) => controller.restartServer(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.serverCommand, (_event, raw) => { const value = serverCommandRequestSchema.parse(raw); return controller.sendCommand(value.serverId, value.command) })
  handle(channels.serverEndpoint, (_event, raw) => { const value = endpointRequestSchema.parse(raw); return controller.saveEndpoint(value.serverId, value) })
  handle(channels.serverLog, (_event, raw) => controller.getLogs(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.packList, (_event, raw) => controller.listPacks(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.packImportMinecraft, (_event, raw) => { const value = packImportRequestSchema.parse(raw); return controller.importFromMinecraft(value.serverId, value.packId) })
  handle(channels.packImportArchive, async (_event, raw) => {
    const { serverId } = serverIdRequestSchema.parse(raw)
    const result = await dialog.showOpenDialog(window, { title: 'Выберите пакет Minecraft', properties: ['openFile'], filters: [{ name: 'Пакеты Minecraft', extensions: ['mcpack','mcaddon','zip'] }] })
    if (result.canceled || !result.filePaths[0]) return false
    await controller.importArchive(serverId, result.filePaths[0])
    return true
  })
  handle(channels.packToggle, (_event, raw) => { const value = togglePackRequestSchema.parse(raw); return controller.togglePack(value.serverId, value.packId, value.kind, value.enabled) })
  handle(channels.packReorder, (_event, raw) => { const value = reorderPacksRequestSchema.parse(raw); return controller.reorderPacks(value.serverId, value.kind, value.orderedPackIds) })
  handle(channels.backupCreate, (_event, raw) => controller.createBackup(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.backupList, (_event, raw) => controller.listBackups(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.playersRead, (_event, raw) => controller.readPlayers(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.playersSave, (_event, raw) => { const value = playersSaveRequestSchema.parse(raw); return controller.savePlayers(value.serverId, value.value) })
  handle(channels.settingsRead, (_event, raw) => controller.readSettings(serverIdRequestSchema.parse(raw).serverId))
  handle(channels.settingsSave, (_event, raw) => { const value = settingsSaveRequestSchema.parse(raw); return controller.saveSettings(value.serverId, value.value) })
  controller.processes.on('status', (event) => { if (!window.isDestroyed()) window.webContents.send(channels.serverStatus, event) })
  controller.processes.on('log', (event) => { if (!window.isDestroyed()) window.webContents.send(channels.serverLog, event) })
}
