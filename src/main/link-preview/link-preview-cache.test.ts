import { expect, it } from 'vitest'
import { getLinkPreview } from './link-preview'

it('isolates cached page metadata by browser session and authentication revision', async () => {
  const request = { url: 'https://example.com/private' }
  const load = (cacheScope: string, title: string) =>
    getLinkPreview(request, {
      cacheScope,
      page: {
        url: new URL(request.url),
        mimeType: 'text/html',
        contentType: 'text/html; charset=utf-8',
        body: Buffer.from(
          `<head><title>${title}</title><link rel="icon" href="data:image/png;base64,AA=="></head>`
        )
      }
    })
  const results = await Promise.all([
    load('browser:1:0', 'First account'),
    load('browser:2:0', 'Second account'),
    load('browser:1:1', 'Signed out')
  ])
  expect(results.map((result) => (result.kind === 'page' ? result.preview.title : null))).toEqual([
    'First account',
    'Second account',
    'Signed out'
  ])
})
