import { join } from 'node:path'
import { app, dialog, session, shell } from 'electron'
import { scrubProfileCredentials } from './credential-scrub'
import { LOCAL_PROFILE_DIR } from './profile'
import {
  createBlockLog,
  installElectronEgressGuard,
  installNodeEgressGuard,
  pinChildProxyEnv,
  type ElectronEgressDeps,
} from './egress-guard'

/**
 * Local-only fork: installs the egress guard as a side effect of being
 * imported. `apps/shell/src/main/index.ts` imports this module first, so the
 * guard is in place before any other module runs. See docs/local-only-fork.md.
 */

// The packaged fork never shares a profile with an official GenOffice install.
// Unpacked runs keep upstream's GenOffice-Dev / GENOFFICE_USER_DATA handling.
if (app.isPackaged) app.setPath('userData', join(app.getPath('appData'), LOCAL_PROFILE_DIR))

// resolved per write: the unpacked userData override in index.ts runs after this module
const report = createBlockLog(() => join(app.getPath('userData'), 'egress-blocked.log'))

installNodeEgressGuard(report)
pinChildProxyEnv(process.env)
installElectronEgressGuard({ app, session, shell, dialog } as unknown as ElectronEgressDeps, report)

// registered before index.ts's whenReady work, so stored keys are gone before
// any editor reads its settings
app.once('ready', () => {
  const removed = scrubProfileCredentials(app.getPath('userData'))
  if (removed > 0) console.warn(`[local-only] removed ${removed} stored cloud credential(s)`)
})
