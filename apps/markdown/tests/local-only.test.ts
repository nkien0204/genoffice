import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isImageHostUsable, uploadImageToHost } from '../src/main/image-host'
import type { ImageHostConfig } from '../src/shared/ipc'

/** Local-only fork: pasted images are never uploaded to an image host. */

describe('image hosting in the local-only build', () => {
  const config = { kind: 'smms', token: 't' } as unknown as ImageHostConfig

  beforeEach(() => vi.stubEnv('GENOFFICE_TEST_LOCAL_ONLY', '1'))
  afterEach(() => vi.unstubAllEnvs())

  it('reports no usable host and refuses to upload', async () => {
    const fetchImpl = vi.fn()
    expect(isImageHostUsable(config)).toBe(false)
    const result = await uploadImageToHost(config, {
      bytes: Buffer.from([1, 2, 3]),
      ext: 'png',
      fetchImpl,
    })
    expect(result.ok).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
