import { toast } from 'sonner'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'

import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { translate } from '@/i18n/i18n'
import { selectFloatingWorkspacePanelVisible } from '@/store/workspaces/floating/floating-workspace-panel-selector'
import { useAppStore } from '../../../store/index'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../../shared/workspace/identity/floating-workspace-id'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import {
  captureAgentTabLaunchContext,
  type AgentTabLaunchContext
} from '../../../lib/agent-session/launch/pane/agent-tab-launch-context'
import type { TerminalAgentTabShortcut } from './terminal-agent-tab-shortcut'
import { AgentLaunchChoiceCancelled } from '@/lib/agent-session/launch/inventory/host-chat-program-acquisition'

function launchAgentTab(
  worktreeId: string,
  agent: TuiAgent,
  { groupId, focusIntent }: AgentTabLaunchContext
): void {
  launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    focusIntent,
    agent,
    worktreeId,
    groupId,
    launchSource: 'shortcut'
  })
}

/** Keep the pressed pane while the workspace's host resolves its default. */
export function launchAgentTabShortcut(
  worktreeId: string,
  { agent, pendingAgent }: Pick<TerminalAgentTabShortcut, 'agent' | 'pendingAgent'>,
  isTargetCurrent: () => boolean
): void {
  const context = captureAgentTabLaunchContext(worktreeId)
  if (agent) {
    launchAgentTab(worktreeId, agent, context)
    return
  }
  if (!pendingAgent) {
    context.focusIntent.cancel()
    return
  }
  let progress: string | number | undefined
  const timer = setTimeout(() => {
    if (isTargetCurrent()) {
      progress = toast.loading(
        translate('agentLaunch.checkingDefault', 'Checking this workspace’s default agent…')
      )
    }
  }, 1_000)
  void pendingAgent
    .then((settledAgent) => {
      // Why: a slow host probe must not open a tab in a pane (or on a host) the user has since left.
      const targetCurrent = isTargetCurrent()
      if (settledAgent && targetCurrent) {
        launchAgentTab(worktreeId, settledAgent, context)
        return
      }
      context.focusIntent.cancel()
      if (targetCurrent) {
        toast.message(
          translate(
            'auto.components.Terminal.5b2c1a9e44',
            'No agent CLI detected — install one or pick a default agent in Settings.'
          )
        )
      }
    })
    .catch((error: unknown) => {
      context.focusIntent.cancel()
      if (
        isTargetCurrent() &&
        !(error instanceof AgentLaunchChoiceCancelled) &&
        !(error instanceof Error && error.name === 'AbortError')
      ) {
        toast.error(
          translate(
            'agentLaunch.defaultUnavailable',
            'Could not resolve this workspace’s default agent. Try again or choose an agent from the New Tab menu.'
          )
        )
      }
    })
    .finally(() => {
      clearTimeout(timer)
      if (progress !== undefined) {
        toast.dismiss(progress)
      }
    })
}

export function launchFloatingWorkspaceAgentShortcut(
  shortcut: Pick<TerminalAgentTabShortcut, 'agent' | 'pendingAgent'>
): void {
  launchAgentTabShortcut(FLOATING_TERMINAL_WORKTREE_ID, shortcut, () =>
    selectFloatingWorkspacePanelVisible(useAppStore.getState())
  )
}
