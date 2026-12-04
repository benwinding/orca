import { createHash } from 'node:crypto'
import { session, webContents, type Session } from 'electron'
import type { LinkPreviewRequest, LinkPreviewResult } from '../../shared/browser/link-preview'
import { waitForPromiseWithSignal } from '../../shared/concurrency/abort-signal-reason'
import { browserSessionRegistry } from '../browser/sessions/profiles/browser-session-registry'
import { browserManager } from '../browser/guest-lifecycle/manager/browser-manager'
import { linkPreviewTarget } from './link-preview-address-guard'
import { getLinkPreview } from './link-preview'
import type { LinkPreviewResource } from './link-preview-page-fetch'

const sessionRevisions = new WeakMap<Session, { id: number; revision: number }>()
const PREVIEW_WORLD_ID = 1_210
let nextSessionId = 0

function sessionCacheScope(browserSession: Session): string {
  let state = sessionRevisions.get(browserSession)
  if (!state) {
    const created = { id: ++nextSessionId, revision: 0 }
    browserSession.cookies.on('changed', () => {
      created.revision++
    })
    sessionRevisions.set(browserSession, created)
    state = created
  }
  return `browser:${state.id}:${state.revision}`
}

async function readOpenPage(
  url: URL,
  browserSession: Session
): Promise<LinkPreviewResource | undefined> {
  const guest = webContents.getAllWebContents().find((candidate) => {
    if (candidate.isDestroyed() || candidate.session !== browserSession) {
      return false
    }
    const current = linkPreviewTarget(candidate.getURL())
    if (current) {
      current.hash = ''
    }
    return (
      current?.href === url.href &&
      browserManager.getManagedBrowserGuestContext(candidate.id) !== null
    )
  })
  if (!guest) {
    return undefined
  }
  const html: unknown = await waitForPromiseWithSignal(
    guest.executeJavaScriptInIsolatedWorld(PREVIEW_WORLD_ID, [
      {
        code: `(() => {
      const url = new URL(location.href);
      url.hash = '';
      return url.href === ${JSON.stringify(url.href)} ? document.head?.outerHTML.slice(0, 1024 * 1024) : null;
    })()`
      }
    ]),
    AbortSignal.timeout(500)
  ).catch(() => null)
  return typeof html === 'string'
    ? {
        url,
        body: Buffer.from(html),
        mimeType: 'text/html',
        contentType: 'text/html; charset=utf-8'
      }
    : undefined
}

export async function getElectronLinkPreview(
  request: LinkPreviewRequest
): Promise<LinkPreviewResult> {
  try {
    const url = linkPreviewTarget(request.url)
    if (!url) {
      return { kind: 'unavailable' }
    }
    url.hash = ''
    const browserSession = session.fromPartition(
      browserSessionRegistry.getDefaultProfile().partition
    )
    const scope = sessionCacheScope(browserSession)
    const page = await readOpenPage(url, browserSession)
    const pageKey = page ? createHash('sha256').update(page.body).digest('hex') : 'fetch'
    return await getLinkPreview(request, {
      cacheScope: `${scope}:${pageKey}`,
      page,
      userAgent: browserSession.getUserAgent(),
      credentials: {
        origin: url.origin,
        getCookieHeader: async (target) =>
          (await browserSession.cookies.get({ url: target }))
            .map(({ name, value }) => `${name}=${value}`)
            .join('; ')
      }
    })
  } catch {
    return { kind: 'unavailable' }
  }
}
