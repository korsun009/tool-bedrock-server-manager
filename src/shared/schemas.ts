import { z } from 'zod'

const uuid = z.string().uuid()
const versionTuple = z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().nonnegative()])
const packUuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Invalid Bedrock pack UUID')
const semanticVersionString = z.string().regex(/^\d+\.\d+\.\d+$/).transform((value) => value.split('.').map(Number) as [number, number, number])
const manifestVersion = z.union([versionTuple, semanticVersionString])
const packDependencySchema = z.object({ uuid: packUuid, version: manifestVersion.optional() })
const moduleDependencySchema = z.object({
  module_name: z.string().trim().min(1),
  version: z.union([versionTuple, z.string().trim().min(1)]).optional()
})
const absoluteWindowsPath = z.string().min(3).refine((value) => /^[a-zA-Z]:[\\/]/.test(value) || /^\\\\[^\\]+\\[^\\]+/.test(value), 'Нужен абсолютный путь Windows')

export const serverProfileSchema = z.object({
  id: uuid,
  name: z.string().trim().min(1).max(80),
  rootPath: absoluteWindowsPath,
  executablePath: absoluteWindowsPath,
  levelName: z.string().trim().min(1).max(128),
  port: z.number().int().min(1).max(65535),
  portV6: z.number().int().min(1).max(65535),
  host: z.string().trim().max(253).default(''),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  createdAt: z.string().datetime().optional()
})

export const registrySchema = z.object({
  version: z.literal(1),
  servers: z.array(serverProfileSchema).default([]),
  selectedServerId: uuid.optional(),
  minecraftRoot: absoluteWindowsPath.optional()
})

export const packManifestSchema = z.object({
  format_version: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  header: z.object({
    name: z.string().min(1),
    description: z.string().optional().default(''),
    uuid: packUuid,
    version: manifestVersion
  }),
  modules: z.array(z.object({
    type: z.enum(['resources', 'data', 'script', 'world_template', 'skin_pack']).or(z.string()),
    uuid: packUuid,
    version: manifestVersion
  })).min(1),
  dependencies: z.array(z.union([packDependencySchema, moduleDependencySchema])).optional().default([])
})

export const serverIdRequestSchema = z.object({ serverId: uuid })
export const serverCommandRequestSchema = serverIdRequestSchema.extend({
  command: z.string().trim().min(1).max(256).refine((value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value), 'Недопустимые управляющие символы')
})
export const addServerRequestSchema = z.object({ rootPath: absoluteWindowsPath, name: z.string().trim().min(1).max(80), host: z.string().trim().max(253).default('') })
export const createServerRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  host: z.string().trim().max(253).default(''),
  templateServerId: uuid,
  placement: z.enum(['standard', 'custom']),
  parentPath: absoluteWindowsPath.optional()
}).superRefine((value, context) => {
  if (value.placement === 'custom' && !value.parentPath) context.addIssue({ code: 'custom', path: ['parentPath'], message: 'Выберите папку для сервера' })
})
const packIdentifier = z.string().trim().min(1).max(512)
export const packImportRequestSchema = serverIdRequestSchema.extend({ packId: packIdentifier })
export const togglePackRequestSchema = serverIdRequestSchema.extend({ packId: packIdentifier, kind: z.enum(['resource', 'behavior']), enabled: z.boolean() })
export const reorderPacksRequestSchema = serverIdRequestSchema.extend({ kind: z.enum(['resource', 'behavior']), orderedPackIds: z.array(packIdentifier).max(1000) })
const allowlistPlayerSchema = z.object({ name: z.string().trim().min(1).max(64), xuid: z.string().regex(/^[0-9]+$/).optional(), ignoresPlayerLimit: z.boolean().optional() })
const permissionPlayerSchema = z.object({ xuid: z.string().regex(/^[0-9]+$/), permission: z.enum(['visitor', 'member', 'operator']) })
export const playersSaveRequestSchema = serverIdRequestSchema.extend({ value: z.object({ allowlist: z.array(allowlistPlayerSchema).max(10_000), permissions: z.array(permissionPlayerSchema).max(10_000) }) })
export const settingsSaveRequestSchema = serverIdRequestSchema.extend({ value: z.record(z.string().max(128), z.string().max(4096)) })
export const endpointRequestSchema = serverIdRequestSchema.extend({
  host: z.string().trim().max(253).refine((value) => value === '' || /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/.test(value), 'Некорректный домен'),
  port: z.number().int().min(1).max(65535), portV6: z.number().int().min(1).max(65535)
})

export type ServerProfile = z.infer<typeof serverProfileSchema>
export type Registry = z.infer<typeof registrySchema>
export type PackManifest = z.infer<typeof packManifestSchema>

export type PackReference = { uuid: string; version?: [number, number, number] }
export type PackModuleDependency = { moduleName: string; version?: [number, number, number] | string }
export type PackCategory = 'resource' | 'addon' | 'technical'
export type PackScope = 'shared' | 'world'
export type PackScanDiagnostic = {
  code: 'invalid-manifest' | 'unreadable-root' | 'depth-limit' | 'symlink-skipped'
  path: string
  message: string
}

export type PackInfo = {
  id: string
  variantId: string
  familyId: string
  name: string
  description: string
  version: [number, number, number]
  kind: 'resource' | 'behavior'
  category: PackCategory
  scope: PackScope
  rootPath: string
  source: 'server' | 'minecraft' | 'archive'
  iconDataUrl?: string
  dependencies: string[]
  packDependencies: PackReference[]
  moduleDependencies: PackModuleDependency[]
  enabled?: boolean
  order?: number
  subpack?: string
}

export type ProcessState = 'stopped' | 'starting' | 'running' | 'stopping' | 'crashed' | 'external'
export type ServerRuntime = { state: ProcessState; pid?: number; startedAt?: string; players: string[] }
export type ServerOverview = ServerProfile & { runtime: ServerRuntime; endpoint: string; version?: string }
