import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { screenshotPath, waitForPageWithUrl } from './helpers'

/**
 * Local-only fork (docs/local-only-fork.md): every editor opens a real file
 * with no AI panel, rail, ribbon entry or Ask AI control on screen, the home
 * screen has no Ask AI or Genspark account entries, and the session leaves
 * no blocked-connection record behind. Run after `npm run build:all`.
 */

const AI_SURFACES = [
  '.copilot',
  '.ai-dock',
  '.ai-rail',
  '.ai-entry',
  '.ai-ask-trigger',
  '.stage-ai-bar',
  '.qa-name-with-ai',
  '.star-prompt',
  '[data-local-only="ai"]',
].join(', ')

const FILES = {
  docs: resolve(__dirname, 'assets/justify-pagegap-fr.docx'),
  sheets: resolve(__dirname, '../apps/shell/build/shell-new/blank.xlsx'),
  slides: resolve(__dirname, '../packages/pptx-engine/tests/fixtures/01_standard_business.pptx'),
  pdf: resolve(__dirname, '../apps/pdf/tests/fixtures/plain-sample.pdf'),
}

interface Launched {
  app: ElectronApplication
  page: Page
  userDataDir: string
}

/**
 * The shared e2e launcher minus the screencast: Playwright's Electron video
 * recording hangs the launch on recent macOS, and these checks need none.
 */
async function launch(openFile?: string): Promise<Launched> {
  const userDataDir = await mkdtemp(join(tmpdir(), 'genoffice-local-only-'))
  await writeFile(join(userDataDir, 'app-settings.json'), JSON.stringify({ onboardingSeen: true }))
  const shellDir = resolve(__dirname, '../apps/shell')
  const executablePath = createRequire(join(shellDir, 'package.json'))('electron') as string
  const { ELECTRON_RUN_AS_NODE: _runAsNode, ...hostEnv } = process.env
  const switches = process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []
  const app = await electron.launch({
    executablePath,
    args: [...switches, shellDir, ...(openFile ? [openFile] : [])],
    env: {
      ...(hostEnv as Record<string, string>),
      GENOFFICE_USER_DATA: userDataDir,
      GENOFFICE_NO_SPARE_VIEW: '1',
      GENOFFICE_LANG: 'en',
    },
  })
  const page = await app.firstWindow()
  return { app, page, userDataDir }
}

async function close(launched: Launched): Promise<void> {
  // answer "Don't Save" to any close prompt, then force-kill if close hangs
  await launched.app
    .evaluate(({ dialog }) => {
      dialog.showMessageBox = (async () => ({ response: 1, checkboxChecked: false })) as never
      dialog.showMessageBoxSync = (() => 1) as never
    })
    .catch(() => {})
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    launched.app.close(),
    new Promise<void>((done) => {
      timer = setTimeout(() => {
        launched.app.process().kill('SIGKILL')
        done()
      }, 20_000)
    }),
  ])
  clearTimeout(timer)
}

async function visibleAiSurfaces(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`)
  }, AI_SURFACES)
}

test.describe('local-only build hides every AI surface', () => {
  test('home screen and settings', async () => {
    test.setTimeout(120_000)
    const launched = await launch()
    try {
      await expect(launched.page.locator('.quick-card').first()).toBeVisible({ timeout: 30_000 })
      expect(await visibleAiSurfaces(launched.page)).toEqual([])
      await launched.page.getByRole('button', { name: 'Settings', exact: true }).click()
      const sections = await launched.page.locator('.set-nav-item').allInnerTexts()
      expect(sections.join('|')).not.toMatch(/Account|AI model|Media/i)
      await expect(launched.page.getByText('AI sidebar position')).toBeHidden()
      expect(await visibleAiSurfaces(launched.page)).toEqual([])
      await launched.page.screenshot({ path: screenshotPath('local-only-settings') })
    } finally {
      await close(launched)
    }
  })

  for (const [app, file] of Object.entries(FILES)) {
    test(`${app} editor`, async () => {
      test.skip(!existsSync(file), `fixture missing: ${file}`)
      test.setTimeout(120_000)
      const launched = await launch(file)
      try {
        const editor = await waitForPageWithUrl(launched.app, `://${app}/`, 60_000)
        await editor.waitForTimeout(4_000)
        expect(await visibleAiSurfaces(editor)).toEqual([])
        await editor.screenshot({ path: screenshotPath(`local-only-${app}`) })
        const log = join(launched.userDataDir, 'egress-blocked.log')
        expect(existsSync(log) ? await readFile(log, 'utf8') : '').toBe('')
      } finally {
        await close(launched)
      }
    })
  }

  for (const [app, ext, body] of [
    ['markdown', 'md', '# Local only\n\nNo AI here.\n'],
    ['html', 'html', '<!doctype html><title>Local</title><h1>Local only</h1>'],
  ] as const) {
    test(`${app} editor`, async () => {
      test.setTimeout(120_000)
      const dir = await mkdtemp(join(tmpdir(), 'genoffice-local-only-'))
      const file = join(dir, `sample.${ext}`)
      await writeFile(file, body)
      const launched = await launch(file)
      try {
        const editor = await waitForPageWithUrl(launched.app, `://${app}/`, 60_000)
        await editor.waitForTimeout(4_000)
        expect(await visibleAiSurfaces(editor)).toEqual([])
        await editor.screenshot({ path: screenshotPath(`local-only-${app}`) })
      } finally {
        await close(launched)
      }
    })
  }
})
