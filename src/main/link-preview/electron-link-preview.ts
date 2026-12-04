import { BrowserWindow, session, type Session } from 'electron'
import type { LinkPreviewRequest, LinkPreviewResult } from '../../shared/browser/link-preview'
import { waitForPromiseWithSignal } from '../../shared/concurrency/abort-signal-reason'
import { browserSessionRegistry } from '../browser/sessions/profiles/browser-session-registry'
import { fetchWithElectronManualRedirects } from '../host/electron-manual-redirect-fetch'
import { getProxySessionApplicationReadiness } from '../network/proxy-settings'
import { isBlockedAddress, linkPreviewTarget } from './link-preview-address-guard'
import { getLinkPreview } from './link-preview'

const observedSessions = new WeakSet<Session>()

function observePreviewCookies(browserSession: Session, browserProfileId: string): void {
  if (observedSessions.has(browserSession)) {
    return
  }
  observedSessions.add(browserSession)
  browserSession.cookies.on('changed', (_event, cookie, cause, removed) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        try {
          window.webContents.send('linkPreview:sessionChanged', {
            browserProfileId,
            domain: cookie.domain ?? '',
            path: cookie.path ?? '/',
            secure: cookie.secure,
            cause,
            removed
          })
        } catch {
          // A renderer can close while cookies change.
        }
      }
    }
  })
}

async function validateBrowserDestination(
  browserSession: Session,
  url: URL,
  signal: AbortSignal
): Promise<void> {
  const ready = await waitForPromiseWithSignal(
    Promise.resolve(getProxySessionApplicationReadiness(browserSession)),
    signal
  )
  if (!ready) {
    throw new Error('Browser proxy policy is unavailable')
  }
  const [route] = (
    await waitForPromiseWithSignal(browserSession.resolveProxy(url.href), signal)
  ).split(';')
  if (route.trim() === 'DIRECT') {
    // Chromium owns DNS and connections; reject known private destinations before each hop.
    const { endpoints } = await waitForPromiseWithSignal(
      browserSession.resolveHost(url.hostname.replace(/^\[|\]$/g, '')),
      signal
    )
    if (!endpoints.length || endpoints.some(({ address }) => isBlockedAddress(address))) {
      throw new Error('Link preview refused private browser destination')
    }
  }
}

export async function getElectronLinkPreview(
  request: LinkPreviewRequest
): Promise<LinkPreviewResult> {
  try {
    const url = linkPreviewTarget(request.url)
    const profileId = request.browserProfileId ?? 'default'
    const partition = browserSessionRegistry.resolveKnownPartition(profileId)
    if (!url || !partition) {
      return { kind: 'unavailable' }
    }
    const browserSession = session.fromPartition(partition)
    observePreviewCookies(browserSession, profileId)
    return await getLinkPreview(request, {
      fetch: async (target, init) => {
        const destination = new URL(target)
        await validateBrowserDestination(
          browserSession,
          destination,
          init.signal ?? AbortSignal.timeout(5_000)
        )
        return fetchWithElectronManualRedirects(
          target,
          {
            ...init,
            cache: 'no-store',
            credentials:
              !request.anonymous && destination.origin === url.origin ? 'include' : 'omit'
          },
          browserSession
        )
      }
    })
  } catch {
    return { kind: 'unavailable' }
  }
}
