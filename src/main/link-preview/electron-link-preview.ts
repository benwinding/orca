import { BrowserWindow, session, type Session } from 'electron'
import type { LinkPreviewRequest, LinkPreviewResult } from '../../shared/browser/link-preview'
import { browserSessionRegistry } from '../browser/sessions/profiles/browser-session-registry'
import { linkPreviewTarget } from './link-preview-address-guard'
import { getLinkPreview } from './link-preview'
import { waitForPromiseWithSignal } from '../../shared/concurrency/abort-signal-reason'
import { getProxySessionApplicationReadiness } from '../network/proxy-settings'

const sessionRevisions = new WeakMap<Session, { id: number; revision: number }>()
let nextSessionId = 0

function sessionCacheScope(browserSession: Session): string {
  let state = sessionRevisions.get(browserSession)
  if (!state) {
    const created = { id: ++nextSessionId, revision: 0 }
    browserSession.cookies.on('changed', () => {
      created.revision++
      for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) {
          try {
            window.webContents.send('linkPreview:sessionChanged')
          } catch {
            // A renderer can close while cookies change.
          }
        }
      }
    })
    sessionRevisions.set(browserSession, created)
    state = created
  }
  return `browser:${state.id}:${state.revision}`
}

export async function getElectronLinkPreview(
  request: LinkPreviewRequest
): Promise<LinkPreviewResult> {
  try {
    const url = linkPreviewTarget(request.url)
    if (!url) {
      return { kind: 'unavailable' }
    }
    const partition = browserSessionRegistry.resolveKnownPartition(request.browserProfileId)
    if (!partition) {
      return { kind: 'unavailable' }
    }
    const browserSession = session.fromPartition(partition)
    const signal = AbortSignal.timeout(5_000)
    const beforeRequest = async (target: string): Promise<void> => {
      const ready = await waitForPromiseWithSignal(
        Promise.resolve(getProxySessionApplicationReadiness(browserSession)),
        signal
      )
      // The guarded Node transport is direct-only; never attach a proxied session's identity to it.
      if (
        !ready ||
        (await waitForPromiseWithSignal(browserSession.resolveProxy(target), signal)).trim() !==
          'DIRECT'
      ) {
        throw new Error('Link preview cannot honor the browser proxy route')
      }
    }
    await beforeRequest(url.href)
    const cacheScope = sessionCacheScope(browserSession)
    const result = await getLinkPreview(request, {
      cacheScope,
      beforeRequest,
      userAgent: browserSession.getUserAgent(),
      credentials: {
        origin: url.origin,
        getCookieHeader: async (target) =>
          (await browserSession.cookies.get({ url: target }))
            .map(({ name, value }) => `${name}=${value}`)
            .join('; ')
      }
    })
    return sessionCacheScope(browserSession) === cacheScope ? result : { kind: 'unavailable' }
  } catch {
    return { kind: 'unavailable' }
  }
}
