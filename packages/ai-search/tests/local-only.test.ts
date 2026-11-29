import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  gskApiKey,
  hasGskAuth,
  imageSearch,
  resolveGskEntry,
  startGenofficeLogin,
  webSearch,
} from '../src'

/**
 * Local-only fork gates in ai-search: no Genspark key, CLI or sign-in, and no
 * web or image search backend, so nothing here can reach the network.
 */

describe('local-only gates', () => {
  const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))

  beforeEach(() => {
    vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1')
    vi.stubEnv('GSK_API_KEY', 'should-be-ignored')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockClear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('has no Genspark key, CLI or sign-in', () => {
    expect(gskApiKey()).toBe('')
    expect(resolveGskEntry()).toBeNull()
    expect(hasGskAuth()).toBe(false)
    expect(startGenofficeLogin()).toBe(false)
  })

  it('returns no web or image results without calling any backend', async () => {
    const web = await webSearch('genoffice', 5, { serperKey: 'k', tavilyKey: 'k' } as never)
    expect(web).toMatchObject({ results: [], method: 'error' })
    const images = await imageSearch('genoffice', 5)
    expect(images).toMatchObject({ images: [], method: 'error' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
