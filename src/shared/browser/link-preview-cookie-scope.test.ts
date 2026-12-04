import { expect, it } from 'vitest'
import { linkPreviewCookieAppliesToUrl } from './link-preview-cookie-scope'

it('invalidates only URLs covered by the changed cookie domain, path and secure flag', () => {
  const cookie = { domain: '.example.com', path: '/private', secure: true }
  expect(
    [
      'https://example.com/private',
      'https://app.example.com/private/page',
      'https://example.com/private-other',
      'https://notexample.com/private',
      'https://example.com.evil.test/private',
      'http://example.com/private'
    ].map((url) => linkPreviewCookieAppliesToUrl(cookie, new URL(url)))
  ).toEqual([true, true, false, false, false, false])
  expect(
    linkPreviewCookieAppliesToUrl(
      { ...cookie, domain: 'example.com' },
      new URL('https://app.example.com/private')
    )
  ).toBe(false)
})
