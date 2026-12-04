import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import {
  createRuntimeDesktopPairingOffer,
  launchPairedElectronClient
} from '../remote/paired-runtime/client-hosts/paired-electron-client'
import { openNewTabMenu } from '../terminal/layout/terminal-tab-menu'
import { getGoldenStubAgentLaunchEnv, GOLDEN_STUB_READY_MARKER } from './golden-stub-agent'
import { waitForTerminalOutput } from '../terminal/layout/terminal-pane-operations'

test.use({ launchEnv: getGoldenStubAgentLaunchEnv() })

test('new-agent shortcut follows a changed host default without reopening the menu @golden', async ({
  orcaPage
}, testInfo) => {
  // Two isolated Electron clients must finish cold startup and pairing before the shortcut check.
  test.setTimeout(180_000)
  const worktreeId = await orcaPage.evaluate(async () => {
    const store = window.__store!
    await store.getState().updateSettings({
      defaultTuiAgent: 'claude',
      agentDefaultSurface: 'terminal',
      nativeChatProviders: { claude: false, codex: false },
      agentDefaultArgs: { codex: '--keyboard-protocol' },
      agentCmdOverrides: { claude: 'golden-stub-agent', codex: 'golden-stub-agent' }
    })
    return store.getState().activeWorktreeId!
  })
  const client = await launchPairedElectronClient(
    await createRuntimeDesktopPairingOffer(orcaPage),
    testInfo,
    'shortcut-default-host'
  )
  const page = client.page
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.waitForFunction(
      (id) =>
        window.__store
          ?.getState()
          .allWorktrees()
          .some((worktree) => worktree.id === id),
      worktreeId
    )
    await page.evaluate(
      async ({ worktreeId, environmentId }) => {
        const store = window.__store!
        await store.getState().setKeybindingOverride('tab.newAgent', ['Mod+Alt+T'])
        await store.getState().updateSettings({
          defaultTuiAgent: 'claude',
          agentDefaultSurface: 'terminal',
          nativeChatProviders: { claude: false, codex: false }
        })
        store.getState().setActiveView('terminal')
        store.getState().setActiveWorktree(worktreeId, `runtime:${environmentId}`)
      },
      { worktreeId, environmentId: client.environmentId }
    )
    await openNewTabMenu(page)
    await expect(page.getByRole('menuitem', { name: /^Claude(?:\s|$)/ }).first()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)

    // This other client's save cannot notify the paired desktop's preference cache.
    await orcaPage.evaluate(async () => {
      await window.__store!.getState().updateSettings({ defaultTuiAgent: 'codex' })
    })
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Alt+t' : 'Control+Alt+t')
    await expect(page.getByTestId('sortable-tab').filter({ hasText: 'Codex' }).last()).toBeVisible({
      timeout: 30_000
    })
    await waitForTerminalOutput(page, GOLDEN_STUB_READY_MARKER, 30_000)
    await page.screenshot({ path: testInfo.outputPath('remote-default-shortcut.png') })
  } finally {
    await client.dispose()
  }
})
