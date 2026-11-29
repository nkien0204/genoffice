import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LOCAL_ONLY_ERROR_CODE,
  LocalOnlyError,
  assertLoopbackUrl,
  isLoopbackUrl,
  localOnly,
} from '../src/local-only'
import { aiFetch } from '../src/fetch'

/**
 * Local-only fork gates (src/local-only.ts). Off under Vitest by default so
 * upstream tests run unchanged; GENOFFICE_TEST_LOCAL_ONLY=1 turns them on.
 */

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('localOnly switch', () => {
  it('is off in plain test runs and on when a fork test asks', () => {
    expect(localOnly()).toBe(false)
    vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1')
    expect(localOnly()).toBe(true)
  })

  it('is on outside Vitest', () => {
    vi.stubEnv('VITEST', '')
    expect(localOnly()).toBe(true)
  })
})

describe('loopback URLs', () => {
  it('accepts this machine only', () => {
    for (const url of [
      'http://localhost:11434/v1/chat/completions',
      'http://127.0.0.1:1234/v1',
      'https://[::1]:8443/v1',
      'ws://127.0.0.2:9000',
    ]) {
      expect(isLoopbackUrl(url), url).toBe(true)
    }
    for (const url of [
      'https://api.openai.com/v1',
      'http://192.168.1.20:11434/v1',
      'http://localhost.example.com/v1',
      'file:///etc/hosts',
      'not a url',
    ]) {
      expect(isLoopbackUrl(url), url).toBe(false)
    }
  })

  it('assertLoopbackUrl throws only while the switch is on', () => {
    expect(() => assertLoopbackUrl('https://api.anthropic.com/v1/messages')).not.toThrow()
    vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1')
    expect(() => assertLoopbackUrl('https://api.anthropic.com/v1/messages')).toThrow(LocalOnlyError)
    expect(() => assertLoopbackUrl('http://localhost:11434/v1')).not.toThrow()
  })
})

describe('aiFetch', () => {
  const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))

  beforeEach(() => {
    fetchMock.mockClear()
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1')
  })

  it('refuses a cloud provider before any request is made', async () => {
    await expect(
      aiFetch('https://api.openai.com/v1/chat/completions', { method: 'POST' }),
    ).rejects.toMatchObject({ code: LOCAL_ONLY_ERROR_CODE })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('lets a local model server through', async () => {
    const res = await aiFetch('http://127.0.0.1:11434/v1/chat/completions', { method: 'POST' })
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
