import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { LinkPreview, LinkPreviewResult } from '../../../../../../shared/browser/link-preview'
import type { WebLinkPreviewTarget } from './native-chat-web-link-preview-target'

// Hosts only reachable on the user's own network never get a card; main refuses them anyway.
const PRIVATE_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa']

/** The http(s) URL a hover card may preview, without its fragment; null for anything else. */
export function previewableWebUrl(href: string | undefined): string | null {
  if (!href) {
    return null
  }
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password ||
    !host.includes('.') ||
    /^[\d.]+$/.test(host) ||
    host.startsWith('[') ||
    PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    return null
  }
  url.hash = ''
  return url.toString()
}

export async function loadWebLinkPreview(
  url: string,
  target: WebLinkPreviewTarget
): Promise<LinkPreview | null> {
  if (target.kind === 'unavailable') {
    return null
  }
  if (target.kind === 'anonymous') {
    const result = await window.api.linkPreview.get({ url, anonymous: true })
    return result.kind === 'page' ? result.preview : null
  }
  const result =
    target.kind === 'desktop'
      ? await window.api.linkPreview.get({ url, browserProfileId: target.profileId })
      : target.environmentId
        ? await callRuntimeRpc<LinkPreviewResult>(
            { kind: 'environment', environmentId: target.environmentId },
            'linkPreview.get',
            { url },
            { timeoutMs: 15_000 }
          )
        : await window.api.linkPreview.get({ url })
  return result.kind === 'page' ? result.preview : null
}
