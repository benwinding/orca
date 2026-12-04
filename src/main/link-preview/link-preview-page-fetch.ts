import type { LookupFunction } from 'node:net'
import { waitForPromiseWithSignal } from '../../shared/concurrency/abort-signal-reason'
import { fetchWithPinnedAddresses } from '../host/pinned-address-fetch'
import { guardedLookup, linkPreviewTarget } from './link-preview-address-guard'

const MAX_REDIRECTS = 4
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const USER_AGENT =
  'Mozilla/5.0 (compatible; OrcaLinkPreview/1.0; +https://github.com/stablyai/orca)'

export type LinkPreviewResource = {
  url: URL
  mimeType: string
  contentType: string
  body: Buffer
}

export type LinkPreviewFetch = (url: string, init: RequestInit) => Promise<Response>

export type LinkPreviewResourceRequest = {
  kind: 'page' | 'image'
  mimeTypes: ReadonlySet<string>
  maxBytes: number
  signal: AbortSignal
  lookup?: LookupFunction
  fetch?: LinkPreviewFetch
}

/** Anonymous Node requests pin their validated addresses; desktop supplies the browser session transport. */
export async function fetchLinkPreviewResource(
  target: string,
  request: LinkPreviewResourceRequest
): Promise<LinkPreviewResource | null> {
  let url = linkPreviewTarget(target)
  const fetch =
    request.fetch ?? ((target, init) => fetchPublicResource(target, init, request.lookup))
  for (let redirects = 0; url; redirects++) {
    const response = await fetch(url.href, {
      signal: request.signal,
      redirect: 'manual',
      headers: {
        accept: request.kind === 'page' ? 'text/html' : 'image/*',
        ...(!request.fetch ? { 'user-agent': USER_AGENT } : {})
      }
    })
    if (REDIRECT_STATUSES.has(response.status)) {
      await response.body?.cancel()
      const location = response.headers.get('location')
      url = location && redirects < MAX_REDIRECTS ? linkPreviewTarget(location, url) : null
      continue
    }
    return readResource(url, response, request)
  }
  return null
}

async function fetchPublicResource(
  target: string,
  init: RequestInit,
  lookup: LookupFunction = guardedLookup
): Promise<Response> {
  const hostname = new URL(target).hostname.replace(/^\[|\]$/g, '')
  const endpoints = await waitForPromiseWithSignal(
    new Promise<{ address: string }[]>((resolve, reject) => {
      lookup(hostname, { all: true }, (error, addresses) => {
        if (error) {
          reject(error)
        } else if (Array.isArray(addresses)) {
          resolve(addresses)
        } else {
          reject(new Error('Missing link preview addresses'))
        }
      })
    }),
    init.signal ?? undefined
  )
  return fetchWithPinnedAddresses(target, init, endpoints)
}

async function readResource(
  url: URL,
  response: Response,
  request: LinkPreviewResourceRequest
): Promise<LinkPreviewResource | null> {
  const contentType = response.headers.get('content-type') ?? ''
  const mimeType = contentType.split(';')[0].trim().toLowerCase()
  if (
    !response.ok ||
    !request.mimeTypes.has(mimeType) ||
    (request.kind === 'image' && Number(response.headers.get('content-length')) > request.maxBytes)
  ) {
    await response.body?.cancel()
    return null
  }
  if (!response.body) {
    return null
  }
  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let size = 0
  let headTail = ''
  try {
    while (true) {
      const { done, value } = await waitForPromiseWithSignal(reader.read(), request.signal)
      if (done) {
        break
      }
      const chunk = Buffer.from(value)
      const remaining = request.maxBytes - size
      if (chunk.length > remaining) {
        if (request.kind === 'image') {
          return null
        }
        chunks.push(chunk.subarray(0, remaining))
        break
      }
      chunks.push(chunk)
      size += chunk.length
      if (request.kind === 'page') {
        const window = headTail + chunk.toString('latin1')
        if (/<\/head\s*>/i.test(window)) {
          break
        }
        headTail = window.slice(-8)
      }
    }
    return { url, contentType, mimeType, body: Buffer.concat(chunks) }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
