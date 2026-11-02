import { z } from 'zod'
import { serverProfileSchema, type Registry } from '../../shared/schemas'

const absoluteWindowsPath = z.string().min(3).refine((value) => /^[a-zA-Z]:[\\/]/.test(value) || /^\\\\[^\\]+\\[^\\]+/.test(value), 'Нужен абсолютный путь Windows')
const registryV1Schema = z.object({
  version: z.literal(1),
  servers: z.array(serverProfileSchema).default([]),
  selectedServerId: z.string().uuid().optional(),
  minecraftRoot: absoluteWindowsPath.optional()
})

export const registrySettingsV2Schema = z.object({
  defaultServersRoot: absoluteWindowsPath.optional(),
  defaultBackupRoot: absoluteWindowsPath.optional(),
  minecraftRoots: z.array(absoluteWindowsPath).default([])
})

export const registryFileV2Schema = z.object({
  version: z.literal(2),
  servers: z.array(serverProfileSchema).default([]),
  selectedServerId: z.string().uuid().optional(),
  minecraftRoot: absoluteWindowsPath.optional(),
  settings: registrySettingsV2Schema.default({ minecraftRoots: [] })
})

export type RegistryDefaults = {
  defaultServersRoot?: string
  defaultBackupRoot?: string
  minecraftRoots?: string[]
}
export type RegistryFileV2 = z.infer<typeof registryFileV2Schema>

function defaultsSettings(defaults: RegistryDefaults): RegistryFileV2['settings'] {
  return registrySettingsV2Schema.parse({
    defaultServersRoot: defaults.defaultServersRoot,
    defaultBackupRoot: defaults.defaultBackupRoot,
    minecraftRoots: defaults.minecraftRoots ?? []
  })
}

export function emptyRegistryFile(defaults: RegistryDefaults = {}): RegistryFileV2 {
  return registryFileV2Schema.parse({ version: 2, servers: [], settings: defaultsSettings(defaults) })
}

export function migrateRegistryDocument(raw: unknown, defaults: RegistryDefaults = {}): { file: RegistryFileV2; migrated: boolean } {
  const version = z.object({ version: z.number().int() }).parse(raw).version
  if (version === 2) {
    const file = registryFileV2Schema.parse(raw)
    return {
      file: registryFileV2Schema.parse({
        ...file,
        settings: {
          ...defaultsSettings(defaults),
          ...file.settings,
          minecraftRoots: file.settings.minecraftRoots
        }
      }),
      migrated: false
    }
  }
  const legacy = registryV1Schema.parse(raw)
  return {
    file: registryFileV2Schema.parse({
      version: 2,
      servers: legacy.servers,
      selectedServerId: legacy.selectedServerId,
      minecraftRoot: legacy.minecraftRoot,
      settings: {
        ...defaultsSettings(defaults),
        minecraftRoots: legacy.minecraftRoot ? [legacy.minecraftRoot] : defaults.minecraftRoots ?? []
      }
    }),
    migrated: true
  }
}

export function toControllerRegistry(file: RegistryFileV2): Registry {
  return registryV1Schema.parse({
    version: 1,
    servers: file.servers,
    selectedServerId: file.selectedServerId,
    minecraftRoot: file.minecraftRoot
  }) as Registry
}

export function mergeControllerRegistry(file: RegistryFileV2, registry: Registry): RegistryFileV2 {
  const valid = registryV1Schema.parse(registry)
  return registryFileV2Schema.parse({
    ...file,
    servers: valid.servers,
    selectedServerId: valid.selectedServerId,
    minecraftRoot: valid.minecraftRoot
  })
}
