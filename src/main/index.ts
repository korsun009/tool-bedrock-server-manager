import { app, BrowserWindow, session, shell } from 'electron'
import { join } from 'node:path'
import { RegistryService } from './services/registry-service'
import { AppController } from './services/app-controller'
import { PackCatalogService } from './services/pack-catalog-service'
import { BackupService } from './services/backup-service'
import { registerIpc } from './ipc/register-ipc'
import { normalizeDevRendererUrl } from './ipc/register-ipc'
import { resolveAppPaths } from './services/app-paths'
import { discoverMinecraftRoots } from './services/minecraft-discovery-service'
import { KnownPlayerService } from './services/known-player-service'

app.setAppUserModelId('ru.tunyx.bedrockservers')
const isolatedTestRun = !app.isPackaged && Boolean(process.env.BEDROCK_MANAGER_TEST_USER_DATA?.trim())
if (!isolatedTestRun && !app.requestSingleInstanceLock()) app.quit()

let mainWindow: BrowserWindow | undefined
async function createWindow(): Promise<void> {
  const testRoot = isolatedTestRun ? process.env.BEDROCK_MANAGER_TEST_USER_DATA?.trim() : undefined
  const userDataRoot = testRoot || app.getPath('userData')
  const localAppDataRoot = testRoot ? join(testRoot, 'local-app-data') : process.env.LOCALAPPDATA
  const roamingAppDataRoot = testRoot ? join(testRoot, 'roaming-app-data') : process.env.APPDATA
  const paths = resolveAppPaths({ userDataRoot, localAppDataRoot })
  const discoveredMinecraft = await discoverMinecraftRoots({ localAppDataRoot, roamingAppDataRoot })
  const minecraftRoots = discoveredMinecraft.map((root) => root.path)
  const controller = new AppController(
    new RegistryService(paths.registryFile, { defaultServersRoot: paths.defaultServersRoot, defaultBackupRoot: paths.defaultBackupRoot, minecraftRoots }),
    new PackCatalogService(minecraftRoots),
    new BackupService(paths.defaultBackupRoot),
    undefined,
    undefined,
    {
      defaultServersRoot: paths.defaultServersRoot,
      knownPlayers: new KnownPlayerService(join(paths.localDataRoot, 'known-players.json')),
      trashItem: (path) => shell.trashItem(path)
    }
  )
  await controller.initialize()
  mainWindow = new BrowserWindow({
    width: 1120, height: 720, minWidth: 920, minHeight: 620, show: false, backgroundColor: '#101210',
    title: 'Bedrock Серверы', titleBarStyle: 'hidden', titleBarOverlay: { color: '#151815', symbolColor: '#f1f4ef', height: 56 },
    icon: join(__dirname, '../../resources/icon.ico'),
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, devTools: !app.isPackaged }
  })
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => console.error(`Preload failed: ${preloadPath}`, error))
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  const devRendererUrl = app.isPackaged ? undefined : normalizeDevRendererUrl(process.env.ELECTRON_RENDERER_URL)
  registerIpc(mainWindow, controller, devRendererUrl)
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  if (devRendererUrl) await mainWindow.loadURL(devRendererUrl)
  else await mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(createWindow)
app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus() } })
app.on('window-all-closed', () => app.quit())
