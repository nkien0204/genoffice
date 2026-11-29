/**
 * Local-only fork: the switches the gated features read. Upstream has no such
 * file; every upstream file that reads it carries a `// local-only:` comment.
 * See docs/local-only-fork.md.
 *
 * No imports, so main processes, renderers and tests can all load it.
 */

/**
 * Whether the gates are on: always in the app. Under Vitest they are off, so
 * upstream's own tests (which stub fetch and call cloud URLs) keep passing
 * unchanged; a fork test turns them on with GENOFFICE_TEST_LOCAL_ONLY=1. The
 * shell's egress guard does not read this and blocks in every environment.
 */
export function localOnly(): boolean {
  const env = typeof process === 'undefined' ? undefined : process.env
  if (env?.VITEST && env.GENOFFICE_TEST_LOCAL_ONLY !== '1') return false
  return true
}

export const LOCAL_ONLY_ERROR_CODE = 'EGENOFFICE_LOCAL_ONLY'

export const LOCAL_ONLY_AI_MESSAGE =
  'This local-only build can only use AI models running on this computer (localhost).'
export const LOCAL_ONLY_SEARCH_MESSAGE =
  'Web and image search are turned off in this local-only build.'
export const LOCAL_ONLY_CLI_MESSAGE =
  'Command-line AI providers are turned off in this local-only build.'
export const LOCAL_ONLY_UPLOAD_MESSAGE = 'Image hosting is turned off in this local-only build.'

export class LocalOnlyError extends Error {
  readonly code = LOCAL_ONLY_ERROR_CODE
  constructor(message: string) {
    super(message)
    this.name = 'LocalOnlyError'
  }
}

const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '::1', '::ffff:127.0.0.1'])

export function isLoopbackHostname(host: string): boolean {
  let h = host.trim().toLowerCase()
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1)
  if (h.endsWith('.')) h = h.slice(0, -1)
  return LOOPBACK_NAMES.has(h) || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)
}

/** true for http(s)/ws(s) URLs on this machine; false for anything else, unparseable included */
export function isLoopbackUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    return /^(https?|wss?):$/.test(url.protocol) && isLoopbackHostname(url.hostname)
  } catch {
    return false
  }
}

/** Throws a LocalOnlyError unless `url` points at this machine. */
export function assertLoopbackUrl(url: string, message: string = LOCAL_ONLY_AI_MESSAGE): void {
  if (localOnly() && !isLoopbackUrl(url)) throw new LocalOnlyError(message)
}

/**
 * Profile folder of the packaged app, under the OS app-data directory. The
 * fork keeps its own, so it never reads settings or stored keys written by an
 * official GenOffice install (whose folder is "GenOffice"). Dev runs keep
 * upstream's "GenOffice-Dev".
 */
export const LOCAL_PROFILE_DIR = 'GenOffice-Local'

export function packagedProfileDirName(): string {
  return localOnly() ? LOCAL_PROFILE_DIR : 'GenOffice'
}
