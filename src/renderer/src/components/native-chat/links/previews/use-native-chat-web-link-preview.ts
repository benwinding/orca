import { useEffect, useState } from 'react'
import { useAppStore } from '@/store'
import type { LinkPreview } from '../../../../../../shared/browser/link-preview'
import { linkPreviewCookieAppliesToUrl } from '../../../../../../shared/browser/link-preview-cookie-scope'
import type { HoverPreviewState } from './use-native-chat-hover-preview'
import { loadWebLinkPreview } from './native-chat-web-link-preview'
import {
  resolveWebLinkPreviewTarget,
  type WebLinkPreviewSource,
  type WebLinkPreviewTarget
} from './native-chat-web-link-preview-target'

export function useNativeChatWebLinkPreview(
  url: string,
  source: WebLinkPreviewSource
): HoverPreviewState<LinkPreview> {
  const { runtimeEnvironmentId, worktreeId, hostId } = source
  const [state, setState] = useState<HoverPreviewState<LinkPreview>>({ status: 'loading' })
  useEffect(() => {
    let generation = 0
    let targetKey: string | null = null
    let currentTarget: WebLinkPreviewTarget = { kind: 'unavailable' }
    let loading = false
    const refresh = (): void => {
      let target: WebLinkPreviewTarget
      try {
        target = resolveWebLinkPreviewTarget(useAppStore.getState(), {
          runtimeEnvironmentId,
          worktreeId,
          hostId
        })
      } catch {
        target = { kind: 'unavailable' }
      }
      const key = JSON.stringify(target)
      if (key === targetKey) {
        return
      }
      targetKey = key
      currentTarget = target
      generation += 1
      const current = generation
      loading = true
      setState({ status: 'loading' })
      void loadWebLinkPreview(url, target).then(
        (value) => {
          if (current === generation) {
            loading = false
            setState(value ? { status: 'ready', value } : { status: 'failed' })
          }
        },
        () => {
          if (current === generation) {
            loading = false
            setState({ status: 'failed' })
          }
        }
      )
    }
    const unsubscribeCookies = window.api.linkPreview.onSessionChanged((change) => {
      if (
        currentTarget.kind === 'desktop' &&
        (currentTarget.profileId ?? 'default') === change.browserProfileId &&
        linkPreviewCookieAppliesToUrl(change, new URL(url))
      ) {
        // Chromium may refresh cookies while answering; removals still cancel signed-out requests.
        if (loading && (!change.removed || change.cause === 'overwrite')) {
          return
        }
        generation += 1
        loading = false
        setState({ status: 'failed' })
      }
    })
    const unsubscribeStore = useAppStore.subscribe(() => refresh())
    refresh()
    return () => {
      generation += 1
      unsubscribeCookies()
      unsubscribeStore()
    }
  }, [url, runtimeEnvironmentId, worktreeId, hostId])
  return state
}
