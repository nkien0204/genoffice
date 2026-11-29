/**
 * Local-only fork: profile folder of the packaged app, under the OS app-data
 * directory. Must match LOCAL_PROFILE_DIR in
 * packages/ai-provider/src/local-only.ts, which the CLI uses to find the app
 * (pinned by apps/shell/tests/local-only-gates.test.ts). Kept separate so
 * install.ts can use it without loading that package before the guard runs.
 */
export const LOCAL_PROFILE_DIR = 'GenOffice-Local'
