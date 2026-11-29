import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isLoopbackHost } from './allowlist'

/**
 * Local-only fork: removes stored cloud credentials from the profile's
 * settings files on every launch. Cloud providers, Genspark, search and image
 * hosts are unreachable in this build, so their keys have no use here and are
 * only a liability if the profile is copied or backed up. Credentials for an
 * endpoint on this machine (a custom AI endpoint or reranker whose base URL is
 * loopback) are kept. See docs/local-only-fork.md.
 *
 * `~/.genoffice/auth.json` (the Genspark sign-in) is deliberately not touched:
 * it is shared with other GenOffice installs and the CLI, and this build
 * never reads it.
 */

/** Settings files in the profile folder that can hold credentials. */
export const CREDENTIAL_FILES = ['ai-settings.json', 'app-settings.json', 'markdown-settings.json']

/** Property names whose string value is a credential. */
const SECRET_NAME = /(api[-_]?key|access[-_]?key[-_]?id|secret[a-z]*key|secret|token|password)$/i
/** Property names whose object value maps endpoints to credentials. */
const SECRET_MAP_NAME = /^(keys|apiKeys)$/i
const BASE_URL_NAME = /^(baseUrl|customBaseUrl|endpoint|url)$/i

function isLocalEndpoint(record: Record<string, unknown>): boolean {
  for (const [name, value] of Object.entries(record)) {
    if (!BASE_URL_NAME.test(name) || typeof value !== 'string' || !value.trim()) continue
    try {
      return isLoopbackHost(new URL(value).hostname)
    } catch {
      return false
    }
  }
  return false
}

export interface ScrubResult<T> {
  value: T
  removed: number
}

/** Returns a copy of `value` without cloud credentials, and how many were removed. */
export function scrubCredentials<T>(value: T): ScrubResult<T> {
  let removed = 0
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk)
    if (!node || typeof node !== 'object') return node
    const record = node as Record<string, unknown>
    const local = isLocalEndpoint(record)
    const out: Record<string, unknown> = {}
    for (const [name, child] of Object.entries(record)) {
      if (!local && typeof child === 'string' && child !== '' && SECRET_NAME.test(name)) {
        removed++
        continue
      }
      if (!local && SECRET_MAP_NAME.test(name) && child && typeof child === 'object') {
        const kept: Record<string, unknown> = {}
        for (const [id, secret] of Object.entries(child as Record<string, unknown>)) {
          if (typeof secret === 'string' && secret !== '') {
            removed++
            kept[id] = ''
          } else {
            kept[id] = secret
          }
        }
        out[name] = kept
        continue
      }
      out[name] = walk(child)
    }
    return out
  }
  const scrubbed = walk(value) as T
  return { value: scrubbed, removed }
}

/**
 * Scrubs each credential file in `profileDir`, rewriting (atomically) only the
 * files that changed. Unreadable or non-JSON files are left alone.
 */
export function scrubProfileCredentials(profileDir: string): number {
  let total = 0
  for (const name of CREDENTIAL_FILES) {
    const path = join(profileDir, name)
    if (!existsSync(path)) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      continue
    }
    const { value, removed } = scrubCredentials(parsed)
    if (removed === 0) continue
    const tmp = `${path}.local-only.tmp`
    try {
      writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
      renameSync(tmp, path)
      total += removed
    } catch {
      // a locked or read-only file stays as it was; the egress guard still blocks its use
    }
  }
  return total
}
