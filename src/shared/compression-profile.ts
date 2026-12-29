import type { CompactionSettings, CompactionChange } from './compaction.ts'

export type CompressionProfile = 'verified' | 'classic'
export type CompressionPreferences = CompactionSettings & { profile?: CompressionProfile }
export type CompressionChange = CompactionChange & { profile?: CompressionProfile | null }

export function isCompressionProfile(value: unknown): value is CompressionProfile {
  return value === 'verified' || value === 'classic'
}

// An explicit rollback also disables experimental flags in the launch environment.
export function compressionFlags(settings: CompressionPreferences, inherited?: string): string | undefined {
  if (settings.profile === 'classic') return undefined
  if (settings.profile === 'verified') return 'stable-truth,stable-schema-retry,decision-focus'
  return inherited
}
