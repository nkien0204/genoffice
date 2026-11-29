/**
 * Local-only fork: Settings sections that stay hidden (Genspark account and
 * the AI model / media providers). See docs/local-only-fork.md.
 */
import type { SectionId } from './SettingsModal'

/**
 * On in the app; off under Vitest so upstream's Settings tests run unchanged,
 * unless a fork test sets GENOFFICE_TEST_LOCAL_ONLY=1. Same rule as
 * `localOnly()` in packages/ai-provider/src/local-only.ts, which the renderer
 * cannot import (that package index pulls in Node modules).
 */
function localOnly(): boolean {
  const env = typeof process === 'undefined' ? undefined : process.env
  if (env?.VITEST && env.GENOFFICE_TEST_LOCAL_ONLY !== '1') return false
  return true
}

const HIDDEN: readonly SectionId[] = ['account', 'aiModel', 'aiMedia']

export function isHiddenSection(id: SectionId): boolean {
  return localOnly() && HIDDEN.includes(id)
}

/** A request for a hidden section opens General instead. */
export function localOnlySection(id: SectionId): SectionId {
  return isHiddenSection(id) ? 'general' : id
}
