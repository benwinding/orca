import { useEffect, useState } from 'react'
import { useAppStore } from '@/store'
import type { LinkPreview } from '../../../../../../shared/browser/link-preview'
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
    let resolving = false
    const refresh = (force = false): void => {
      if (resolving) {
        return
      }
      resolving = true
      let target: WebLinkPreviewTarget
      try {
        target = resolveWebLinkPreviewTarget(useAppStore.getState(), {
          runtimeEnvironmentId,
          worktreeId,
          hostId
        })
      } catch {
        target = { kind: 'unavailable' }
      } finally {
        resolving = false
      }
      const key = JSON.stringify(target)
      if (!force && key === targetKey) {
        return
      }
      targetKey = key
      const current = ++generation
      setState({ status: 'loading' })
      void loadWebLinkPreview(url, target).then(
        (value) => {
          if (current === generation) {
            setState(value ? { status: 'ready', value } : { status: 'failed' })
          }
        },
        () => {
          if (current === generation) {
            setState({ status: 'failed' })
          }
        }
      )
    }
    const unsubscribeCookies = window.api.linkPreview.onSessionChanged(() => refresh(true))
    const unsubscribeStore = useAppStore.subscribe(() => refresh())
    refresh()
    return () => {
      generation++
      unsubscribeCookies()
      unsubscribeStore()
    }
  }, [url, runtimeEnvironmentId, worktreeId, hostId])
  return state
}
