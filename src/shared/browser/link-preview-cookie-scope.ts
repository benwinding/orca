export type LinkPreviewCookieScope = { domain: string; path: string; secure: boolean }

export type LinkPreviewSessionChange = LinkPreviewCookieScope & {
  browserProfileId: string
  removed: boolean
  cause: string
}

export function linkPreviewCookieAppliesToUrl(cookie: LinkPreviewCookieScope, url: URL): boolean {
  const domain = cookie.domain.toLowerCase()
  const host = url.hostname.toLowerCase()
  return (
    (!cookie.secure || url.protocol === 'https:') &&
    (domain.startsWith('.')
      ? host === domain.slice(1) || host.endsWith(domain)
      : host === domain) &&
    (url.pathname === cookie.path ||
      (url.pathname.startsWith(cookie.path) &&
        (cookie.path.endsWith('/') || url.pathname[cookie.path.length] === '/')))
  )
}
