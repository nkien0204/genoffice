import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LOCAL_PROFILE_DIR as CLI_PROFILE_DIR } from '@genoffice/ai-provider'
import {
  CREDENTIAL_FILES,
  scrubCredentials,
  scrubProfileCredentials,
} from '../src/main/local-only/credential-scrub'
import { LOCAL_PROFILE_DIR } from '../src/main/local-only/profile'

/** Local-only fork: own profile folder, and no stored cloud credentials in it. */

describe('profile folder', () => {
  it('is the one the CLI looks for, and not the official one', () => {
    expect(LOCAL_PROFILE_DIR).toBe(CLI_PROFILE_DIR)
    expect(LOCAL_PROFILE_DIR).not.toBe('GenOffice')
    expect(LOCAL_PROFILE_DIR).not.toMatch(/\s/)
  })
})

describe('credential scrub', () => {
  it('removes cloud keys and keeps everything else', () => {
    const settings = {
      provider: 'openai',
      maxOutputTokens: 4096,
      providers: {
        openai: { apiKey: 'sk-live', model: 'gpt' },
        anthropic: { apiKey: 'sk-ant', baseUrl: 'https://api.anthropic.com' },
      },
      customEndpoints: [
        { id: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: 'local-key', model: 'llama' },
        { id: 'remote', baseUrl: 'https://llm.example.com/v1', apiKey: 'remote-key' },
      ],
      search: {
        provider: 'serper',
        providers: { serper: { apiKey: 'abc' }, tavily: { apiKey: '' } },
      },
      media: { providers: { stability: { apiKey: 'st' } } },
    }
    const { value, removed } = scrubCredentials(settings)
    expect(removed).toBe(5)
    expect(value.provider).toBe('openai')
    expect(value.maxOutputTokens).toBe(4096)
    expect(value.providers.openai).toEqual({ model: 'gpt' })
    expect(value.providers.anthropic).toEqual({ baseUrl: 'https://api.anthropic.com' })
    expect(value.customEndpoints[0].apiKey).toBe('local-key')
    expect(value.customEndpoints[1]).not.toHaveProperty('apiKey')
    expect(value.search).toEqual({
      provider: 'serper',
      providers: { serper: {}, tavily: { apiKey: '' } },
    })
    expect(value.media.providers.stability).toEqual({})
  })

  it('clears endpoint key maps and image-host tokens', () => {
    const app = {
      fileSearch: { endpoint: 'direct', keys: { direct: 'jev', kev: '' } },
      theme: 'dark',
    }
    const md = { imageHost: { kind: 's3', accessKeyId: 'AK', secretAccessKey: 'SK', bucket: 'b' } }
    expect(scrubCredentials(app).value).toEqual({
      fileSearch: { endpoint: 'direct', keys: { direct: '', kev: '' } },
      theme: 'dark',
    })
    expect(scrubCredentials(md).value).toEqual({ imageHost: { kind: 's3', bucket: 'b' } })
  })

  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('rewrites only the files that held credentials', () => {
    dir = mkdtempSync(join(tmpdir(), 'genoffice-scrub-'))
    const [aiFile, appFile] = CREDENTIAL_FILES
    writeFileSync(join(dir, aiFile), JSON.stringify({ providers: { openai: { apiKey: 'k' } } }))
    const clean = JSON.stringify({ theme: 'light' })
    writeFileSync(join(dir, appFile), clean)
    writeFileSync(join(dir, 'markdown-settings.json'), 'not json')

    expect(scrubProfileCredentials(dir)).toBe(1)
    expect(JSON.parse(readFileSync(join(dir, aiFile), 'utf8'))).toEqual({
      providers: { openai: {} },
    })
    expect(readFileSync(join(dir, appFile), 'utf8')).toBe(clean)
    expect(readFileSync(join(dir, 'markdown-settings.json'), 'utf8')).toBe('not json')
    expect(scrubProfileCredentials(dir)).toBe(0)
  })
})
