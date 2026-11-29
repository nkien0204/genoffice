import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { genofficeUserDataDir } from '../src/gui'

/** Local-only fork: the CLI finds the fork's own profile folder, not the official one. */

describe('CLI profile lookup in the local-only build', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('points at GenOffice-Local', () => {
    vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1')
    const dir = genofficeUserDataDir({ HOME: '/home/u', XDG_CONFIG_HOME: '/home/u/.config' })
    expect(dir.endsWith(join('', 'GenOffice-Local'))).toBe(true)
  })

  it('still honors GENOFFICE_USER_DATA', () => {
    vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1')
    expect(genofficeUserDataDir({ GENOFFICE_USER_DATA: '/tmp/x' })).toBe('/tmp/x')
  })
})
