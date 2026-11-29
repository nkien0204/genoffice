import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalOnlyError } from '@genoffice/ai-provider'
import { fetchTransport } from '../src/main/file-index/decider'
import { isHiddenSection, localOnlySection } from '../src/renderer/src/local-only'

/** Local-only fork gates owned by the shell (docs/local-only-fork.md). */

describe('search reranking', () => {
  const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))

  beforeEach(() => {
    vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockClear()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('refuses hosted rerankers and keeps local servers', async () => {
    const signal = new AbortController().signal
    await expect(
      fetchTransport('https://api.typesafe.ai/v1/systemone', '{}', 'key', signal),
    ).rejects.toBeInstanceOf(LocalOnlyError)
    expect(fetchMock).not.toHaveBeenCalled()
    await fetchTransport('http://127.0.0.1:8080/v1/decisions', '{}', '', signal)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('Settings sections', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('hides the account and AI sections and opens General instead', () => {
    vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1')
    for (const id of ['account', 'aiModel', 'aiMedia'] as const) {
      expect(isHiddenSection(id)).toBe(true)
      expect(localOnlySection(id)).toBe('general')
    }
    expect(localOnlySection('about')).toBe('about')
  })

  it('leaves every section visible to upstream tests', () => {
    expect(isHiddenSection('aiModel')).toBe(false)
  })
})

describe('AI surfaces stylesheet', () => {
  const ui = join(__dirname, '../../../packages/ui/src')

  it('is imported first by tokens.css, which every renderer loads', () => {
    const tokens = readFileSync(join(ui, 'tokens.css'), 'utf8')
    const firstRule = tokens.split('\n').find((line) => line.startsWith('@'))
    expect(firstRule).toBe("@import './local-only.css';")
  })

  it('hides the panel, rail, ribbon entries and tagged elements', () => {
    const css = readFileSync(join(ui, 'local-only.css'), 'utf8')
    for (const selector of [
      '.copilot',
      '.ai-dock',
      '.ai-rail',
      '.ai-entry',
      "[data-local-only='ai']",
    ]) {
      expect(css).toContain(selector)
    }
  })
})
