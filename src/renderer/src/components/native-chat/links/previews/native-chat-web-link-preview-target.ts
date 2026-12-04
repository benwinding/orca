import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { resolveBrowserLinkSession } from '@/lib/browser/navigation/browser-link-session'
import { resolveOwnerOrLocal } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { getWorkspaceClientCreationActionPolicy } from '@/lib/workspace/creation/surface-policy/client-creation-action-policy'
import { getDefaultBrowserProfileForHost } from '@/store/slices/browser/hosts/browser-host-state'
import type { AppState } from '@/store/types'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'

export type WebLinkPreviewSource = {
  runtimeEnvironmentId: string | null
  worktreeId?: string
  hostId?: ExecutionHostId
}

export type WebLinkPreviewTarget =
  | {
      kind: 'desktop'
      profileId: string | null
      partition: string | null
      orcaProfileId: string | null
    }
  | { kind: 'runtime'; environmentId: string | null }
  | { kind: 'anonymous' }
  | { kind: 'unavailable' }

/** Hovering selects existing browser profiles without creating one. */
export function resolveWebLinkPreviewTarget(
  state: AppState,
  source: WebLinkPreviewSource
): WebLinkPreviewTarget {
  let remote: WebLinkPreviewTarget = {
    kind: 'runtime',
    environmentId: source.runtimeEnvironmentId
  }
  if (isWebClientLocation()) {
    return remote
  }
  if (source.worktreeId) {
    const owner = resolveOwnerOrLocal(state, {
      workspaceId: source.worktreeId,
      hostId: source.hostId
    })
    if (owner.kind !== 'resolved') {
      return { kind: 'unavailable' }
    }
    const environmentId =
      owner.owner.endpoint.kind === 'environment'
        ? owner.owner.endpoint.environmentId
        : source.runtimeEnvironmentId
    if (source.runtimeEnvironmentId && environmentId !== source.runtimeEnvironmentId) {
      return { kind: 'unavailable' }
    }
    remote = { kind: 'runtime', environmentId }
    // A desktop cookie jar cannot stand in for an SSH-routed or server-hosted browser session.
    const browser = getWorkspaceClientCreationActionPolicy(state, source.worktreeId)[
      'managed-browser'
    ]
    if (
      owner.owner.at !== LOCAL_EXECUTION_HOST_ID ||
      (environmentId && (browser.state !== 'enabled' || browser.provider !== 'local-client'))
    ) {
      return environmentId ? remote : { kind: 'anonymous' }
    }
    const profile = resolveBrowserLinkSession(state, source.worktreeId, LOCAL_EXECUTION_HOST_ID, {
      createManagedProfile: false
    })
    if (
      !profile.sessionPartition ||
      (profile.sessionProfileId &&
        !state.browserSessionProfilesByHostId[LOCAL_EXECUTION_HOST_ID]?.some(
          (candidate) => candidate.id === profile.sessionProfileId
        ))
    ) {
      return { kind: 'unavailable' }
    }
    return {
      kind: 'desktop',
      profileId: profile.sessionProfileId,
      partition: profile.sessionPartition,
      orcaProfileId: state.activeOrcaProfileId ?? null
    }
  }
  if (source.runtimeEnvironmentId) {
    return remote
  }
  return {
    kind: 'desktop',
    profileId: getDefaultBrowserProfileForHost(state, LOCAL_EXECUTION_HOST_ID),
    partition: null,
    orcaProfileId: state.activeOrcaProfileId ?? null
  }
}
