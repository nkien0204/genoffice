// Local-only fork tripwire (docs/local-only-fork.md): reports network hosts
// that added source lines introduce and that the base tree never contained.
// The runtime egress guard blocks them either way; this check makes a new
// endpoint visible at review time, typically after merging upstream:
//
//   npm run check:no-egress -- --base main     # what the branch adds over main
//   npm run check:no-egress                    # uncommitted changes vs HEAD
//   npm run check:no-egress -- --list          # every host in the tree today
//
// Exit 1 when a new host is found, unless it is listed in
// tools/no-egress-allowlist.json with the reason it is safe.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const args = process.argv.slice(2)
let baseRef = process.env.FORMAT_BASE_REF || ''
let listOnly = false
while (args.length > 0) {
  const arg = args.shift()
  if (arg === '--base') baseRef = args.shift() || ''
  else if (arg === '--list') listOnly = true
  else {
    console.error(`Unexpected argument: ${arg}`)
    process.exit(2)
  }
}
if (/^0+$/.test(baseRef)) baseRef = ''

const SOURCE_SCOPE = /^(apps\/[^/]+\/src|packages\/[^/]+\/src)\/.+\.(ts|tsx|js|mjs|cjs|html)$/
const EXCLUDED = /\/(tests?|__tests__|i18n|vendor)\//
const PATHSPECS = [':(glob)apps/*/src/**', ':(glob)packages/*/src/**']
const URL_HOST = /\b(?:https?|wss?):\/\/([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*)/

/** Hosts that never carry traffic: XML namespaces, schema ids, reserved names. */
const INERT_HOST =
  /^(schemas\.openxmlformats\.org|schemas\.microsoft\.com|purl\.org|purl\.oclc\.org|www\.w3\.org|ns\.adobe\.com|.*\.example(\.(com|org|net))?|example\.(com|org|net)|.*\.(invalid|test|localhost))$/i

function git(commandArgs, { allowFailure = false } = {}) {
  const result = spawnSync('git', commandArgs, {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  if (result.error) {
    console.error(`git ${commandArgs[0]} failed: ${result.error.message}`)
    process.exit(1)
  }
  if (result.status !== 0 && !allowFailure) process.exit(result.status ?? 1)
  return result
}

const repoRoot = git(['rev-parse', '--show-toplevel']).stdout.trim()

function hostsIn(text) {
  const hosts = []
  for (const match of text.matchAll(URL_HOST)) {
    const host = match[1].toLowerCase().replace(/\.$/, '')
    if (!INERT_HOST.test(host)) hosts.push(host)
  }
  return hosts
}

function inScope(path) {
  return SOURCE_SCOPE.test(path) && !EXCLUDED.test(`/${path}`)
}

/** Every host mentioned in the source scope of `ref` (or the working tree). */
function treeHosts(ref) {
  const grepArgs = ['grep', '-I', '-o', '-E', '(https?|wss?)://[A-Za-z0-9.-]+']
  if (ref) grepArgs.push(ref)
  const out = git([...grepArgs, '--', ...PATHSPECS], { allowFailure: true }).stdout
  const hosts = new Map()
  for (const line of out.split('\n')) {
    // `<ref>:<path>:<match>` or `<path>:<match>`
    const parts = line.split(':')
    if (parts.length < 2) continue
    const match = parts.slice(ref ? 2 : 1).join(':')
    const path = ref ? parts[1] : parts[0]
    if (!inScope(path)) continue
    for (const host of hostsIn(match)) {
      if (!hosts.has(host)) hosts.set(host, path)
    }
  }
  return hosts
}

function loadAllowlist() {
  const file = join(repoRoot, 'tools', 'no-egress-allowlist.json')
  if (!existsSync(file)) return new Map()
  const entries = JSON.parse(readFileSync(file, 'utf8'))
  return new Map(entries.map((e) => [String(e.host).toLowerCase(), String(e.reason)]))
}

if (listOnly) {
  const hosts = [...treeHosts('').entries()].sort(([a], [b]) => a.localeCompare(b))
  for (const [host, firstFile] of hosts) console.log(`${host}\t${firstFile}`)
  console.log(`${hosts.length} host(s) referenced under apps/*/src and packages/*/src.`)
  process.exit(0)
}

let diffArgs = ['HEAD']
let known
if (baseRef) {
  const verification = git(['rev-parse', '--verify', `${baseRef}^{commit}`], { allowFailure: true })
  if (verification.status === 0) {
    diffArgs = [`${baseRef}...HEAD`]
    known = treeHosts(git(['merge-base', baseRef, 'HEAD']).stdout.trim())
  } else {
    console.warn(`no-egress base ${baseRef} is not available; checking changes against HEAD.`)
  }
}
known ??= treeHosts('HEAD')

const allow = loadAllowlist()
const found = new Map()
const out = git(['diff', '-U0', ...diffArgs, '--', ...PATHSPECS]).stdout
let file = null
let newLine = 0
for (const line of out.split('\n')) {
  if (line.startsWith('+++ ')) {
    const path = line.startsWith('+++ b/') ? line.slice(6) : null
    file = path && inScope(path) ? path : null
  } else if (line.startsWith('@@')) {
    const m = /\+(\d+)/.exec(line)
    newLine = m ? Number(m[1]) : 0
  } else if (file && line.startsWith('+')) {
    const text = line.slice(1)
    if (!COMMENT_LINE.test(text)) {
      for (const host of hostsIn(text)) {
        if (known.has(host) || allow.has(host) || found.has(host)) continue
        found.set(host, `${file}:${newLine}`)
      }
    }
    newLine++
  }
}

if (found.size === 0) {
  console.log('No new network hosts in source changes.')
  process.exit(0)
}
console.error('New network hosts in source changes (blocked at runtime by the egress guard):')
for (const [host, where] of found) console.error(`  ${host}  ${where}`)
console.error(
  'Review each one. If the feature should stay off, gate it at a `// local-only:` seam; ' +
    'if the host is safe (never contacted), add it to tools/no-egress-allowlist.json with a reason.',
)
process.exit(1)
