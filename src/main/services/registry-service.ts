import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Registry } from '../../shared/schemas'
import { emptyRegistryFile, mergeControllerRegistry, migrateRegistryDocument, registrySettingsV2Schema, toControllerRegistry, type RegistryDefaults, type RegistryFileV2 } from './registry-migration'

export class RegistryService {
  private current?: RegistryFileV2
  constructor(private readonly filePath: string, private readonly defaults: RegistryDefaults = {}) {}

  private stamp(): string { return new Date().toISOString().replace(/[:.]/g, '-') }

  private async write(file: RegistryFileV2): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true })
    const temporary = `${this.filePath}.tmp-${process.pid}-${Date.now()}`
    await writeFile(temporary, `${JSON.stringify(file, null, 2)}\n`, 'utf8')
    await rename(temporary, this.filePath)
  }

  async load(): Promise<Registry> {
    let source: string
    try {
      source = await readFile(this.filePath, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.current = emptyRegistryFile(this.defaults)
        await this.write(this.current)
        return toControllerRegistry(this.current)
      }
      throw error
    }

    let result
    try {
      result = migrateRegistryDocument(JSON.parse(source), this.defaults)
    } catch {
      await rename(this.filePath, `${this.filePath}.corrupt-${this.stamp()}`)
      this.current = emptyRegistryFile(this.defaults)
      await this.write(this.current)
      return toControllerRegistry(this.current)
    }

    this.current = result.file
    if (result.migrated) {
      await writeFile(`${this.filePath}.backup-v1-${this.stamp()}`, source, 'utf8')
      await this.write(this.current)
    }
    return toControllerRegistry(this.current)
  }

  async save(registry: Registry): Promise<void> {
    this.current = mergeControllerRegistry(this.current ?? emptyRegistryFile(this.defaults), registry)
    await this.write(this.current)
  }

  getSettings(): RegistryFileV2['settings'] {
    return (this.current ?? emptyRegistryFile(this.defaults)).settings
  }

  async addMinecraftRoot(rootPath: string): Promise<void> {
    const current = this.current ?? emptyRegistryFile(this.defaults)
    const roots = [...current.settings.minecraftRoots]
    if (!roots.some((path) => path.toLocaleLowerCase('en-US') === rootPath.toLocaleLowerCase('en-US'))) roots.push(rootPath)
    this.current = { ...current, settings: registrySettingsV2Schema.parse({ ...current.settings, minecraftRoots: roots }) }
    await this.write(this.current)
  }
}
