import { session, type Session } from 'electron'
import type { LinkPreviewRequest, LinkPreviewResult } from '../../shared/browser/link-preview'
import { browserSessionRegistry } from '../browser/sessions/profiles/browser-session-registry'
import { linkPreviewTarget } from './link-preview-address-guard'
import { getLinkPreview } from './link-preview'

const sessionRevisions = new WeakMap<Session, { id: number; revision: number }>()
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

export async function getElectronLinkPreview(
  request: LinkPreviewRequest
): Promise<LinkPreviewResult> {
  try {
    const url = linkPreviewTarget(request.url)
    if (!url) {
      return { kind: 'unavailable' }
    }
    const browserSession = session.fromPartition(
      browserSessionRegistry.getDefaultProfile().partition
    )
    return await getLinkPreview(request, {
      cacheScope: sessionCacheScope(browserSession),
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
